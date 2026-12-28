import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Sparkles,
  Loader2,
  Download,
  PhoneOutgoing,
  Clock,
  CheckCircle2,
  AlertCircle,
  Volume2,
  ChevronDown,
  ChevronUp,
  FileText,
  ListChecks,
} from 'lucide-react';
import { API_BASE_URL } from '../api/axios';

const formatTime = (sec = 0) => {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
};

const sentimentStyles = {
  Positive: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Neutral: 'bg-amber-50 text-amber-700 border-amber-200',
  Negative: 'bg-red-50 text-red-700 border-red-200',
};

const qualityStyles = {
  Clear: 'bg-white text-[#5c4333] border-[#e5d8c8]',
  'Partial / Noisy': 'bg-amber-50 text-amber-800 border-amber-200',
  'Mostly Silent / Too Short': 'bg-red-50 text-red-700 border-red-200',
};

let activeAudioElement = null;

function SyncAudioPlayer({ src, fallbackDuration }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(fallbackDuration || 0);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setTotalDuration(fallbackDuration || 0);
    setErrorMsg('');

    const audio = audioRef.current;
    if (!audio) return;

    const diagnoseError = async () => {
      try {
        const res = await fetch(src, {
          method: 'GET',
          headers: { Range: 'bytes=0-0' },
        });
        if (!res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const payload = await res.json();
            if (payload?.message) {
              setErrorMsg(payload.message);
              return;
            }
          }
          setErrorMsg(
            res.status === 404
              ? 'Recording file not found on server. Make a fresh test call.'
              : `Could not load recording (HTTP ${res.status}).`
          );
          return;
        }
      } catch {
        setErrorMsg('Cannot reach server to load audio.');
        return;
      }
      setErrorMsg('Audio format could not be played in this browser. Try Download.');
    };

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setTotalDuration(audio.duration);
      }
    };
    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onPlay = () => {
      if (activeAudioElement && activeAudioElement !== audio) {
        activeAudioElement.pause();
      }
      activeAudioElement = audio;
      setIsPlaying(true);
      setIsBuffering(false);
      setErrorMsg('');
    };
    const onPause = () => {
      setIsPlaying(false);
      setIsBuffering(false);
    };
    const onEnded = () => {
      setIsPlaying(false);
      setIsBuffering(false);
      setCurrentTime(0);
      if (activeAudioElement === audio) {
        activeAudioElement = null;
      }
    };
    const onWaiting = () => setIsBuffering(true);
    const onCanPlay = () => setIsBuffering(false);
    const onError = () => {
      setIsPlaying(false);
      setIsBuffering(false);
      diagnoseError();
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('durationchange', onLoaded);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('durationchange', onLoaded);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('error', onError);
      if (activeAudioElement === audio) {
        activeAudioElement = null;
      }
    };
  }, [src, fallbackDuration]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      return;
    }

    setErrorMsg('');
    setIsBuffering(true);
    audio.muted = false;
    audio.volume = 1;

    try {
      if (audio.error) {
        audio.load();
      }
      await audio.play();
    } catch (err) {
      setIsPlaying(false);
      setIsBuffering(false);
      if (err?.name === 'NotSupportedError') {
        try {
          const res = await fetch(src, {
            method: 'GET',
            headers: { Range: 'bytes=0-0' },
          });
          if (!res.ok) {
            const payload = await res.json().catch(() => null);
            setErrorMsg(
              payload?.message ||
                'Recording file not found on server. Make a fresh test call.'
            );
            return;
          }
        } catch {
          // Fall through to generic message
        }
        setErrorMsg('Audio format not supported by this browser. Try Download.');
      } else {
        setErrorMsg('Could not play recording. Check server connection or try Download.');
      }
    }
  };

  const handleSeek = (e) => {
    const audio = audioRef.current;
    if (!audio || !totalDuration) return;
    const val = Number(e.target.value);
    try {
      audio.currentTime = val;
      setCurrentTime(val);
    } catch {
      // Ignore seek error while metadata is unavailable
    }
  };

  const safeMax = totalDuration > 0 ? totalDuration : 1;
  const downloadSrc = src.includes('?') ? `${src}&download=1` : `${src}?download=1`;

  return (
    <div>
      <div className="flex items-center gap-2.5 bg-[#faf7f2] border border-[#ece2d6] rounded-xl px-3 py-2">
        <audio ref={audioRef} src={src} preload="metadata" playsInline />
        <button
          type="button"
          onClick={togglePlay}
          className="w-8 h-8 rounded-full bg-[#d95d24] hover:bg-[#c24d18] text-white flex items-center justify-center shrink-0 transition cursor-pointer"
          title={isPlaying ? 'Pause' : 'Play recording'}
        >
          {isBuffering ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <input
            type="range"
            min={0}
            max={safeMax}
            step={0.1}
            value={Math.min(currentTime, safeMax)}
            onChange={handleSeek}
            className="w-full accent-[#d95d24] h-1.5 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#7c5c46] mt-0.5">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(totalDuration)}</span>
          </div>
        </div>

        <a
          href={downloadSrc}
          download
          className="p-1.5 rounded-lg text-[#7c5c46] hover:text-[#261c15] hover:bg-white transition"
          title="Download recording"
        >
          <Download className="w-3.5 h-3.5" />
        </a>
      </div>

      {errorMsg && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-red-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}

function TranscriptAccordion({ transcript }) {
  const [open, setOpen] = useState(false);

  if (!transcript || !transcript.trim()) return null;

  const lines = transcript
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="mt-2.5 pt-2.5 border-t border-[#f2dfd2]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between text-xs font-semibold text-[#5c4333] hover:text-[#d95d24] transition cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-[#d95d24]" />
          {open ? 'Hide Call Transcript' : 'View Call Transcript'}
        </span>
        {open ? (
          <ChevronUp className="w-3.5 h-3.5" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" />
        )}
      </button>

      {open && (
        <div className="mt-2 p-3 rounded-lg bg-white border border-[#f0e0d4] space-y-1.5 max-h-56 overflow-y-auto">
          {lines.map((line, idx) => {
            const colonIndex = line.indexOf(':');
            if (colonIndex > 0 && colonIndex < 20) {
              const speaker = line.slice(0, colonIndex).trim();
              const text = line.slice(colonIndex + 1).trim();
              const isAgent = speaker.toLowerCase().includes('agent');
              return (
                <p key={idx} className="text-xs leading-relaxed text-[#261c15]">
                  <span
                    className={`font-bold mr-1 ${
                      isAgent ? 'text-[#d95d24]' : 'text-[#261c15]'
                    }`}
                  >
                    {speaker}:
                  </span>
                  {text}
                </p>
              );
            }
            return (
              <p key={idx} className="text-xs leading-relaxed text-[#261c15]">
                {line}
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function CallHistoryTable({
  logs,
  loading,
  aiLoadingId,
  onGenerateAI,
  onDialAgain,
}) {
  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-[#7c5c46]">
        Loading call recordings...
      </div>
    );
  }

  if (!logs.length) {
    return (
      <div className="p-10 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#faf7f2] border border-[#ece2d6] flex items-center justify-center text-[#d95d24] mb-3">
          <Volume2 className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-[#261c15]">No call recordings yet</h3>
        <p className="text-xs text-[#7c5c46] mt-1">
          Make a live call from the dialer — it will auto-record and appear here immediately.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-[#f0e7dc]">
      {logs.map((log) => {
        const hasRecording = Boolean(log.recordingUrl || log.recordingId);
        const hasAI = Boolean(log.aiSummary?.summary);
        const keyPoints = Array.isArray(log.aiSummary?.keyPoints)
          ? log.aiSummary.keyPoints.filter(Boolean)
          : [];
        const isGenerating = aiLoadingId === log._id;
        const audioSrc = hasRecording
          ? `${API_BASE_URL}/api/calls/${log._id}/recording`
          : '';

        return (
          <div key={log._id} className="p-4 hover:bg-[#fdfbf8] transition">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <PhoneOutgoing className="w-3.5 h-3.5 text-[#d95d24]" />
                  <span className="text-sm font-bold text-[#261c15]">
                    {log.leadName || 'Direct Dial'}
                  </span>
                  <span className="text-xs font-mono text-[#7c5c46]">
                    {log.phoneNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                      log.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] text-[#7c5c46]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {formatTime(log.duration)}
                  </span>
                  <span>
                    Agent: {log.agent?.name || 'CRM Agent'}
                    {log.agent?.agentCode ? ` (${log.agent.agentCode})` : ''}
                  </span>
                  <span>
                    {new Date(log.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {hasRecording && (
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onGenerateAI(log._id)}
                    className="px-3 py-1.5 rounded-xl bg-[#261c15] hover:bg-[#3d2e24] text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Analyzing Audio...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#f59e0b]" />
                        {hasAI ? 'Regenerate AI' : 'Generate AI Summary'}
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDialAgain(log.phoneNumber, log.leadName)}
                  className="px-2.5 py-1.5 rounded-xl border border-[#e5d8c8] hover:border-[#d95d24] text-xs font-semibold text-[#5c4333] cursor-pointer"
                >
                  Redial
                </button>
              </div>
            </div>

            {/* Audio Player */}
            {hasRecording ? (
              <div className="mt-3">
                <SyncAudioPlayer src={audioSrc} fallbackDuration={log.duration} />
              </div>
            ) : (
              <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#9a7b66]">
                <AlertCircle className="w-3.5 h-3.5" />
                No audio captured (call was not connected)
              </div>
            )}

            {/* AI Summary Card */}
            {hasAI && (
              <div className="mt-3 p-3.5 rounded-xl bg-[#fff8f3] border border-[#f2d6c4]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#d95d24]">
                    <Sparkles className="w-3.5 h-3.5" /> Gemini AI Call Analysis
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {log.aiSummary.customerIntent && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-white text-[#261c15] border-[#e5d8c8]">
                        Intent: {log.aiSummary.customerIntent}
                      </span>
                    )}
                    {log.aiSummary.audioQuality && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          qualityStyles[log.aiSummary.audioQuality] || qualityStyles.Clear
                        }`}
                      >
                        Audio: {log.aiSummary.audioQuality}
                      </span>
                    )}
                    {log.aiSummary.sentiment && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          sentimentStyles[log.aiSummary.sentiment] || sentimentStyles.Neutral
                        }`}
                      >
                        Sentiment: {log.aiSummary.sentiment}
                      </span>
                    )}
                  </div>
                </div>

                {/* Detailed Call Explanation */}
                <p className="text-xs text-[#261c15] leading-relaxed">
                  {log.aiSummary.summary}
                </p>

                {log.aiSummary.sentimentReason && (
                  <p className="text-[11px] text-[#7c5c46] italic mt-1">
                    {log.aiSummary.sentimentReason}
                  </p>
                )}

                {/* Key Discussion Points */}
                {keyPoints.length > 0 && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#f2dfd2]">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5c4333] mb-1.5">
                      <ListChecks className="w-3.5 h-3.5 text-[#d95d24]" />
                      Key Points Discussed
                    </div>
                    <ul className="space-y-1 pl-4 list-disc text-xs text-[#261c15] leading-relaxed">
                      {keyPoints.map((point, idx) => (
                        <li key={idx}>{point}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Action Item */}
                {log.aiSummary.actionItem && (
                  <div className="mt-2.5 pt-2.5 border-t border-[#f2dfd2] flex items-start gap-1.5 text-xs text-[#5c4333]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#d95d24] shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-[#261c15]">Next Action:</strong>{' '}
                      {log.aiSummary.actionItem}
                    </span>
                  </div>
                )}

                {/* Collapsible Speaker Transcript */}
                <TranscriptAccordion transcript={log.aiSummary.transcript} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
