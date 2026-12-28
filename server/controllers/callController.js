const fs = require('fs');
const https = require('https');
const path = require('path');
const mongoose = require('mongoose');
const CallLog = require('../models/CallLog');
const CallRecording = require('../models/CallRecording');
const Lead = require('../models/Lead');
const {
  generateCallSummaryFromAudio,
  generateCallSummaryFromBuffer,
} = require('../services/aiService');
const { getActiveProvider } = require('../services/telephonyAdapter');

const normalizePhone = (phone = '') => phone.replace(/\D/g, '').slice(-10);

const normalizeAudioMime = (mime = '', originalName = '') => {
  const base = String(mime || '').split(';')[0].trim().toLowerCase();
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/mp4' || base === 'audio/x-m4a' || base === 'audio/m4a') {
    return 'audio/mp4';
  }
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (base && base !== 'application/octet-stream') return base;

  const ext = path.extname(originalName || '').toLowerCase();
  if (ext === '.mp4' || ext === '.m4a') return 'audio/mp4';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.aac') return 'audio/aac';
  return 'audio/webm';
};

const getExtensionForMime = (mime = '') => {
  const lower = String(mime).toLowerCase();
  if (lower.includes('mp4')) return '.mp4';
  if (lower.includes('ogg')) return '.ogg';
  if (lower.includes('wav')) return '.wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return '.mp3';
  if (lower.includes('aac')) return '.aac';
  return '.webm';
};

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const fetchJson = (url) =>
  new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(5000, () => {
      req.destroy(new Error('TURN fetch timeout'));
    });
  });

const getIceServers = async (req, res) => {
  const turnUsername = (process.env.TURN_USERNAME || '').trim();
  const turnPassword = (process.env.TURN_PASSWORD || '').trim();

  if (turnUsername && turnPassword) {
    return res.json({
      iceServers: [
        { urls: 'stun:stun.relay.metered.ca:80' },
        {
          urls: 'turn:global.relay.metered.ca:80',
          username: turnUsername,
          credential: turnPassword,
        },
        {
          urls: 'turn:global.relay.metered.ca:80?transport=tcp',
          username: turnUsername,
          credential: turnPassword,
        },
        {
          urls: 'turn:global.relay.metered.ca:443',
          username: turnUsername,
          credential: turnPassword,
        },
        {
          urls: 'turns:global.relay.metered.ca:443?transport=tcp',
          username: turnUsername,
          credential: turnPassword,
        },
      ],
      hasTurn: true,
    });
  }

  const rawDomain = (process.env.METERED_DOMAIN || '').trim();
  const apiKey = (process.env.METERED_API_KEY || '').trim();

  if (rawDomain && apiKey) {
    const cleanDomain = rawDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const url = `https://${cleanDomain}/api/v1/turn/credentials?apiKey=${encodeURIComponent(
      apiKey
    )}`;

    try {
      const turnServers = await fetchJson(url);
      if (Array.isArray(turnServers) && turnServers.length > 0) {
        return res.json({
          iceServers: turnServers,
          hasTurn: true,
        });
      }
    } catch (error) {
      console.error('Metered TURN fetch failed, using STUN fallback:', error.message);
    }
  }

  return res.json({
    iceServers: DEFAULT_ICE_SERVERS,
    hasTurn: false,
  });
};

const saveCallLog = async (req, res) => {
  let createdRecordingId = null;

  try {
    const { phoneNumber, leadName, duration, status, direction } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ message: 'phoneNumber is required' });
    }

    const cleanPhone = normalizePhone(phoneNumber) || phoneNumber.trim();
    const matchedLead = await Lead.findOne({ phone: cleanPhone });
    const callLogId = new mongoose.Types.ObjectId();

    let recordingUrl = '';
    let recordingMimeType = 'audio/webm';
    let recordingSize = 0;

    if (req.file && req.file.buffer && req.file.buffer.length > 0) {
      recordingMimeType = normalizeAudioMime(req.file.mimetype, req.file.originalname);
      recordingSize = req.file.buffer.length;

      const recordingDoc = await CallRecording.create({
        callLog: callLogId,
        data: req.file.buffer,
        mimeType: recordingMimeType,
        size: recordingSize,
        originalName: req.file.originalname || `call-${cleanPhone}${getExtensionForMime(recordingMimeType)}`,
      });

      createdRecordingId = recordingDoc._id;
      recordingUrl = `/api/calls/${callLogId}/recording`;
    }

    const callLog = await CallLog.create({
      _id: callLogId,
      agent: req.user._id,
      lead: matchedLead ? matchedLead._id : null,
      leadName: leadName || (matchedLead ? matchedLead.name : 'Direct Dial'),
      phoneNumber: cleanPhone,
      direction: direction || 'outbound',
      status: status || 'completed',
      duration: Number(duration) || 0,
      provider: getActiveProvider(),
      recordingUrl,
      recordingId: createdRecordingId,
      recordingSize,
      recordingMimeType,
    });

    if (matchedLead && matchedLead.status === 'New' && callLog.status === 'completed') {
      matchedLead.status = 'Contacted';
      await matchedLead.save();
    }

    const populated = await CallLog.findById(callLog._id)
      .populate('agent', 'name email agentCode')
      .populate('lead', 'name company status');

    return res.status(201).json(populated);
  } catch (error) {
    if (createdRecordingId) {
      await CallRecording.deleteOne({ _id: createdRecordingId }).catch(() => {});
    }
    return res.status(500).json({ message: error.message });
  }
};

