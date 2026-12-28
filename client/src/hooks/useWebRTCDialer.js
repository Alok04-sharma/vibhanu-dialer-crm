import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import api, { API_BASE_URL } from '../api/axios';

const FALLBACK_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const getSupportedMimeType = () => {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return (
    candidates.find((type) => {
      try {
        return MediaRecorder.isTypeSupported(type);
      } catch {
        return false;
      }
    }) || ''
  );
};

const getExtensionForMime = (mime = '') => {
  const lower = String(mime).toLowerCase();
  if (lower.includes('mp4')) return '.mp4';
  if (lower.includes('ogg')) return '.ogg';
  if (lower.includes('wav')) return '.wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return '.mp3';
  if (lower.includes('aac')) return '.aac';
  return '.webm';
};

export const useWebRTCDialer = ({ token, user, onCallSaved }) => {
  const [socketConnected, setSocketConnected] = useState(false);
  const [onlineReceivers, setOnlineReceivers] = useState([]);
  const [callState, setCallState] = useState('idle'); // idle | dialing | ringing | connected | saving
  const [mediaState, setMediaState] = useState('idle'); // idle | connecting | connected | failed
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [activeCall, setActiveCall] = useState(null);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const iceServersRef = useRef(FALLBACK_ICE_SERVERS);
  const hasTurnRef = useRef(false);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const mixedRemoteTrackIdsRef = useRef(new Set());
  const peerSocketIdRef = useRef(null);
  const pendingLocalIceRef = useRef([]);
  const pendingRemoteIceRef = useRef([]);

  const audioCtxRef = useRef(null);
  const mixDestRef = useRef(null);
  const silentGainRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recordingMimeRef = useRef('audio/webm');

  const timerRef = useRef(null);
  const durationRef = useRef(0);
  const activeCallRef = useRef(null);
  const callStateRef = useRef('idle');
  const finalizingRef = useRef(false);
  const ringIntervalRef = useRef(null);
  const onCallSavedRef = useRef(onCallSaved);

  useEffect(() => {
    onCallSavedRef.current = onCallSaved;
  }, [onCallSaved]);

  // Pre-fetch ICE/TURN config so startCall stays inside the user tap gesture
  useEffect(() => {
    let active = true;
    api
      .get('/calls/ice-servers')
      .then(({ data }) => {
        if (!active) return;
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
          hasTurnRef.current = Boolean(data.hasTurn);
        }
      })
      .catch(() => {
        iceServersRef.current = FALLBACK_ICE_SERVERS;
      });
    return () => {
      active = false;
    };
  }, []);

  const setSyncedCallState = (nextState) => {
    callStateRef.current = nextState;
    setCallState(nextState);
  };

  const stopRingbackTone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  const startRingbackTone = useCallback(() => {
    stopRingbackTone();
    const playBeep = () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 440;
        gain.gain.value = 0.04;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setTimeout(() => {
          osc.stop();
          ctx.close().catch(() => {});
        }, 650);
      } catch {
        // Ignore autoplay restrictions
      }
    };
    playBeep();
    ringIntervalRef.current = setInterval(playBeep, 2400);
  }, [stopRingbackTone]);

  const cleanupMediaResources = useCallback(() => {
    stopRingbackTone();

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      mixDestRef.current = null;
    }

    mixedRemoteTrackIdsRef.current = new Set();
    peerSocketIdRef.current = null;
    pendingLocalIceRef.current = [];
    pendingRemoteIceRef.current = [];
    setIsMuted(false);
    setIsRecording(false);
    setMediaState('idle');
    setAudioBlocked(false);
  }, [stopRingbackTone]);

  const stopRecorderAndGetBlob = () => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state === 'inactive') {
        mediaRecorderRef.current = null;
        recordedChunksRef.current = [];
        resolve(null);
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);

        const actualMime =
          recorder.mimeType ||
          recordedChunksRef.current[0]?.type ||
          recordingMimeRef.current ||
          'audio/webm';
        recordingMimeRef.current = actualMime;

        const blob =
          recordedChunksRef.current.length > 0
            ? new Blob(recordedChunksRef.current, { type: actualMime })
            : null;
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        resolve(blob);
      };

      const timeoutId = setTimeout(finish, 1500);
      recorder.onstop = finish;
      recorder.onerror = finish;

      try {
        if (recorder.state === 'recording') {
          try {
            recorder.requestData();
          } catch {
            // Optional flush
          }
        }
        recorder.stop();
      } catch {
        finish();
      }
    });
  };

  const startAutoRecording = () => {
    if (!mixDestRef.current || mediaRecorderRef.current) return;

    try {
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }

      const preferredMime = getSupportedMimeType();
      recordedChunksRef.current = [];

      const recorder = preferredMime
        ? new MediaRecorder(mixDestRef.current.stream, { mimeType: preferredMime })
        : new MediaRecorder(mixDestRef.current.stream);

      recordingMimeRef.current = recorder.mimeType || preferredMime || 'audio/webm';

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = (err) => {
        console.error('MediaRecorder error:', err);
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch (err) {
      console.error('Auto-recording start error:', err);
      toast.error('Could not start auto-recording');
    }
  };

  const finalizeCall = useCallback(
    async ({ status = 'completed', notifyPeer = false } = {}) => {
      if (finalizingRef.current) return;
      finalizingRef.current = true;

      const peerId = peerSocketIdRef.current;
      const callMeta = activeCallRef.current;
      const finalDuration = durationRef.current;

      if (notifyPeer && socketRef.current && peerId) {
        socketRef.current.emit('end-call', { toSocketId: peerId });
      }

      const wasConnected = callStateRef.current === 'connected';
      const audioBlob = await stopRecorderAndGetBlob();
      const recordedMime = recordingMimeRef.current || 'audio/webm';
      cleanupMediaResources();

      if (callMeta && (wasConnected || status === 'rejected' || status === 'missed')) {
        setSyncedCallState('saving');
        try {
          const formData = new FormData();
          formData.append('phoneNumber', callMeta.phoneNumber);
          formData.append('leadName', callMeta.leadName || 'Direct Dial');
          formData.append('duration', String(finalDuration));
          formData.append('status', status);
          formData.append('direction', 'outbound');

          const hasAudio = Boolean(audioBlob && audioBlob.size > 0);
          if (hasAudio) {
            const ext = getExtensionForMime(recordedMime);
            formData.append(
              'recording',
              audioBlob,
              `call-${callMeta.phoneNumber}-${Date.now()}${ext}`
            );
          }

          // Let Axios/browser set Content-Type with the exact multipart boundary
          const { data } = await api.post('/calls', formData);

          if (onCallSavedRef.current) {
            onCallSavedRef.current(data);
          }

          if (status === 'completed') {
            if (hasAudio) {
              toast.success('Call recording saved automatically in CRM');
            } else {
              toast.error('Call saved, but no audio bytes were captured. Check mic and try again.');
            }
          }
        } catch (error) {
          toast.error(
            error.response?.data?.message || 'Failed to save call recording'
          );
        }
      }

      activeCallRef.current = null;
      durationRef.current = 0;
      setActiveCall(null);
      setDuration(0);
      setSyncedCallState('idle');
      finalizingRef.current = false;
    },
    [cleanupMediaResources]
  );

  useEffect(() => {
    if (!token) return;

    const socket = io(API_BASE_URL, {
      auth: { token, role: 'agent' },
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('online-receivers', (list) => {
      setOnlineReceivers(Array.isArray(list) ? list : []);
    });

    socket.on('call-unavailable', ({ message }) => {
      toast.error(message || 'Receiver is offline');
      cleanupMediaResources();
      activeCallRef.current = null;
      setActiveCall(null);
      setSyncedCallState('idle');
    });

    socket.on('call-ringing', ({ toSocketId, receiverName }) => {
      peerSocketIdRef.current = toSocketId;
      setSyncedCallState('ringing');
      startRingbackTone();

      if (
        activeCallRef.current &&
        activeCallRef.current.leadName === 'Direct Dial' &&
        receiverName
      ) {
        activeCallRef.current = { ...activeCallRef.current, leadName: receiverName };
        setActiveCall(activeCallRef.current);
      }

      while (pendingLocalIceRef.current.length > 0) {
        const candidate = pendingLocalIceRef.current.shift();
        socket.emit('ice-candidate', { toSocketId, candidate });
      }
    });

    socket.on('call-answered', async ({ answer }) => {
      stopRingbackTone();
      const pc = pcRef.current;
      if (!pc) return;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        while (pendingRemoteIceRef.current.length > 0) {
          const candidate = pendingRemoteIceRef.current.shift();
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }

        if (audioCtxRef.current?.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }

        setSyncedCallState('connected');
        setMediaState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
        durationRef.current = 0;
        setDuration(0);
        timerRef.current = setInterval(() => {
          durationRef.current += 1;
          setDuration(durationRef.current);
        }, 1000);

        startAutoRecording();
        toast.success('Call connected — Auto Recording started');
      } catch (err) {
        console.error('Answer handling error:', err);
        finalizeCall({ status: 'failed', notifyPeer: true });
      }
    });

    socket.on('call-rejected', ({ reason }) => {
      toast.error(reason || 'Call declined');
      finalizeCall({ status: 'rejected', notifyPeer: false });
    });

    socket.on('ice-candidate', async ({ candidate }) => {
      const pc = pcRef.current;
      if (!pc || !candidate) return;

      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates
        }
      } else {
        pendingRemoteIceRef.current.push(candidate);
      }
    });

    socket.on('call-ended', () => {
      if (callStateRef.current !== 'idle') {
        toast('Customer ended the call');
        finalizeCall({
          status: callStateRef.current === 'connected' ? 'completed' : 'missed',
          notifyPeer: false,
        });
      }
    });

    return () => {
      cleanupMediaResources();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, cleanupMediaResources, finalizeCall, startRingbackTone, stopRingbackTone]);

  const unlockSpeakerAudio = () => {
    if (audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.volume = 1;
      remoteAudioRef.current
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    }
  };

  const startCall = async (phoneNumber, leadName = 'Direct Dial') => {
    const cleanPhone = String(phoneNumber || '').replace(/\D/g, '').slice(-10);
    if (cleanPhone.length < 6) {
      toast.error('Enter a valid phone number');
      return;
    }

    if (!socketRef.current || !socketConnected) {
      toast.error('Dialer is reconnecting. Please wait...');
      return;
    }

    if (callStateRef.current !== 'idle') {
      toast.error('Finish the current call first');
      return;
    }

    try {
      finalizingRef.current = false;
      mixedRemoteTrackIdsRef.current = new Set();
      setAudioBlocked(false);
      setMediaState('connecting');
      setSyncedCallState('dialing');
      activeCallRef.current = { phoneNumber: cleanPhone, leadName };
      setActiveCall(activeCallRef.current);

      // Unlock AudioContext immediately inside user tap gesture (critical for mobile)
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtx.resume().catch(() => {});
      const mixDest = audioCtx.createMediaStreamDestination();
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      silentGain.connect(audioCtx.destination);

      audioCtxRef.current = audioCtx;
      mixDestRef.current = mixDest;
      silentGainRef.current = silentGain;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const localSource = audioCtx.createMediaStreamSource(stream);
      localSource.connect(mixDest);

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        if (peerSocketIdRef.current) {
          socketRef.current?.emit('ice-candidate', {
            toSocketId: peerSocketIdRef.current,
            candidate: event.candidate,
          });
        } else {
          pendingLocalIceRef.current.push(event.candidate);
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          setMediaState('connected');
        } else if (state === 'failed') {
          setMediaState('failed');
          toast.error(
            hasTurnRef.current
              ? 'Network blocked voice connection. Try switching Wi-Fi/Hotspot.'
              : 'Mobile network blocked voice. Add Metered TURN keys in Render env.'
          );
        } else if (state === 'disconnected') {
          setMediaState('connecting');
        }
      };

      pc.ontrack = (event) => {
        if (event.track.kind !== 'audio') return;

        const remoteStream =
          event.streams && event.streams[0]
            ? event.streams[0]
            : new MediaStream([event.track]);

        if (remoteAudioRef.current) {
          if (remoteAudioRef.current.srcObject !== remoteStream) {
            remoteAudioRef.current.srcObject = remoteStream;
          }
          remoteAudioRef.current.muted = false;
          remoteAudioRef.current.volume = 1;
          remoteAudioRef.current
            .play()
            .then(() => setAudioBlocked(false))
            .catch(() => setAudioBlocked(true));
        }

        if (
          audioCtxRef.current &&
          mixDestRef.current &&
          !mixedRemoteTrackIdsRef.current.has(event.track.id)
        ) {
          try {
            if (audioCtxRef.current.state === 'suspended') {
              audioCtxRef.current.resume().catch(() => {});
            }
            const audioOnlyStream = new MediaStream([event.track]);
            const remoteSource =
              audioCtxRef.current.createMediaStreamSource(audioOnlyStream);
            remoteSource.connect(mixDestRef.current);
            // Keep WebRTC remote audio actively pulled in Chromium without causing echo
            if (silentGainRef.current) {
              remoteSource.connect(silentGainRef.current);
            }
            mixedRemoteTrackIdsRef.current.add(event.track.id);
          } catch (err) {
            console.error('Remote audio mixing error:', err);
          }
        }
      };

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
      });
      await pc.setLocalDescription(offer);

      socketRef.current.emit('call-user', {
        toPhone: cleanPhone,
        offer,
        callerName: user?.name || 'CRM Agent',
        agentCode: user?.agentCode || '',
      });
    } catch (error) {
      console.error('Start call failed:', error);
      toast.error(
        error.name === 'NotAllowedError'
          ? 'Microphone permission denied'
          : 'Could not start call'
      );
      cleanupMediaResources();
      activeCallRef.current = null;
      setActiveCall(null);
      setSyncedCallState('idle');
    }
  };

  const endCall = () => {
    if (callStateRef.current === 'idle' || callStateRef.current === 'saving') return;
    finalizeCall({
      status: callStateRef.current === 'connected' ? 'completed' : 'missed',
      notifyPeer: true,
    });
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  };

  return {
    socketConnected,
    onlineReceivers,
    callState,
    mediaState,
    audioBlocked,
    activeCall,
    duration,
    isMuted,
    isRecording,
    remoteAudioRef,
    startCall,
    endCall,
    toggleMute,
    unlockSpeakerAudio,
  };
};
