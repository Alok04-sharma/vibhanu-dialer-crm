import { useState } from "react";
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Delete,
  Radio,
  Wifi,
  WifiOff,
  Loader2,
  Smartphone,
  Volume2,
} from "lucide-react";

const KEYPAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

const formatDuration = (sec = 0) => {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
};

export default function DialerPanel({
  socketConnected,
  onlineReceivers,
  callState,
  mediaState,
  audioBlocked,
  activeCall,
  duration,
  isMuted,
  isRecording,
  telephony,
  onStartCall,
  onEndCall,
  onToggleMute,
  onUnlockAudio,
  onOpenQR,
}) {
  const [number, setNumber] = useState("");

  const isBusy = callState !== "idle";

  const handleDigit = (digit) => {
    if (isBusy) return;
    if (number.length < 12) setNumber((prev) => prev + digit);
  };

  const handleBackspace = () => {
    if (isBusy) return;
    setNumber((prev) => prev.slice(0, -1));
  };

  const handleDial = (e) => {
    e?.preventDefault();
    if (!number.trim() || isBusy) return;
    onStartCall(number.trim(), "Direct Dial");
  };

  return (
    <div className="bg-white border border-[#ece2d6] rounded-2xl shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#f0e7dc] flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-[#261c15]">
            Integrated Dialer
          </h2>
          <p className="text-[11px] text-[#7c5c46]">
            Engine: {telephony?.provider || "WEBRTC"} · Auto-Recording ON
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
            socketConnected
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-amber-50 text-amber-700 border border-amber-200"
          }`}
        >
          {socketConnected ? (
            <>
              <Wifi className="w-3 h-3" /> Ready
            </>
          ) : (
            <>
              <WifiOff className="w-3 h-3" /> Offline
            </>
          )}
        </span>
      </div>

      {/* Active Call State vs Idle Keypad */}
      {isBusy ? (
        <div className="p-6 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#fff1ea] text-[#d95d24] text-xs font-semibold mb-4">
            {callState === "saving" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Saving Recording to CRM...
              </>
            ) : isRecording ? (
              <>
                <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                AUTO RECORDING LIVE
              </>
            ) : (
              <>
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                {callState === "ringing"
                  ? "Ringing Customer Phone..."
                  : "Dialing..."}
              </>
            )}
          </div>

          <div className="w-16 h-16 mx-auto rounded-full bg-[#faf7f2] border-2 border-[#d95d24] flex items-center justify-center text-xl font-bold text-[#d95d24] mb-3">
            {(activeCall?.leadName || "C").charAt(0).toUpperCase()}
          </div>

          <h3 className="text-base font-bold text-[#261c15]">
            {activeCall?.leadName || "Direct Dial"}
          </h3>
          <p className="text-sm text-[#7c5c46] font-mono mt-0.5">
            {activeCall?.phoneNumber}
          </p>

          <div className="mt-3 text-2xl font-mono font-bold text-[#261c15]">
            {callState === "connected" ? formatDuration(duration) : "--:--"}
          </div>

          {callState === "connected" && (
            <div className="mt-2">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  mediaState === "connected"
                    ? "bg-emerald-50 text-emerald-700"
                    : mediaState === "failed"
                    ? "bg-red-50 text-red-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {mediaState === "connected"
                  ? "2-Way Voice Active"
                  : mediaState === "failed"
                  ? "Network Blocked Voice (TURN Needed)"
                  : "Connecting Voice Channel..."}
              </span>
            </div>
          )}

          {audioBlocked && callState === "connected" && (
            <button
              type="button"
              onClick={onUnlockAudio}
              className="mt-3 px-3.5 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Tap to Enable Speaker
            </button>
          )}

          <div className="mt-6 flex items-center justify-center gap-4">
            <button
              type="button"
              disabled={callState !== "connected"}
              onClick={onToggleMute}
              className={`w-12 h-12 rounded-full border flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
                isMuted
                  ? "bg-[#261c15] text-white border-[#261c15]"
                  : "bg-[#faf7f2] text-[#261c15] border-[#e5d8c8] hover:border-[#d95d24]"
              }`}
              title={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? (
                <MicOff className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            <button
              type="button"
              disabled={callState === "saving"}
              onClick={onEndCall}
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-md transition cursor-pointer disabled:opacity-50"
              title="End Call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5">
          {/* Number Input */}
          <form onSubmit={handleDial} className="relative mb-4">
            <input
              type="tel"
              value={number}
              onChange={(e) =>
                setNumber(e.target.value.replace(/[^0-9+*#]/g, ""))
              }
              placeholder="Enter 10-digit number"
              className="w-full pl-4 pr-11 py-3 rounded-xl border border-[#e5d8c8] bg-[#fdfbf8] text-center text-lg font-mono font-semibold text-[#261c15] tracking-wider focus:outline-none focus:border-[#d95d24]"
            />
            {number && (
              <button
                type="button"
                onClick={handleBackspace}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#7c5c46] hover:text-[#261c15] cursor-pointer"
                title="Backspace"
              >
                <Delete className="w-4 h-4" />
              </button>
            )}
          </form>

          {/* Keypad */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {KEYPAD.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleDigit(key)}
                className="py-2.5 rounded-xl border border-[#efe5d8] bg-[#faf7f2] hover:bg-[#fff1ea] hover:border-[#d95d24] text-base font-semibold text-[#261c15] transition cursor-pointer"
              >
                {key}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDial}
            disabled={!number.trim() || !socketConnected}
            className="w-full py-3 rounded-xl bg-[#d95d24] hover:bg-[#c24d18] text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
          >
            <Phone className="w-4 h-4" />
            Call Now (Auto Record)
          </button>

          {/* Live Online Customer Receivers */}
          <div className="mt-5 pt-4 border-t border-[#f0e7dc]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#7c5c46]">
                Online Customer Phones ({onlineReceivers.length})
              </span>
              <button
                type="button"
                onClick={onOpenQR}
                className="text-[11px] font-semibold text-[#d95d24] hover:underline cursor-pointer"
              >
                + Connect Phone
              </button>
            </div>

            {onlineReceivers.length === 0 ? (
              <button
                type="button"
                onClick={onOpenQR}
                className="w-full p-3 rounded-xl border border-dashed border-[#dfd0be] bg-[#faf7f2] text-xs text-[#7c5c46] hover:border-[#d95d24] flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#d95d24]" />
                No phone online — Click to open Receiver QR
              </button>
            ) : (
              <div className="space-y-1.5">
                {onlineReceivers.map((rec) => (
                  <div
                    key={rec.phone}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#faf7f2] border border-[#ece2d6]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span className="text-xs font-semibold text-[#261c15] truncate">
                          {rec.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#7c5c46]">
                        {rec.phone}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartCall(rec.phone, rec.name)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#d95d24] hover:bg-[#c24d18] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Phone className="w-3 h-3" /> Call
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
