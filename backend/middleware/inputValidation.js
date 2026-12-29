"use strict";

const express = require("express");
const { parsePublicURL, ArticleFetchError } = require("../utils/safeArticleFetch");

function reject(res, status, message) {
    return res.status(status).json({ success: false, message });
}

function installInputValidation(app) {
    // Rate limiting runs first. Only parse requests to the article APIs.
    const options = { limit: "128kb", inflate: false };
    app.post(["/api/analyze", "/api/extract"],
        (req, res, next) => {
            if (!req.is("application/json", "application/x-www-form-urlencoded")) {
                return reject(res, 415, "Send JSON or URL-encoded form data.");
            }
            next();
        },
        express.json(options),
        express.urlencoded({ ...options, extended: false, parameterLimit: 4 }),
        (error, req, res, next) => {
            if (error.status === 413) return reject(res, 413, "Request exceeds the size or field limit.");
            if (error.status === 415) return reject(res, 415, "Unsupported request encoding.");
            if (error.status === 400) return reject(res, 400, "Invalid request body.");
            next(error);
        }
    );
}

function validateInput(field) {
    return (req, res, next) => {
        const body = req.body;
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            !Object.hasOwn(body, field) || typeof body[field] !== "string") {
            return reject(res, 400, "Expected a text field named " + field + ".");
        }
        const allowed = field === "article" ? ["article", "url"] : ["url"];
        if (Object.keys(body).some(key => !allowed.includes(key))) {
            return reject(res, 400, "Unexpected request field.");
        }

        // Older frontends send an optional URL with the article. Never fetch it here.
        if (field === "url" || (Object.hasOwn(body, "url") && body.url !== "")) {
            try {
                if (typeof body.url !== "string" || /[\u0000-\u001f\u007f]/u.test(body.url)) {
                    return reject(res, 400, "Invalid URL.");
                }
                parsePublicURL(body.url);
            } catch (error) {
                if (error instanceof ArticleFetchError) return reject(res, error.status, error.message);
                return next(error);
            }
        }
        if (field === "article") {
            const text = body.article.trim();
            if (text.length > 20000) return reject(res, 413, "Maximum article length is 20,000 characters.");
            if (!/[^\s\p{Cf}]/u.test(text) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cs}]/u.test(text)) {
                return reject(res, 400, "Please provide readable article text.");
            }
            req.body = { article: text };
        } else {
            req.body = { url: body.url.trim() };
        }
        next();
    };
}

module.exports = { installInputValidation, validateInput };
