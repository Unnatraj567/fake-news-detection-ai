/* ==========================================================
   Fake News Detection AI
   Frontend JavaScript
========================================================== */

"use strict";

/* ==========================================================
   DOM Elements
========================================================== */

document.getElementById("startAnalysisBtn").addEventListener("click", () => {
    document.getElementById("analysis").scrollIntoView({ behavior: "smooth" });
});

function setButtonLabel(button, iconClass, label) {
    const icon = document.createElement("i");
    icon.className = iconClass;
    icon.setAttribute("aria-hidden", "true");
    button.replaceChildren(icon, " " + label);
}

const newsUrl = document.getElementById("newsUrl");
const articleText = document.getElementById("articleText");

const analyzeBtn = document.getElementById("analyzeBtn");
const extractBtn = document.getElementById("extractBtn");
const clearBtn = document.getElementById("clearBtn");

const loading = document.getElementById("loading");
const resultSection = document.getElementById("resultSection");

const summaryResult = document.getElementById("summaryResult");
const grammarResult = document.getElementById("grammarResult");

const nlpSentiment = document.getElementById("nlpSentiment");
const nlpConfidence = document.getElementById("nlpConfidence");
const nlpModel = document.getElementById("nlpModel");

const sentimentBar = document.getElementById("sentimentBar");
const sentimentLabel = document.getElementById("sentimentLabel");
const sentimentPercentage = document.getElementById("sentimentPercentage");

const characterCount = document.getElementById("characterCount");

const authenticityScore = document.getElementById("authenticityScore");

const fakeProbability = document.getElementById("fakeProbability");

const confidenceScore = document.getElementById("confidenceScore");

const riskLevel = document.getElementById("riskLevel");

const biasLevel = document.getElementById("biasLevel");

const clickbaitBar = document.getElementById("clickbaitBar");

const aiExplanation = document.getElementById("aiExplanation");

/* ==========================================================
   Backend API URL
========================================================== */

// Local development uses the frontend served by Express.
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
const API_URL = isLocal
    ? window.location.origin
    : "https://fake-news-detection-ai-ten.vercel.app";
/* ==========================================================
   Character Counter
========================================================== */

articleText.addEventListener("input", () => {

    characterCount.innerText =
        `${articleText.value.length} Characters`;

});

/* ==========================================================
   URL Validation
========================================================== */

function isValidURL(url) {

    try {

        const parsed = new URL(url);

        return (parsed.protocol === "https:" || parsed.protocol === "http:") &&
            Boolean(parsed.hostname) && !parsed.username && !parsed.password;

    }

    catch {

        return false;

    }

}

/* ==========================================================
   Loading Functions
========================================================== */

function showLoading() {

    loading.classList.remove("d-none");

    resultSection.classList.add("d-none");

}

function hideLoading() {

    loading.classList.add("d-none");

    resultSection.classList.remove("d-none");

}

/* ==========================================================
   Reset Result UI
========================================================== */

function resetResults() {

    summaryResult.textContent = "";

    grammarResult.textContent = "";



    sentimentBar.style.width = "0%";

    sentimentBar.textContent = "0%";

    sentimentBar.className = "progress-bar bg-warning";

    sentimentLabel.textContent = "Waiting for analysis...";
    sentimentPercentage.textContent = "0%";

}

function normalizeSentiment(value) {

    const sentiment = String(value || "Neutral").trim();

    if (sentiment.toLowerCase() === "positive") return "Positive";

    if (sentiment.toLowerCase() === "negative") return "Negative";

    return "Neutral";

}

function normalizePercentage(value, fallback = 0) {

    const parsed = Number(value);

    if (!Number.isFinite(parsed)) {

        return fallback;

    }

    return Math.min(100, Math.max(0, parsed));

}

/* ==========================================================
   Clear Button
========================================================== */

clearBtn.addEventListener("click", () => {

    newsUrl.value = "";

    articleText.value = "";

    characterCount.textContent = "0 Characters";

    resetResults();

    resultSection.classList.add("d-none");

});

/* ==========================================================
   Update Result UI
========================================================== */

