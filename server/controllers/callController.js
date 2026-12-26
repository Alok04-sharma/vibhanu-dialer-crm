const path = require("path");
const CallLog = require("../models/CallLog");
const Lead = require("../models/Lead");
const { generateCallSummaryFromAudio } = require("../services/aiService");
const { getActiveProvider } = require("../services/telephonyAdapter");

const normalizePhone = (phone = "") => phone.replace(/\D/g, "").slice(-10);

const saveCallLog = async (req, res) => {
  try {
    const { phoneNumber, leadName, duration, status, direction } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ message: "phoneNumber is required" });
    }

    const cleanPhone = normalizePhone(phoneNumber) || phoneNumber.trim();
    const matchedLead = await Lead.findOne({ phone: cleanPhone });

    let recordingUrl = "";
    let recordingMimeType = "audio/webm";

    if (req.file) {
      recordingUrl = `/uploads/${req.file.filename}`;
      recordingMimeType = (req.file.mimetype || "audio/webm")
        .split(";")[0]
        .trim();
    }

    const callLog = await CallLog.create({
      agent: req.user._id,
      lead: matchedLead ? matchedLead._id : null,
      leadName: leadName || (matchedLead ? matchedLead.name : "Direct Dial"),
      phoneNumber: cleanPhone,
      direction: direction || "outbound",
      status: status || "completed",
      duration: Number(duration) || 0,
      provider: getActiveProvider(),
      recordingUrl,
      recordingMimeType,
    });

    if (
      matchedLead &&
      matchedLead.status === "New" &&
      callLog.status === "completed"
    ) {
      matchedLead.status = "Contacted";
      await matchedLead.save();
    }

    const populated = await CallLog.findById(callLog._id)
      .populate("agent", "name email agentCode")
      .populate("lead", "name company status");

    return res.status(201).json(populated);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getCallLogs = async (req, res) => {
  try {
    const logs = await CallLog.find()
      .populate("agent", "name email agentCode")
      .populate("lead", "name company status")
      .sort({ createdAt: -1 });

    return res.json(logs);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const generateAISummary = async (req, res) => {
  try {
    const callLog = await CallLog.findById(req.params.id);

    if (!callLog) {
      return res.status(404).json({ message: "Call log not found" });
    }

    if (!callLog.recordingUrl) {
      return res
        .status(400)
        .json({ message: "No audio recording available for this call" });
    }

    const fileName = path.basename(callLog.recordingUrl);
    const filePath = path.join(__dirname, "../uploads", fileName);

    const aiResult = await generateCallSummaryFromAudio(
      filePath,
      callLog.recordingMimeType
    );
    callLog.aiSummary = aiResult;
    await callLog.save();

    const populated = await CallLog.findById(callLog._id)
      .populate("agent", "name email agentCode")
      .populate("lead", "name company status");

    return res.json(populated);
  } catch (error) {
    console.error("AI Summary Error:", error.message);
    return res.status(500).json({
      message: error.message || "Failed to generate AI call summary",
    });
  }
};

module.exports = { saveCallLog, getCallLogs, generateAISummary };
