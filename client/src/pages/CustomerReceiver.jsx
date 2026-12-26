import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Smartphone,
  Wifi,
  WifiOff,
  LogOut,
  Volume2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { API_BASE_URL } from '../api/axios';

const FALLBACK_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const formatDuration = (sec = 0) => {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
};

export default function CustomerReceiver() {
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [registered, setRegistered] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | ringing | connected
  const [mediaState, setMediaState] = useState('idle'); // idle | connecting | connected | failed
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [incoming, setIncoming] = useState(null);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const iceServersRef = useRef(FALLBACK_ICE_SERVERS);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const callerSocketIdRef = useRef(null);
  const pendingRemoteIceRef = useRef([]);
  const timerRef = useRef(null);
  const ringIntervalRef = useRef(null);

  // Pre-fetch ICE/TURN servers on mount
  useEffect(() => {
    let active = true;
    api
      .get('/calls/ice-servers')
      .then(({ data }) => {
        if (!active) return;
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      })
      .catch(() => {
        iceServersRef.current = FALLBACK_ICE_SERVERS;
      });
    return () => {
      active = false;
    };
  }, []);

  const stopRingtone = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  const startRingtone = useCallback(() => {
    stopRingtone();
    const playChime = () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.18);
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setTimeout(() => {
          osc.stop();
          ctx.close().catch(() => {});
        }, 420);
      } catch {
        // Ignore browser autoplay block until user interacts
      }
    };
    playChime();
    ringIntervalRef.current = setInterval(playChime, 1600);
  }, [stopRingtone]);

  const cleanupCall = useCallback(() => {
    stopRingtone();

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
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

    callerSocketIdRef.current = null;
    pendingRemoteIceRef.current = [];
    setIncoming(null);
    setDuration(0);
    setIsMuted(false);
    setMediaState('idle');
    setAudioBlocked(false);
    setStatus('idle');
  }, [stopRingtone]);

  useEffect(() => {
    const socket = io(API_BASE_URL, {
      auth: { role: 'receiver' },
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => {
      setSocketConnected(false);
      setRegistered(null);
    });

    socket.on('receiver-registered', (data) => {
      setRegistered(data);
      toast.success(`${data.phone} is now online`);
    });

    socket.on('receiver-unregistered', () => {
      setRegistered(null);
    });

    socket.on('receiver-error', ({ message }) => {
      toast.error(message || 'Registration error');
    });

    socket.on('incoming-call', (payload) => {
      pendingRemoteIceRef.current = [];
      callerSocketIdRef.current = payload.fromSocketId;
      setIncoming(payload);
      setStatus('ringing');
      startRingtone();
    });

    socket.on('ice-candidate', async ({ candidate }) => {
      if (!candidate) return;
      const pc = pcRef.current;
      if (pc && pc.remoteDescription) {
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
      toast('Call ended');
      cleanupCall();
    });

    return () => {
      cleanupCall();
      socket.disconnect();
    };
  }, [cleanupCall, startRingtone]);

  const handleGoOnline = (e) => {
    e.preventDefault();
    const cleanPhone = phoneInput.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length < 10) {
      toast.error('Please enter a 10-digit mobile number');
      return;
    }
    socketRef.current?.emit('register-receiver', {
      phone: cleanPhone,
      name: nameInput.trim() || 'Customer',
    });
  };

  const handleGoOffline = () => {
    socketRef.current?.emit('unregister-receiver');
    setRegistered(null);
  };

  const unlockSpeakerAudio = () => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.volume = 1;
      remoteAudioRef.current
        .play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
    }
  };

  const handleAcceptCall = async () => {
    if (!incoming) return;
    stopRingtone();
    setMediaState('connecting');
    setAudioBlocked(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (event) => {
        if (event.candidate && callerSocketIdRef.current) {
          socketRef.current?.emit('ice-candidate', {
            toSocketId: callerSocketIdRef.current,
            candidate: event.candidate,
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          setMediaState('connected');
        } else if (state === 'failed') {
          setMediaState('failed');
          toast.error('Voice blocked by mobile network (TURN server needed)');
        } else if (state === 'disconnected') {
          setMediaState('connecting');
        }
      };

      pc.ontrack = (event) => {
        const remoteStream =
          event.streams && event.streams[0]
            ? event.streams[0]
            : new MediaStream([event.track]);

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.muted = false;
          remoteAudioRef.current.volume = 1;
          remoteAudioRef.current
            .play()
            .then(() => setAudioBlocked(false))
            .catch(() => setAudioBlocked(true));
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(incoming.offer));

      while (pendingRemoteIceRef.current.length > 0) {
        const candidate = pendingRemoteIceRef.current.shift();
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socketRef.current?.emit('answer-call', {
        toSocketId: incoming.fromSocketId,
        answer,
      });

      setStatus('connected');
      setDuration(0);
      timerRef.current = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } catch (error) {
      console.error('Accept call error:', error);
      toast.error(
        error.name === 'NotAllowedError'
          ? 'Please allow microphone access'
          : 'Could not connect call'
      );
      handleDeclineCall();
    }
  };

  const handleDeclineCall = () => {
    if (incoming?.fromSocketId) {
      socketRef.current?.emit('reject-call', {
        toSocketId: incoming.fromSocketId,
        reason: 'Call declined by customer',
      });
    }
    cleanupCall();
  };

  const handleEndCall = () => {
    if (callerSocketIdRef.current) {
      socketRef.current?.emit('end-call', {
        toSocketId: callerSocketIdRef.current,
      });
    }
    cleanupCall();
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  };

  return (
    <div className="min-h-screen bg-[#1f1712] text-[#faf7f2] flex items-center justify-center p-4">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      <div className="w-full max-w-sm bg-[#2b211a] border border-[#423328] rounded-3xl shadow-2xl p-6">
        {/* Top Status Bar */}
        <div className="flex items-center justify-between text-xs text-[#c7b4a4] mb-6">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Smartphone className="w-3.5 h-3.5 text-[#f0763d]" />
            Customer Phone
          </span>
          {registered ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-medium">
              <Wifi className="w-3 h-3" /> Online
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#9a7b66]">
              <WifiOff className="w-3 h-3" />{' '}
              {socketConnected ? 'Not Active' : 'Connecting...'}
            </span>
          )}
        </div>

        {/* 1. Incoming Call Screen */}
        {status === 'ringing' && incoming ? (
          <div className="py-8 text-center">
            <div className="w-20 h-20 mx-auto rounded-full bg-[#d95d24]/20 border-2 border-[#f0763d] flex items-center justify-center animate-pulse mb-4">
              <Phone className="w-8 h-8 text-[#f0763d]" />
            </div>
            <p className="text-xs uppercase tracking-widest text-[#f0763d] font-semibold">
              Incoming CRM Call
            </p>
            <h2 className="text-2xl font-bold mt-2">{incoming.callerName}</h2>
            <p className="text-xs text-[#c7b4a4] mt-1">
              Vibh-Anu CRM {incoming.agentCode ? `· ${incoming.agentCode}` : ''}
            </p>

            <div className="mt-10 flex items-center justify-center gap-10">
              <button
                type="button"
                onClick={handleDeclineCall}
                className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition cursor-pointer"
                title="Decline"
              >
                <PhoneOff className="w-7 h-7" />
              </button>
              <button
                type="button"
                onClick={handleAcceptCall}
                className="w-16 h-16 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg transition cursor-pointer"
                title="Accept"
              >
                <Phone className="w-7 h-7" />
              </button>
            </div>
          </div>
        ) : status === 'connected' ? (
          /* 2. Active Call Screen */
          <div className="py-8 text-center">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold mb-4 ${
                mediaState === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : mediaState === 'failed'
                  ? 'bg-red-500/15 text-red-400'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  mediaState === 'connected'
                    ? 'bg-emerald-400 animate-pulse'
                    : mediaState === 'failed'
                    ? 'bg-red-400'
                    : 'bg-amber-300 animate-pulse'
                }`}
              />
              {mediaState === 'connected'
                ? 'Live Voice Connected'
                : mediaState === 'failed'
                ? 'Network Blocked Audio'
                : 'Connecting Audio...'}
            </div>

            <h2 className="text-xl font-bold">{incoming?.callerName || 'CRM Agent'}</h2>
            <p className="text-3xl font-mono font-bold text-[#f0763d] mt-3">
              {formatDuration(duration)}
            </p>
            <p className="text-xs text-[#c7b4a4] mt-2">
              Audio is being recorded automatically in CRM
            </p>

            {audioBlocked && (
              <button
                type="button"
                onClick={unlockSpeakerAudio}
                className="mt-4 px-4 py-2 rounded-xl bg-amber-500 text-[#1f1712] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                Tap to Enable Speaker Audio
              </button>
            )}

            <div className="mt-10 flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={toggleMute}
                className={`w-13 h-13 rounded-full flex items-center justify-center border transition cursor-pointer ${
                  isMuted
                    ? 'bg-white text-[#1f1712] border-white'
                    : 'bg-[#3a2d24] text-white border-[#574538]'
                }`}
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={handleEndCall}
                className="w-15 h-15 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition cursor-pointer"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </div>
          </div>
        ) : registered ? (
          /* 3. Online Standby Screen */
          <div className="py-6 text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mb-4 relative">
              <span className="w-3.5 h-3.5 rounded-full bg-emerald-400 animate-ping absolute" />
              <Phone className="w-6 h-6 text-emerald-400 relative" />
            </div>

            <p className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">
              Ready to Receive Calls
            </p>
            <h2 className="text-2xl font-mono font-bold text-white tracking-wider mt-2">
              {registered.phone}
            </h2>
            <p className="text-sm text-[#c7b4a4] mt-0.5">{registered.name}</p>

            <div className="mt-6 p-3.5 rounded-2xl bg-[#1f1712] border border-[#423328] text-xs text-[#c7b4a4] leading-relaxed">
              Keep this screen open. Dial{' '}
              <span className="font-mono font-semibold text-white">
                {registered.phone}
              </span>{' '}
              from the CRM dashboard to ring this phone live.
            </div>

            <button
              type="button"
              onClick={handleGoOffline}
              className="mt-6 w-full py-2.5 rounded-xl border border-[#4a3a2f] hover:border-[#f0763d] text-xs font-semibold text-[#c7b4a4] hover:text-white flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Change Number / Go Offline
            </button>
          </div>
        ) : (
          /* 4. Initial Number Setup Screen */
          <div>
            <h2 className="text-lg font-bold mb-1">Activate Customer Phone</h2>
            <p className="text-xs text-[#c7b4a4] mb-5">
              Enter any 10-digit number you want the CRM dialer to call.
            </p>

            <form onSubmit={handleGoOnline} autoComplete="off" className="space-y-3.5">
              <div>
                <label className="block text-[11px] uppercase tracking-wide text-[#c7b4a4] mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="e.g. Rohan Malhotra"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1f1712] border border-[#4a3a2f] text-sm text-white placeholder-[#7a6354] focus:outline-none focus:border-[#f0763d]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wide text-[#c7b4a4] mb-1">
                  10-Digit Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  autoComplete="off"
                  value={phoneInput}
                  onChange={(e) =>
                    setPhoneInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))
                  }
                  placeholder="e.g. 9876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1f1712] border border-[#4a3a2f] text-base font-mono text-white placeholder-[#7a6354] tracking-wider focus:outline-none focus:border-[#f0763d]"
                />
              </div>

              <button
                type="submit"
                disabled={!socketConnected}
                className="w-full py-3 rounded-xl bg-[#d95d24] hover:bg-[#c24d18] text-white font-semibold text-sm transition cursor-pointer disabled:opacity-50"
              >
                Go Online & Wait for Call
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
