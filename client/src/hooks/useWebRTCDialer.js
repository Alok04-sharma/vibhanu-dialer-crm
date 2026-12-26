import { useCallback, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import toast from "react-hot-toast";
import api, { API_BASE_URL } from "../api/axios";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

const getSupportedMimeType = () => {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
};

const getExtensionForMime = (mime) => {
  if (mime.includes("mp4")) return ".mp4";
  if (mime.includes("ogg")) return ".ogg";
  return ".webm";
};

export const useWebRTCDialer = ({ token, user, onCallSaved }) => {
  const [socketConnected, setSocketConnected] = useState(false);
  const [onlineReceivers, setOnlineReceivers] = useState([]);
  const [callState, setCallState] = useState("idle"); // idle | dialing | ringing | connected | saving
  const [activeCall, setActiveCall] = useState(null); // { phoneNumber, leadName }
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const peerSocketIdRef = useRef(null);
  const pendingLocalIceRef = useRef([]);
  const pendingRemoteIceRef = useRef([]);

  const audioCtxRef = useRef(null);
  const mixDestRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const recordingMimeRef = useRef("audio/webm");

  const timerRef = useRef(null);
  const durationRef = useRef(0);
  const activeCallRef = useRef(null);
  const callStateRef = useRef("idle");
  const finalizingRef = useRef(false);
  const ringIntervalRef = useRef(null);
  const onCallSavedRef = useRef(onCallSaved);

  useEffect(() => {
    onCallSavedRef.current = onCallSaved;
  }, [onCallSaved]);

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
        osc.type = "sine";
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
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      mixDestRef.current = null;
    }

    peerSocketIdRef.current = null;
    pendingLocalIceRef.current = [];
    pendingRemoteIceRef.current = [];
    setIsMuted(false);
    setIsRecording(false);
  }, [stopRingbackTone]);

  const stopRecorderAndGetBlob = () => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state === "inactive") {
        resolve(null);
        return;
      }

      recorder.onstop = () => {
        const mime = recordingMimeRef.current || "audio/webm";
        const blob =
          recordedChunksRef.current.length > 0
            ? new Blob(recordedChunksRef.current, { type: mime })
            : null;
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        resolve(blob);
      };

      try {
        recorder.stop();
      } catch {
        mediaRecorderRef.current = null;
        resolve(null);
      }
    });
  };

  const startAutoRecording = () => {
    if (!mixDestRef.current || mediaRecorderRef.current) return;

    try {
      const mimeType = getSupportedMimeType();
      recordingMimeRef.current = mimeType || "audio/webm";
      recordedChunksRef.current = [];

      const recorder = mimeType
        ? new MediaRecorder(mixDestRef.current.stream, { mimeType })
        : new MediaRecorder(mixDestRef.current.stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.start(250);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch (err) {
      console.error("Auto-recording start error:", err);
      toast.error("Could not start auto-recording");
    }
  };

  const finalizeCall = useCallback(
    async ({ status = "completed", notifyPeer = false } = {}) => {
      if (finalizingRef.current) return;
      finalizingRef.current = true;

      const peerId = peerSocketIdRef.current;
      const callMeta = activeCallRef.current;
      const finalDuration = durationRef.current;

      if (notifyPeer && socketRef.current && peerId) {
        socketRef.current.emit("end-call", { toSocketId: peerId });
      }

      const wasConnected = callStateRef.current === "connected";
      const audioBlob = await stopRecorderAndGetBlob();
      cleanupMediaResources();

      if (
        callMeta &&
        (wasConnected || status === "rejected" || status === "missed")
      ) {
        setSyncedCallState("saving");
        try {
          const formData = new FormData();
          formData.append("phoneNumber", callMeta.phoneNumber);
          formData.append("leadName", callMeta.leadName || "Direct Dial");
          formData.append("duration", String(finalDuration));
          formData.append("status", status);
          formData.append("direction", "outbound");

          if (audioBlob && audioBlob.size > 0) {
            const ext = getExtensionForMime(recordingMimeRef.current);
            formData.append(
              "recording",
              audioBlob,
              `call-${callMeta.phoneNumber}-${Date.now()}${ext}`
            );
          }

          const { data } = await api.post("/calls", formData, {
            headers: { "Content-Type": "multipart/form-data" },
          });

          if (onCallSavedRef.current) {
            onCallSavedRef.current(data);
          }

          if (status === "completed") {
            toast.success("Call recording saved automatically in CRM");
          }
        } catch (error) {
          toast.error(
            error.response?.data?.message || "Failed to save call recording"
          );
        }
      }

      activeCallRef.current = null;
      durationRef.current = 0;
      setActiveCall(null);
      setDuration(0);
      setSyncedCallState("idle");
      finalizingRef.current = false;
    },
    [cleanupMediaResources]
  );

  useEffect(() => {
    if (!token) return;

    const socket = io(API_BASE_URL, {
      auth: { token, role: "agent" },
      transports: ["websocket", "polling"],
    });

    socketRef.current = socket;

    socket.on("connect", () => setSocketConnected(true));
    socket.on("disconnect", () => setSocketConnected(false));

    socket.on("online-receivers", (list) => {
      setOnlineReceivers(Array.isArray(list) ? list : []);
    });

    socket.on("call-unavailable", ({ message }) => {
      toast.error(message || "Receiver is offline");
      cleanupMediaResources();
      activeCallRef.current = null;
      setActiveCall(null);
      setSyncedCallState("idle");
    });

    socket.on("call-ringing", ({ toSocketId, receiverName }) => {
      peerSocketIdRef.current = toSocketId;
      setSyncedCallState("ringing");
      startRingbackTone();

      if (
        activeCallRef.current &&
        activeCallRef.current.leadName === "Direct Dial" &&
        receiverName
      ) {
        activeCallRef.current = {
          ...activeCallRef.current,
          leadName: receiverName,
        };
        setActiveCall(activeCallRef.current);
      }

      while (pendingLocalIceRef.current.length > 0) {
        const candidate = pendingLocalIceRef.current.shift();
        socket.emit("ice-candidate", { toSocketId, candidate });
      }
    });

    socket.on("call-answered", async ({ answer }) => {
      stopRingbackTone();
      const pc = pcRef.current;
      if (!pc) return;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        while (pendingRemoteIceRef.current.length > 0) {
          const candidate = pendingRemoteIceRef.current.shift();
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }

        setSyncedCallState("connected");
        durationRef.current = 0;
        setDuration(0);
        timerRef.current = setInterval(() => {
          durationRef.current += 1;
          setDuration(durationRef.current);
        }, 1000);

        startAutoRecording();
        toast.success("Call connected — Auto Recording started");
      } catch (err) {
        console.error("Answer handling error:", err);
        finalizeCall({ status: "failed", notifyPeer: true });
      }
    });

    socket.on("call-rejected", ({ reason }) => {
      toast.error(reason || "Call declined");
      finalizeCall({ status: "rejected", notifyPeer: false });
    });

    socket.on("ice-candidate", async ({ candidate }) => {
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

    socket.on("call-ended", () => {
      if (callStateRef.current !== "idle") {
        toast("Customer ended the call");
        finalizeCall({
          status: callStateRef.current === "connected" ? "completed" : "missed",
          notifyPeer: false,
        });
      }
    });

    return () => {
      cleanupMediaResources();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    token,
    cleanupMediaResources,
    finalizeCall,
    startRingbackTone,
    stopRingbackTone,
  ]);

  const startCall = async (phoneNumber, leadName = "Direct Dial") => {
    const cleanPhone = String(phoneNumber || "")
      .replace(/\D/g, "")
      .slice(-10);
    if (cleanPhone.length < 6) {
      toast.error("Enter a valid phone number");
      return;
    }

    if (!socketRef.current || !socketConnected) {
      toast.error("Dialer is reconnecting. Please wait...");
      return;
    }

    if (callStateRef.current !== "idle") {
      toast.error("Finish the current call first");
      return;
    }

    try {
      finalizingRef.current = false;
      setSyncedCallState("dialing");
      activeCallRef.current = { phoneNumber: cleanPhone, leadName };
      setActiveCall(activeCallRef.current);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }
      const mixDest = audioCtx.createMediaStreamDestination();
      const localSource = audioCtx.createMediaStreamSource(stream);
      localSource.connect(mixDest);

      audioCtxRef.current = audioCtx;
      mixDestRef.current = mixDest;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        if (peerSocketIdRef.current) {
          socketRef.current?.emit("ice-candidate", {
            toSocketId: peerSocketIdRef.current,
            candidate: event.candidate,
          });
        } else {
          pendingLocalIceRef.current.push(event.candidate);
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (!remoteStream) return;

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          remoteAudioRef.current.play().catch(() => {});
        }

        if (audioCtxRef.current && mixDestRef.current) {
          try {
            const remoteSource =
              audioCtxRef.current.createMediaStreamSource(remoteStream);
            remoteSource.connect(mixDestRef.current);
          } catch (err) {
            console.error("Remote audio mixing error:", err);
          }
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socketRef.current.emit("call-user", {
        toPhone: cleanPhone,
        offer,
        callerName: user?.name || "CRM Agent",
        agentCode: user?.agentCode || "",
      });
    } catch (error) {
      console.error("Start call failed:", error);
      toast.error(
        error.name === "NotAllowedError"
          ? "Microphone permission denied"
          : "Could not start call"
      );
      cleanupMediaResources();
      activeCallRef.current = null;
      setActiveCall(null);
      setSyncedCallState("idle");
    }
  };

  const endCall = () => {
    if (callStateRef.current === "idle" || callStateRef.current === "saving")
      return;
    finalizeCall({
      status: callStateRef.current === "connected" ? "completed" : "missed",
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
    activeCall,
    duration,
    isMuted,
    isRecording,
    remoteAudioRef,
    startCall,
    endCall,
    toggleMute,
  };
};