const getCallLogs = async (req, res) => {
  try {
    const logs = await CallLog.find()
      .populate('agent', 'name email agentCode')
      .populate('lead', 'name company status')
      .sort({ createdAt: -1 });

    return res.json(logs);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const sendBufferWithRange = (req, res, buffer, mimeType, downloadName, isDownload) => {
  const total = buffer.length;
  if (total === 0) {
    return res.status(404).json({ message: 'Stored recording file is empty.' });
  }

  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Accept-Ranges, Content-Length'
  );

  if (isDownload) {
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  }

  const rangeHeader = req.headers.range;
  if (!rangeHeader) {
    res.setHeader('Content-Length', total);
    return res.status(200).end(buffer);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
  if (!match) {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }

  let start;
  let end;

  if (match[1] === '' && match[2] !== '') {
    const suffixLength = Number(match[2]);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).end();
    }
    start = Math.max(total - suffixLength, 0);
    end = total - 1;
  } else {
    start = match[1] === '' ? 0 : Number(match[1]);
    end = match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }

  const chunk = buffer.subarray(start, end + 1);
  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
  res.setHeader('Content-Length', chunk.length);
  return res.end(chunk);
};

const streamCallRecording = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid call log ID' });
    }

    const callLog = await CallLog.findById(id).select(
      'recordingId recordingUrl recordingMimeType phoneNumber'
    );

    if (!callLog) {
      return res.status(404).json({ message: 'Call log not found' });
    }

    const isDownload = req.query.download === '1' || req.query.download === 'true';

    // 1. Primary: Read persistent audio binary from MongoDB
    let recordingDoc = null;
    if (callLog.recordingId) {
      recordingDoc = await CallRecording.findById(callLog.recordingId);
    }
    if (!recordingDoc) {
      recordingDoc = await CallRecording.findOne({ callLog: callLog._id });
    }

    if (recordingDoc && recordingDoc.data && recordingDoc.data.length > 0) {
      const mimeType = normalizeAudioMime(
        recordingDoc.mimeType || callLog.recordingMimeType,
        recordingDoc.originalName
      );
      const ext = getExtensionForMime(mimeType);
      const safePhone = normalizePhone(callLog.phoneNumber) || 'recording';
      const downloadName = `call-${safePhone}-${callLog._id}${ext}`;
      return sendBufferWithRange(
        req,
        res,
        recordingDoc.data,
        mimeType,
        downloadName,
        isDownload
      );
    }

    // 2. Fallback: Legacy disk file in server/uploads/
    if (callLog.recordingUrl && callLog.recordingUrl.startsWith('/uploads/')) {
      const fileName = path.basename(callLog.recordingUrl);
      const filePath = path.join(__dirname, '../uploads', fileName);

      if (fs.existsSync(filePath)) {
        const mimeType = normalizeAudioMime(callLog.recordingMimeType, fileName);
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader(
          'Access-Control-Expose-Headers',
          'Content-Range, Accept-Ranges, Content-Length'
        );
        if (isDownload) {
          res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        }
        return res.sendFile(filePath);
      }
    }

    return res.status(404).json({
      message:
        'Recording file not found on server. Make a fresh test call so the audio is saved in MongoDB.',
    });
  } catch (error) {
    console.error('Stream Recording Error:', error.message);
    return res.status(500).json({ message: 'Failed to load recording audio' });
  }
};

const generateAISummary = async (req, res) => {
  try {
    const callLog = await CallLog.findById(req.params.id)
      .populate('agent', 'name email agentCode')
      .populate('lead', 'name company notes status');

    if (!callLog) {
      return res.status(404).json({ message: 'Call log not found' });
    }

    if (!callLog.recordingUrl && !callLog.recordingId) {
      return res.status(400).json({ message: 'No audio recording available for this call' });
    }

    const callContext = {
      agentName: callLog.agent?.name || 'CRM Agent',
      leadName: callLog.leadName || callLog.lead?.name || 'Customer',
      company: callLog.lead?.company || '',
      leadNotes: callLog.lead?.notes || '',
      phoneNumber: callLog.phoneNumber,
      duration: callLog.duration || 0,
      direction: callLog.direction || 'outbound',
    };

    let recordingDoc = null;
    if (callLog.recordingId) {
      recordingDoc = await CallRecording.findById(callLog.recordingId);
    }
    if (!recordingDoc) {
      recordingDoc = await CallRecording.findOne({ callLog: callLog._id });
    }

    let aiResult;
    if (recordingDoc && recordingDoc.data && recordingDoc.data.length > 0) {
      const mimeType = normalizeAudioMime(
        recordingDoc.mimeType || callLog.recordingMimeType,
        recordingDoc.originalName
      );
      aiResult = await generateCallSummaryFromBuffer(
        recordingDoc.data,
        mimeType,
        callContext
      );
    } else if (callLog.recordingUrl && callLog.recordingUrl.startsWith('/uploads/')) {
      const fileName = path.basename(callLog.recordingUrl);
      const filePath = path.join(__dirname, '../uploads', fileName);
      aiResult = await generateCallSummaryFromAudio(
        filePath,
        callLog.recordingMimeType,
        callContext
      );
    } else {
      return res.status(404).json({
        message: 'Recording file not found on server. Place a new call and try again.',
      });
    }

    callLog.aiSummary = aiResult;
    await callLog.save();

    const populated = await CallLog.findById(callLog._id)
      .populate('agent', 'name email agentCode')
      .populate('lead', 'name company status');

    return res.json(populated);
  } catch (error) {
    console.error('AI Summary Error:', error.message);
    return res.status(500).json({
      message: error.message || 'Failed to generate AI call summary',
    });
  }
};

module.exports = {
  getIceServers,
  saveCallLog,
  getCallLogs,
  streamCallRecording,
  generateAISummary,
};
