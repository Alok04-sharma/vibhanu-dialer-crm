import { useState } from "react";
import { X, Copy, Check, ExternalLink, Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

export default function ReceiverQRModal({ isOpen, onClose }) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const receiverUrl = `${window.location.origin}/receiver`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiverUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard fallback
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#ece2d6] shadow-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#fff1ea] text-[#d95d24] flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#261c15]">
                Customer Phone Receiver
              </h3>
              <p className="text-xs text-[#7c5c46]">
                Scan on mobile or open in a second tab
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7c5c46] hover:bg-[#faf7f2] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-[#faf7f2] border border-[#ece2d6] rounded-2xl p-5 flex flex-col items-center">
          <div className="bg-white p-3 rounded-xl border border-[#ece2d6]">
            <QRCodeSVG value={receiverUrl} size={172} fgColor="#261c15" />
          </div>
          <p className="text-xs text-[#7c5c46] text-center mt-3">
            Enter any 10-digit number on the Customer Phone screen, then dial
            that exact number from this CRM.
          </p>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={receiverUrl}
            className="flex-1 px-3 py-2 rounded-xl border border-[#e5d8c8] bg-[#fdfbf8] text-xs text-[#5c4333]"
          />
          <button
            onClick={handleCopy}
            className="px-3 py-2 rounded-xl border border-[#e5d8c8] hover:bg-[#faf7f2] text-xs font-semibold text-[#261c15] flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <a
            href="/receiver"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2.5 px-4 rounded-xl bg-[#d95d24] hover:bg-[#c24d18] text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Receiver in New Tab (Quick Local Test)
          </a>
        </div>
      </div>
    </div>
  );
}
