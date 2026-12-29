"use strict";

const helmet = require("helmet");

function securityHeaders(env = process.env) {
    const httpsOnly = env.VERCEL === "1" || env.NODE_ENV === "production";
    return helmet({
        contentSecurityPolicy: {
            useDefaults: false,
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'none'"],
                objectSrc: ["'none'"],
                formAction: ["'none'"],
                frameAncestors: ["'none'"],
                frameSrc: ["'none'"],
                scriptSrc: ["'self'", "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"],
                scriptSrcAttr: ["'none'"],
                styleSrc: ["'self'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
                fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
                imgSrc: ["'self'", "data:", "https://images.unsplash.com"],
                connectSrc: ["'self'", "https://fake-news-detection-ai-ten.vercel.app"],
                ...(httpsOnly ? { upgradeInsecureRequests: [] } : {})
            }
        },
        strictTransportSecurity: httpsOnly ? { maxAge: 31536000, includeSubDomains: false } : false,
        xFrameOptions: { action: "deny" },
        referrerPolicy: { policy: "no-referrer" }
    });
}

module.exports = { securityHeaders };
