/* ==========================================================
   Fake News Detection AI
   Backend Server
========================================================== */

const express = require("express");
const { securityHeaders } = require("./middleware/securityHeaders");
const { createApiCors } = require("./middleware/apiCors");
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const analyzeRoute = require("./routes/analyze");
const extractRoute = require("./routes/extract");

const { installRateLimits } = require("./middleware/rateLimits");
const { installInputValidation } = require("./middleware/inputValidation");
const app = express();

/* ==========================================================
   PORT
========================================================== */

const PORT = process.env.PORT || 3000;

/* ==========================================================
   Middlewares
========================================================== */

app.use(securityHeaders());
app.use("/api", createApiCors());

app.use((req, res, next) => {

    res.setHeader(
        "Cache-Control",
        "no-store, no-cache, must-revalidate, proxy-revalidate"
    );

    res.setHeader(
        "Pragma",
        "no-cache"
    );

    res.setHeader(
        "Expires",
        "0"
    );

    next();

});

installRateLimits(app);
installInputValidation(app);

/* ==========================================================
   Serve Frontend
========================================================== */

app.use(
    express.static(
        path.join(__dirname, "../frontend")
    )
);

/* ==========================================================
   Home Route
========================================================== */

app.get("/", (req, res) => {

    res.sendFile(
        path.join(
            __dirname,
            "../frontend/index.html"
        )
    );

});

/* ==========================================================
   Health Route
========================================================== */

app.get("/api/health", (req, res) => {

    res.json({

        success: true,

        message:
            "Fake News Detection AI Backend is Running Successfully."

    });

});

/* ==========================================================
   API Routes
========================================================== */

app.use(
    "/api/analyze",
    analyzeRoute
);

app.use(
    "/api/extract",
    extractRoute
);

/* ==========================================================
   Start Server
========================================================== */
app.listen(PORT, "0.0.0.0", () => {
    console.log("===================================");
    console.log("🚀 Fake News Detection AI Started");
    console.log(`🌐 Server running at http://localhost:${PORT}`);
    console.log(`❤️ Health: http://localhost:${PORT}`);
    console.log("===================================");
}).on("error", (error) => {
    if (error.code === "EADDRINUSE") {
        console.error(`❌ Port ${PORT} is already in use.`);
    } else {
        console.error("❌ Server startup failed.");
    }
});
// app.listen(
//     PORT,
//     "0.0.0.0",
//     () => {

//         console.log(
//             "==================================="
//         );

//         console.log(
//             "🚀 Fake News Detection AI Started"
//         );

//         console.log(
//             `🌐 Server running on port ${PORT}`
//         );

//         console.log(
//             "==================================="
//         );

//     }
// );
