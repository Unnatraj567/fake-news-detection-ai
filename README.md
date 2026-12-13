# Fake News Detection AI

A web app that analyzes a news article and estimates how trustworthy it looks. Paste the article text or a URL, and the app returns a summary, an authenticity and fake-probability score, a risk level, bias and clickbait indicators, a grammar-corrected version of the text, and a sentiment reading from a local NLP model.

> **Important:** the scores are AI-generated estimates based on the article's wording. The app does not fact-check claims against external sources. Use the results as a hint, not as proof. See [Limitations](#limitations).

## Features

- Analyze pasted article text, or extract the article from a URL first
- AI analysis with Google Gemini (`gemini-2.5-flash`): summary, sentiment, authenticity, fake probability, risk, confidence, clickbait score, bias level and an explanation
- Local sentiment analysis with Hugging Face Transformers (DistilBERT, runs inside Node.js)
- Clean-text article extraction with Mozilla Readability
- Responsive single-page frontend (HTML, CSS and vanilla JavaScript)

## How it works

```
Browser (frontend/)
   │  1. POST /api/extract   { url }      → article title and text
   │  2. POST /api/analyze   { article }  → analysis results
   ▼
Express server (backend/)
   ├─ utils/articleExtractor.js   axios + jsdom + @mozilla/readability
   ├─ services/nlp.js             DistilBERT SST-2 sentiment (Hugging Face)
   └─ services/gemini.js          Gemini prompt that returns a JSON analysis
```

1. **Extraction (optional).** For a URL, the server downloads the page and uses Readability to pull out the main article text.
2. **NLP sentiment.** The first 5,000 characters go through `Xenova/distilbert-base-uncased-finetuned-sst-2-english`, which returns `POSITIVE` or `NEGATIVE` with a confidence. This is a general sentiment model, not a fake-news classifier.
3. **Gemini analysis.** The first 12,000 characters are sent to Gemini with a prompt that asks for strict JSON: summary, sentiment, authenticity, fake probability, risk, confidence, clickbait, bias, corrected grammar and an explanation.
4. **Response.** The server merges both results and returns them to the frontend, which renders the dashboard.

## Project structure

```
fake-news-detection-ai/
├── backend/
│   ├── server.js                 Express app, static hosting, health route
│   ├── routes/
│   │   ├── analyze.js            POST /api/analyze
│   │   └── extract.js            POST /api/extract
│   ├── services/
│   │   ├── gemini.js             Gemini API integration
│   │   └── nlp.js                Hugging Face sentiment model
│   ├── utils/articleExtractor.js URL → article text
│   ├── test-nlp.js               Manual NLP smoke test
│   └── package.json
├── frontend/
│   ├── index.html
│   ├── script.js
│   └── style.css
└── .github/workflows/static.yml  Deploys frontend/ to GitHub Pages
```

## Getting started

### Prerequisites

- Node.js 18 or newer
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Install and run

```bash
git clone https://github.com/Unnatraj567/fake-news-detection-ai.git
cd fake-news-detection-ai/backend
npm install
```

Create `backend/.env`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
PORT=3000
```

Start the server:

```bash
npm start        # production
npm run dev      # auto-reload with nodemon
```

Open <http://localhost:3000>. The first analysis is slow because the NLP model is downloaded and cached.

### Point the frontend at your local backend

`frontend/script.js` has a hardcoded backend address near the top:

```js
const API_URL = "https://fake-news-detection-ai-ten.vercel.app";
```

To develop locally, change it to `http://localhost:3000`. Change it back, or point it at your own deployment, before publishing.

### Test the NLP model

```bash
cd backend
node test-nlp.js
```

## API reference

### `GET /api/health`

Returns `{ "success": true, "message": "..." }` when the server is up.

### `POST /api/extract`

Request:

```json
{ "url": "https://example.com/news/article" }
```

Response:

```json
{ "success": true, "title": "Article title", "content": "Plain article text..." }
```

On failure: `{ "success": false, "message": "Unable to extract article." }`

### `POST /api/analyze`

Request:

```json
{ "article": "Full article text..." }
```

Response (fields come from the Gemini prompt unless noted):

```json
{
  "success": true,
  "nlp": { "success": true, "sentiment": "NEGATIVE", "confidence": 97, "model": "Xenova/distilbert-base-uncased-finetuned-sst-2-english" },
  "summary": "...",
  "sentiment": "Positive | Neutral | Negative",
  "percentage": 0,
  "grammar": "Corrected version of the article",
  "authenticity": 0,
  "fakeProbability": 0,
  "risk": "Low | Medium | High",
  "confidence": 0,
  "clickbait": 0,
  "bias": "Low | Medium | High",
  "explanation": "..."
}
```

`nlp` is produced locally by the DistilBERT model.

## Deployment

- **Frontend:** the GitHub Actions workflow publishes `frontend/` to GitHub Pages on every push to `main`.
- **Backend:** needs a Node host (the live demo uses Vercel). Set `GEMINI_API_KEY` in the host's environment variables, and make sure the host can run the Hugging Face model, which needs enough memory and disk for the model files.

## Tech stack

Node.js, Express, Google Gemini (`@google/genai`), Hugging Face Transformers.js, Mozilla Readability, jsdom, axios, HTML/CSS/JavaScript.

## Limitations

- Scores come from a language model reading the text. They are not verified against news sources, fact-checkers or the publisher's reputation.
- The local NLP result is sentiment only. Negative sentiment does not mean fake, and positive does not mean real.
- Long articles are truncated: about 12,000 characters go to Gemini, and the sentiment model effectively sees only the start of the text.
- Satire, opinion pieces and breaking news can be misjudged.
- Some sites block automated extraction, so paste the text manually in that case.

## License

MIT
