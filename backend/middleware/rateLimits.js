"use strict";

const { createHash } = require("node:crypto");
const { isIP } = require("node:net");

const limits = { analyze: 5, extract: 10 };
const minute = 60_000;

// Only trust the platform header on Vercel. Else use the actual peer.
function clientKey(req, vercel) {
    const ip = vercel ? req.get("x-vercel-forwarded-for") : req.socket.remoteAddress;
    if (!isIP(ip)) return "unknown";
    let network = ip;
    if (isIP(ip) === 6) {
        const canonical = new URL("http://[" + ip + "]/").hostname.slice(1, -1);
        if (canonical.startsWith("::ffff:")) {
            const [a, b] = canonical.slice(7).split(":").map(x => parseInt(x, 16));
            network = [a >> 8, a & 255, b >> 8, b & 255].join(".");
        } else {
            // Group IPv6 privacy addresses by /64.
            const [left, right] = canonical.split("::");
            const first = left ? left.split(":") : [];
            const last = right ? right.split(":") : [];
            const groups = [...first, ...Array(8 - first.length - last.length).fill("0"), ...last];
            network = groups.slice(0, 4).join(":");
        }
    }
    return createHash("sha256").update(network).digest("hex");
}

function memoryCounter() {
    const counts = new Map();
    let current;
    return (key, bucket) => {
        if (bucket !== current) {
            counts.clear();
            current = bucket;
        }
        if (!counts.has(key) && counts.size >= 10000) throw new Error("Counter capacity");
        const count = (counts.get(key) || 0) + 1;
        counts.set(key, count);
        return count;
    };
}

function createCounter(env, request) {
    const url = env.UPSTASH_REDIS_REST_URL;
    const token = env.UPSTASH_REDIS_REST_TOKEN;
    if (!url && !token) {
        if (env.VERCEL === "1") console.warn("Rate limits apply per instance only.");
        return memoryCounter();
    }
    if (!token || !url || !/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/i.test(url)) {
        throw new Error("Check both Upstash REST settings.");
    }
    return async (key, bucket) => {
        const id = ["news", env.VERCEL_ENV || "local", bucket, key].join(":");
        const result = await request(new URL("/multi-exec", url), {
            method: "POST", redirect: "error", signal: AbortSignal.timeout(2000),
            headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify([["INCR", id], ["EXPIRE", id, 120]])
        });
        if (!result.ok) throw new Error("Counter unavailable");
        const rows = await result.json();
        const count = rows[0]?.result;
        if (!Number.isSafeInteger(count) || count < 1 || rows[1]?.result !== 1) {
            throw new Error("Invalid counter response");
        }
        return count;
    };
}

function installRateLimits(app, { env = process.env, now = Date.now, request = globalThis.fetch } = {}) {
    const increment = createCounter(env, request);
    for (const [name, limit] of Object.entries(limits)) {
        app.post("/api/" + name, async (req, res, next) => {
            const time = now();
            const bucket = Math.floor(time / minute);
            let count;
            try {
                const key = name + ":" + clientKey(req, env.VERCEL === "1");
                count = await increment(key, bucket);
            } catch {
                res.set("Retry-After", "5");
                return res.status(503).json({ success: false, message: "Service busy. Retry in 5 seconds." });
            }
            if (count > limit) {
                const seconds = Math.ceil((minute - time % minute) / 1000);
                res.set("Retry-After", String(seconds));
                return res.status(429).json({
                    success: false, message: "Too many requests. Retry in " + seconds + " seconds."
                });
            }
            next();
        });
    }
}

module.exports = { installRateLimits };
