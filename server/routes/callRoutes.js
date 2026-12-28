const express = require('express');
const {
  getIceServers,
  saveCallLog,
  getCallLogs,
  streamCallRecording,
  generateAISummary,
} = require('../controllers/callController');
const { protect } = require('../middleware/authMiddleware');
const { uploadRecording } = require('../middleware/uploadMiddleware');

const router = express.Router();

router.get('/ice-servers', getIceServers);
router.get('/', protect, getCallLogs);
router.get('/:id/recording', streamCallRecording);
router.post('/', protect, uploadRecording.single('recording'), saveCallLog);
router.post('/:id/ai-summary', protect, generateAISummary);

module.exports = router;
