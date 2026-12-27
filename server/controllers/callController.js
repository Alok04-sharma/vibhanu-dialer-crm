const https = require('https');
const path = require('path');
const CallLog = require('../models/CallLog');
const Lead = require('../models/Lead');
const { generateCallSummaryFromAudio } = require('../services/aiService');
const { getActiveProvider } = require('../services/telephonyAdapter');

const normalizePhone = (phone = '') => phone.replace(/\D/g, '').slice(-10);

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
  try {
    const { phoneNumber, leadName, duration, status, direction } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ message: 'phoneNumber is required' });
    }

    const cleanPhone = normalizePhone(phoneNumber) || phoneNumber.trim();
    const matchedLead = await Lead.findOne({ phone: cleanPhone });

    let recordingUrl = '';
    let recordingMimeType = 'audio/webm';

    if (req.file) {
      recordingUrl = `/uploads/${req.file.filename}`;
      recordingMimeType = (req.file.mimetype || 'audio/webm').split(';')[0].trim();
    }

    const callLog = await CallLog.create({
      agent: req.user._id,
      lead: matchedLead ? matchedLead._id : null,
      leadName: leadName || (matchedLead ? matchedLead.name : 'Direct Dial'),
      phoneNumber: cleanPhone,
      direction: direction || 'outbound',
      status: status || 'completed',
      duration: Number(duration) || 0,
      provider: getActiveProvider(),
      recordingUrl,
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

const generateAISummary = async (req, res) => {
  try {
    const callLog = await CallLog.findById(req.params.id)
      .populate('agent', 'name email agentCode')
      .populate('lead', 'name company notes status');

    if (!callLog) {
      return res.status(404).json({ message: 'Call log not found' });
    }

    if (!callLog.recordingUrl) {
      return res.status(400).json({ message: 'No audio recording available for this call' });
    }

    const fileName = path.basename(callLog.recordingUrl);
    const filePath = path.join(__dirname, '../uploads', fileName);

    const aiResult = await generateCallSummaryFromAudio(
      filePath,
      callLog.recordingMimeType,
      {
        agentName: callLog.agent?.name || 'CRM Agent',
        leadName: callLog.leadName || callLog.lead?.name || 'Customer',
        company: callLog.lead?.company || '',
        leadNotes: callLog.lead?.notes || '',
        phoneNumber: callLog.phoneNumber,
        duration: callLog.duration || 0,
        direction: callLog.direction || 'outbound',
      }
    );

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

module.exports = { getIceServers, saveCallLog, getCallLogs, generateAISummary };
