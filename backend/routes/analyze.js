const { validateInput } = require("../middleware/inputValidation");
const express = require("express");

const router = express.Router();

const { analyzeArticle, requireGeminiKey, AnalysisUnavailable } = require("../services/gemini");
const { analyzeWithNLP } = require("../services/nlp");

/* ============================================
   POST /api/analyze
============================================ */

router.post("/", validateInput("article"), async (req, res) => {

    try {

        // Skip model loading if analysis is not configured.
        requireGeminiKey();
        const text = req.body.article;

        /* ----------------------------------------
           NLP Analysis
           NLP works independently
        ---------------------------------------- */

        const nlpResult = await analyzeWithNLP(text);

        /* ----------------------------------------
           Gemini AI Analysis
           Gemini works independently
        ---------------------------------------- */

        const result = await analyzeArticle(text);

        /* ----------------------------------------
           Send Both Results to Frontend
        ---------------------------------------- */

        return res.json({

            success: true,

            /* ---------- NLP RESULT ---------- */

            nlp: nlpResult,

            /* ---------- GEMINI RESULT ---------- */

            summary: result.summary,

            sentiment: result.sentiment,

            percentage: result.percentage,

            grammar: result.grammar,

            authenticity: result.authenticity,

            fakeProbability: result.fakeProbability,

            risk: result.risk,

            confidence: result.confidence,

            clickbait: result.clickbait,

            bias: result.bias,

            explanation: result.explanation

        });

    }

    catch (error) {

        if (error instanceof AnalysisUnavailable) {
            console.error(error.status === 503 ? "Gemini configuration missing or invalid." : "Gemini request failed.");
            return res.status(error.status).json({
                success: false,
                message: "AI analysis is temporarily unavailable. Please try again later."
            });
        }
        console.error("Analysis failed.");

        return res.status(500).json({

            success: false,

            message: "Internal Server Error"

        });

    }

});

/* ============================================
   Export Router
============================================ */

module.exports = router;
