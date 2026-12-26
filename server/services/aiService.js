const fs = require('fs');
const { GoogleGenAI } = require('@google/genai');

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

const generateCallSummaryFromAudio = async (filePath, mimeType = 'audio/webm') => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing in server/.env');
  }

  if (!fs.existsSync(filePath)) {
    throw new Error('Recording file not found on server');
  }

  const audioBuffer = fs.readFileSync(filePath);
  if (!audioBuffer || audioBuffer.length === 0) {
    throw new Error('Recording file is empty');
  }

  let cleanMime = (mimeType || 'audio/webm').split(';')[0].trim();
  if (cleanMime === 'video/webm') {
    cleanMime = 'audio/webm';
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const modelName = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  const prompt = `You are a CRM call quality and sales assistant. Listen to this recorded phone call (it may be in English, Hindi, or Hinglish) and return ONLY a valid JSON object with these exact keys:
{
  "summary": "2 to 3 crisp sentences summarizing what was discussed on the call.",
  "sentiment": "Positive" | "Neutral" | "Negative",
  "actionItem": "One concrete next follow-up step for the sales/CRM agent."
}
If the audio is very short or mostly silent, still return valid JSON stating that briefly with Neutral sentiment.`;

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
      },
    });
  } catch (error) {
    throw new Error(extractErrorMessage(error));
  }

  const rawText = (response.text || '').trim();
  const cleanedJson = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const parsed = JSON.parse(cleanedJson);
  const allowedSentiments = ['Positive', 'Neutral', 'Negative'];

  return {
    summary: parsed.summary || 'Call recorded and processed.',
    sentiment: allowedSentiments.includes(parsed.sentiment)
      ? parsed.sentiment
      : 'Neutral',
    actionItem: parsed.actionItem || 'Schedule follow-up with the customer.',
    generatedAt: new Date(),
  };
};

module.exports = { generateCallSummaryFromAudio };
