"use strict";

const cors = require("cors");

function createApiCors(env = process.env) {
    const allowed = new Set([
        "https://unnatraj567.github.io",
        "https://fake-news-detection-ai-ten.vercel.app"
    ]);

    if (env.VERCEL !== "1" && env.NODE_ENV !== "production") {
        const port = env.PORT || 3000;
        for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
            allowed.add(new URL("http://" + host + ":" + port).origin);
        }
    }

    // Only reflect an origin after an exact match. Do not enable credentials.
    const respond = cors({
        origin: true,
        methods: ["GET", "POST"],
        allowedHeaders: ["Content-Type"],
        exposedHeaders: ["Retry-After"],
        maxAge: 600,
        optionsSuccessStatus: 204
    });

    return (req, res, next) => {
        res.vary("Origin");
        const origin = req.get("Origin");
        // Health checks and non-browser clients may omit Origin.
        if (origin === undefined) return next();
        if (!allowed.has(origin)) {
            return res.status(403).json({
                success: false,
                message: "Requests from this website are not allowed."
            });
        }
        return respond(req, res, next);
    };
}

module.exports = { createApiCors };
