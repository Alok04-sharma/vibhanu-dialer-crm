const path = require('path');
const multer = require('multer');

const ALLOWED_MIMES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'video/webm',
  'video/mp4',
];

const ALLOWED_EXTENSIONS = ['.webm', '.ogg', '.mp4', '.m4a', '.aac', '.mp3', '.wav'];

const fileFilter = (req, file, cb) => {
  const baseMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();

  if (ALLOWED_MIMES.includes(baseMime)) {
    return cb(null, true);
  }

  if (
    (!baseMime || baseMime === 'application/octet-stream') &&
    ALLOWED_EXTENSIONS.includes(ext)
  ) {
    return cb(null, true);
  }

  return cb(new Error(`Unsupported audio format: ${file.mimetype}`), false);
};

// Store in memory (max 15 MB) so the audio persists inside MongoDB Atlas
// even on ephemeral hosts like Render free tier and works across local + live.
const uploadRecording = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 15 * 1024 * 1024 },
});

module.exports = { uploadRecording };
