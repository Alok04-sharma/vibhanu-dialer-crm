const fs = require('fs');
const { GoogleGenAI } = require('@google/genai');

const ALLOWED_SENTIMENTS = ['Positive', 'Neutral', 'Negative'];
const ALLOWED_AUDIO_QUALITY = [
  'Clear',
  'Partial / Noisy',
  'Mostly Silent / Too Short',
];

const extractErrorMessage = (error) => {
  const raw = error?.message || 'Failed to generate AI summary';
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Not JSON
  }
  return raw;
};

const parseModelJson = (rawText = '') => {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI returned an invalid summary format. Please try again.');
  }
};

const normalizeTranscript = (value) => {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const speaker = item.speaker || 'Speaker';
          const text = item.text || item.message || '';
          return text ? `${speaker}: ${String(text).trim()}` : '';
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
};

const normalizeMime = (mimeType = 'audio/webm') => {
  const base = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/mp4' || base === 'audio/x-m4a' || base === 'audio/m4a') {
    return 'audio/mp4';
  }
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base || 'audio/webm';
};

const generateCallSummaryFromBuffer = async (
  audioBuffer,
  mimeType = 'audio/webm',
  callContext = {}
) => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing in server/.env');
  }

  if (!audioBuffer || audioBuffer.length === 0) {
    throw new Error('Recording file is empty');
  }

  if (audioBuffer.length < 1000) {
    return {
      summary:
        'This recording file is too short or nearly empty to extract a meaningful conversation.',
      sentiment: 'Neutral',
      sentimentReason: 'No clear conversation captured in the recording.',
      customerIntent: 'Short / Test Call',
      audioQuality: 'Mostly Silent / Too Short',
      keyPoints: ['Recording contained less than a second of usable audio.'],
      transcript: '',
      actionItem:
        'Verify microphone levels and place a longer follow-up call if needed.',
      generatedAt: new Date(),
    };
  }

  const cleanMime = normalizeMime(mimeType);
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const modelName = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  const contextLines = [
    `Agent Name: ${callContext.agentName || 'CRM Agent'}`,
    `Customer Name: ${callContext.leadName || 'Customer'}`,
    callContext.company ? `Company: ${callContext.company}` : '',
    `Direction: ${callContext.direction || 'outbound'}`,
    `Call Duration: ${Number(callContext.duration) || 0} seconds`,
    callContext.leadNotes
      ? `CRM Lead Background (context only — do NOT say this was discussed unless actually heard in the audio): ${callContext.leadNotes}`
      : '',
  ].filter(Boolean);

  const prompt = `You are a senior CRM call quality analyst and sales manager. Carefully listen to the attached two-way recorded phone call audio from start to finish. The conversation may be in English, Hindi, or Hinglish.

Call Metadata:
${contextLines.join('\n')}

Strict Rules:
1. Base EVERYTHING strictly on what is ACTUALLY spoken in the audio. Never invent topics, prices, dates, or promises, and never copy CRM lead notes unless they are actually spoken on the call.
2. Listen closely for BOTH speakers (Agent and Customer). Clearly explain who said what, what questions/objections the customer raised, what solutions/answers the agent gave, and how the call ended.
3. Write "summary", "sentimentReason", "customerIntent", "keyPoints", and "actionItem" in clear, simple English (keeping exact Hindi names, prices, dates, places, or terms accurate).
4. For "transcript", transcribe the actual spoken conversation turn by turn with line breaks using "Agent: ..." and "Customer: ..." labels. If someone speaks Hindi or Hinglish, write their words in clean Roman script (Hinglish) without dropping meaning. If only one speaker is audible or speech is unclear, mark unclear parts as "[inaudible]".
5. If the audio is a quick test call (like "hello, awaz aa rahi hai?"), mostly silent, or very noisy, describe honestly what happened and set "audioQuality" accordingly instead of making up a fake sales pitch.

Return ONLY a valid JSON object with these exact keys:
{
  "summary": "4 to 6 clear sentences explaining the full call: purpose, what the agent said, what the customer asked or responded, any specific numbers/dates/requirements mentioned, and the final outcome.",
  "sentiment": "Positive" | "Neutral" | "Negative",
  "sentimentReason": "One crisp sentence explaining why this sentiment was chosen based on the customer's tone and words.",
  "customerIntent": "Short 2 to 4 word label (e.g. High Interest, Price Inquiry, Needs Follow-Up, Demo Requested, Not Interested, Short / Test Call, Unclear Audio)",
  "audioQuality": "Clear" | "Partial / Noisy" | "Mostly Silent / Too Short",
  "keyPoints": [
    "3 to 6 concise bullet points capturing concrete facts, questions, requirements, objections, or commitments from the call."
  ],
  "transcript": "Agent: ...\nCustomer: ...",
  "actionItem": "One specific, actionable next step for the CRM agent (include any mentioned date, time, or document to send)."
}`;

  let response;
  try {
    response = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: cleanMime,
                data: audioBuffer.toString('base64'),
              },
            },
            { text: prompt },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 4096,
      },
    });
  } catch (error) {
    throw new Error(extractErrorMessage(error));
  }

  const parsed = parseModelJson(response.text || '');

  const keyPoints = Array.isArray(parsed.keyPoints)
    ? parsed.keyPoints
        .map((point) => String(point || '').trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : 'Call recorded and processed.',
    sentiment: ALLOWED_SENTIMENTS.includes(parsed.sentiment)
      ? parsed.sentiment
      : 'Neutral',
    sentimentReason:
      typeof parsed.sentimentReason === 'string'
        ? parsed.sentimentReason.trim()
        : '',
    customerIntent:
      typeof parsed.customerIntent === 'string'
        ? parsed.customerIntent.trim()
        : '',
    audioQuality: ALLOWED_AUDIO_QUALITY.includes(parsed.audioQuality)
      ? parsed.audioQuality
      : 'Clear',
    keyPoints,
    transcript: normalizeTranscript(parsed.transcript),
    actionItem:
      typeof parsed.actionItem === 'string' && parsed.actionItem.trim()
        ? parsed.actionItem.trim()
        : 'Schedule a follow-up with the customer.',
    generatedAt: new Date(),
  };
};

const generateCallSummaryFromAudio = async (
  filePath,
  mimeType = 'audio/webm',
  callContext = {}
) => {
  if (!fs.existsSync(filePath)) {
    throw new Error('Recording file not found on server');
  }

  const audioBuffer = fs.readFileSync(filePath);
  return generateCallSummaryFromBuffer(audioBuffer, mimeType, callContext);
};

module.exports = {
  generateCallSummaryFromAudio,
  generateCallSummaryFromBuffer,
};
