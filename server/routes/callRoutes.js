const express = require("express");
const {
  saveCallLog,
  getCallLogs,
  generateAISummary,
} = require("../controllers/callController");
const { protect } = require("../middleware/authMiddleware");
const { uploadRecording } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.get("/", protect, getCallLogs);
router.post("/", protect, uploadRecording.single("recording"), saveCallLog);
router.post("/:id/ai-summary", protect, generateAISummary);

module.exports = router;
