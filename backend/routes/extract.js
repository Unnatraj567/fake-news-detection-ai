const { validateInput } = require("../middleware/inputValidation");
const express = require("express");
const { extractArticle } = require("../utils/articleExtractor");
const { ArticleFetchError } = require("../utils/safeArticleFetch");
const router = express.Router();

router.post("/", validateInput("url"), async (req, res) => {
    try {
        const url = req.body?.url;
        return res.json(await extractArticle(url));
    } catch (error) {
        if (error instanceof ArticleFetchError) {
            return res.status(error.status).json({ success: false, message: error.message });
        }
        console.error("Extraction failed:", error.name);
        return res.status(500).json({ success: false, message: "Unable to extract article." });
    }
});

module.exports = router;
