const mongoose = require('mongoose');

const callLogSchema = new mongoose.Schema(
  {
    agent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    leadName: {
      type: String,
      default: 'Direct Dial',
      trim: true,
    },
    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },
    direction: {
      type: String,
      enum: ['outbound', 'inbound'],
      default: 'outbound',
    },
    status: {
      type: String,
      enum: ['completed', 'missed', 'rejected', 'failed'],
      default: 'completed',
    },
    duration: {
      type: Number,
      default: 0,
    },
    provider: {
      type: String,
      default: 'WEBRTC',
    },
    recordingUrl: {
      type: String,
      default: '',
    },
    recordingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CallRecording',
      default: null,
    },
    recordingSize: {
      type: Number,
      default: 0,
    },
    recordingMimeType: {
      type: String,
      default: 'audio/webm',
    },
    aiSummary: {
      summary: { type: String, default: '' },
      sentiment: {
        type: String,
        enum: ['Positive', 'Neutral', 'Negative', ''],
        default: '',
      },
      sentimentReason: { type: String, default: '' },
      customerIntent: { type: String, default: '' },
      audioQuality: {
        type: String,
        enum: ['Clear', 'Partial / Noisy', 'Mostly Silent / Too Short', ''],
        default: '',
      },
      keyPoints: {
        type: [String],
        default: [],
      },
      transcript: { type: String, default: '' },
      actionItem: { type: String, default: '' },
      generatedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CallLog', callLogSchema);