function updateUI(data = {}) {

    const sentimentText = normalizeSentiment(data.sentiment);
    const sentimentPercent = normalizePercentage(data.percentage, 50);

    summaryResult.textContent = data.summary || "No summary available.";

    grammarResult.textContent = data.grammar || "No grammar correction available.";

    /* NLP RESULT */

    if (data.nlp) {

    nlpSentiment.textContent =
        data.nlp.sentiment || "Unknown";

    nlpConfidence.textContent =
        (data.nlp.confidence ?? 0) + "%";

    nlpModel.textContent = "DistilBERT";

}

    authenticityScore.textContent =
        (data.authenticity ?? 0) + "%";

    fakeProbability.textContent =
        (data.fakeProbability ?? 0) + "%";

    confidenceScore.textContent =
        (data.confidence ?? 0) + "%";

    riskLevel.textContent =
        data.risk || "Unknown";

    biasLevel.textContent =
        data.bias || "Unknown";

    clickbaitBar.style.width =
        (data.clickbait ?? 0) + "%";

    clickbaitBar.textContent =
        (data.clickbait ?? 0) + "%";

    aiExplanation.textContent =
        data.explanation || "No AI explanation available.";

    sentimentLabel.textContent = sentimentText;
    sentimentPercentage.textContent = sentimentPercent + "%";

    sentimentBar.style.width =
        sentimentPercent + "%";

    sentimentBar.textContent =
        sentimentPercent + "%";

    if (sentimentText === "Positive") {

        sentimentBar.className =
            "progress-bar bg-success";

    }

    else if (sentimentText === "Negative") {

        sentimentBar.className =
            "progress-bar bg-danger";

    }

    else {

        sentimentBar.className =
            "progress-bar bg-warning";

    }

}
/* ==========================================================
   Extract Article From URL
========================================================== */

extractBtn.addEventListener("click", async () => {

    const url = newsUrl.value.trim();

    if (url === "") {

        alert("Please enter a news URL.");

        return;

    }

    if (url.length > 2048) {
        alert("Please use a URL of 2,048 characters or fewer.");
        return;
    }

    if (!isValidURL(url)) {

        alert("Please enter a valid URL.");

        return;

    }

    extractBtn.disabled = true;

    setButtonLabel(extractBtn, "fa-solid fa-spinner fa-spin", "Extracting...");

    try {

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000);
        const response = await fetch(

            `${API_URL}/api/extract`,

            {

                method: "POST",
                signal: controller.signal,

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify({

                    url: url

                })

            }

        );

        const data = await response.json();
        clearTimeout(timeoutId);

        if (!response.ok || !data.success) {

            throw new Error(data.message);

        }

        articleText.value = data.content;

        characterCount.textContent =
            `${articleText.value.length} Characters`;

        alert("Article extracted successfully.");

    }

    catch (error) {

        console.error(error);

        alert(error.name === "AbortError" ? "Extraction timed out. Please try again." : (error.message || "Unable to extract article."));

    }

    finally {

        extractBtn.disabled = false;

        setButtonLabel(extractBtn, "fa-solid fa-link", "Extract Article");

    }

});
/* ==========================================================
   Analyze News Article
========================================================== */

analyzeBtn.addEventListener("click", async () => {

    const article = articleText.value.trim();

    if (article.length > 20000) {

        alert("Please shorten the article to 20,000 characters or fewer.");

        return;

    }

    if (!/[^\s\p{Cf}]/u.test(article)) {

        alert("Please paste or extract a news article.");

        return;

    }

    showLoading();

    analyzeBtn.disabled = true;

    setButtonLabel(analyzeBtn, "fa-solid fa-spinner fa-spin", "Analyzing...");

    let timeoutId;

    try {

        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), 60000);

        const response = await fetch(`${API_URL}/api/analyze`, {
            method: "POST",
            signal: controller.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ article })
        });

        const data = await response.json();
        clearTimeout(timeoutId);

        if (!response.ok || !data.success) {

            throw new Error(data.message);

        }

        hideLoading();

       updateUI({
    summary: data.summary,
    sentiment: data.sentiment,
    percentage: data.percentage,
    grammar: data.grammar,
    authenticity: data.authenticity,
    fakeProbability: data.fakeProbability,
    confidence: data.confidence,
    risk: data.risk,
    bias: data.bias,
    clickbait: data.clickbait,
    explanation: data.explanation,

    nlp: data.nlp

});
    }

    catch (error) {

        loading.classList.add("d-none");
        resultSection.classList.add("d-none");

        alert(error.name === "AbortError" ? "Analysis timed out. Please try again." : (error.message || "Analysis failed."));

    }

    finally {

        analyzeBtn.disabled = false;

        setButtonLabel(analyzeBtn, "fa-solid fa-robot", "Analyze Article");

    }

});
/* ==========================================================
   Utility Functions
========================================================== */

function showSuccess(message) {

    alert(message);

}

function showError(message) {

    alert(message);

}

/* ==========================================================
   Auto Resize Textarea
========================================================== */

articleText.addEventListener("input", () => {

    articleText.style.height = "auto";

    articleText.style.height =
        articleText.scrollHeight + "px";

});

/* ==========================================================
   Page Loaded
========================================================== */

window.addEventListener("load", () => {

    console.log("===================================");

    console.log("Fake News Detection AI");

    console.log("Frontend Loaded Successfully");

    console.log("Backend API :", API_URL);

    console.log("===================================");

});
