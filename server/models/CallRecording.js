const mongoose = require('mongoose');

const callRecordingSchema = new mongoose.Schema(
  {
    callLog: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CallLog',
      required: true,
      index: true,
    },
    data: {
      type: Buffer,
      required: true,
    },
    mimeType: {
      type: String,
      default: 'audio/webm',
      trim: true,
    },
    size: {
      type: Number,
      default: 0,
    },
    originalName: {
      type: String,
      default: 'recording.webm',
      trim: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CallRecording', callRecordingSchema);
