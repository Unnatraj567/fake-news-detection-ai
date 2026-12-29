const { GoogleGenAI } = require("@google/genai");

class AnalysisUnavailable extends Error {
    constructor(status) {
        super("AI analysis is temporarily unavailable.");
        this.status = status;
    }
}

function requireGeminiKey() {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || /\s/.test(key)) {
        throw new AnalysisUnavailable(503);
    }
    return key;
}

async function analyzeArticle(article) {
    const apiKey = requireGeminiKey();
    try {
        const ai = new GoogleGenAI({ apiKey });
        const cleanArticle = article.substring(0, 12000);

        const prompt = `
You are an AI News Analyzer.

Analyze the following news article.

Return ONLY valid JSON.

{
  "summary": "Maximum 150 words",

  "sentiment": "Positive | Neutral | Negative",

  "percentage": 0,

  "grammar": "Corrected version of the article",

  "authenticity": 0,

  "fakeProbability": 0,

  "risk": "Low | Medium | High",

  "confidence": 0,

  "clickbait": 0,

  "bias": "Low | Medium | High",

  "explanation": "Why you think this article appears trustworthy or suspicious."
}

News Article:

${cleanArticle}
`;

        const response = await ai.models.generateContent({

            model: "gemini-2.5-flash",

            contents: prompt

        });

        let text = response.text;

        text = text.replace(/```json/g, "");
        text = text.replace(/```/g, "");
        text = text.trim();

        const result = JSON.parse(text);
        if (!result || typeof result.summary !== "string" || !result.summary.trim()) {
            throw new AnalysisUnavailable(502);
        }
        return result;
    } catch {
        // Never forward SDK exceptions, request headers or provider response bodies.
        throw new AnalysisUnavailable(502);
    }
}

module.exports = { analyzeArticle, requireGeminiKey, AnalysisUnavailable };
