const getActiveProvider = () => {
  return (process.env.TELEPHONY_PROVIDER || "WEBRTC").toUpperCase();
};

const getProviderConfig = () => {
  const provider = getActiveProvider();

  if (provider === "TWILIO" || provider === "EXOTEL") {
    return {
      provider,
      mode: "PSTN_GATEWAY",
      recordingMode: "SERVER_WEBHOOK",
      description: `Production PSTN calling via ${provider} API`,
    };
  }

  return {
    provider: "WEBRTC",
    mode: "BROWSER_VOIP",
    recordingMode: "AUTO_CLIENT_UPLOAD",
    description: "Live WebRTC calling with automatic dual-stream recording",
  };
};

// Production hook: normalizes Exotel/Twilio recording webhooks into CallLog fields
const parseExternalWebhook = (payload = {}) => {
  return {
    phoneNumber: payload.To || payload.CallTo || "",
    duration: Number(payload.RecordingDuration || payload.Duration || 0),
    recordingUrl: payload.RecordingUrl || "",
    status: payload.CallStatus === "completed" ? "completed" : "missed",
    provider: getActiveProvider(),
  };
};

module.exports = {
  getActiveProvider,
  getProviderConfig,
  parseExternalWebhook,
};
