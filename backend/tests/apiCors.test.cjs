"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { createApiCors } = require("../middleware/apiCors");
const { installRateLimits } = require("../middleware/rateLimits");
const { JSDOM } = require("jsdom");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const pages = "https://unnatraj567.github.io";
const backend = "https://fake-news-detection-ai-ten.vercel.app";

async function fixture(t, env = { VERCEL: "1" }) {
    const app = express();
    app.use("/api", createApiCors(env));
    installRateLimits(app, { env: {}, now: () => 0 });
    app.all("*", (req, res) => res.json({ success: true }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return (origin, method = "POST", route = "analyze") => {
        const headers = origin === undefined ? {} : { Origin: origin };
        if (method === "OPTIONS") {
            headers["Access-Control-Request-Method"] = "POST";
            headers["Access-Control-Request-Headers"] = "content-type";
        }
        return fetch("http://127.0.0.1:" + server.address().port + "/api/" + route, { method, headers });
    };
}

test("GitHub Pages preflight and Vercel POST use exact origins", async t => {
    const send = await fixture(t);
    for (const origin of [pages, backend]) {
        const r = await send(origin, "OPTIONS", "extract");
        assert.equal(r.status, 204);
        assert.equal(r.headers.get("access-control-allow-origin"), origin);
        assert.match(r.headers.get("vary"), /Origin/);
        assert.equal(r.headers.get("access-control-allow-methods"), "GET,POST");
        assert.equal(r.headers.get("access-control-allow-headers"), "Content-Type");
        assert.equal(r.headers.get("access-control-allow-credentials"), null);
        const post = await send(origin);
        assert.equal(post.status, 200);
        assert.equal(post.headers.get("access-control-allow-origin"), origin);
    }
});

test("unapproved, opaque and localhost origins rejected on Vercel", async t => {
    const send = await fixture(t);
    for (const origin of ["null", "http://localhost:3000", pages + ".example.org",
        "https://other.github.io", "https://other.vercel.app", pages + ":444"]) {
        for (const method of ["OPTIONS", "POST"]) {
            const r = await send(origin, method);
            assert.equal(r.status, 403);
            assert.equal(r.headers.get("access-control-allow-origin"), null);
        }
    }
});

test("local origins require the configured Express port and development mode", async t => {
    const send = await fixture(t, { PORT: "4321" });
    assert.equal((await send("http://127.0.0.1:4321")).status, 200);
    assert.equal((await send("http://localhost:4321")).status, 200);
    assert.equal((await send("http://localhost:3000")).status, 403);
    const prod = await fixture(t, { NODE_ENV: "production" });
    assert.equal((await prod("http://localhost:3000")).status, 403);
});

test("health check without Origin returns no allow-origin header", async t => {
    const r = await (await fixture(t))(undefined, "GET", "health");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), null);
});

test("preflights do not use quota and 429 responses expose Retry-After", async t => {
    const send = await fixture(t);
    for (let i = 0; i < 6; i++) await send(pages, "OPTIONS");
    for (let i = 0; i < 5; i++) assert.equal((await send(pages)).status, 200);
    const r = await send(pages);
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("access-control-allow-origin"), pages);
    assert.equal(r.headers.get("access-control-expose-headers"), "Retry-After");
});

test("frontend uses local Express during development and Vercel on Pages", () => {
    const read = file => readFileSync(path.join(__dirname, "../../frontend", file), "utf8");
    const local = "http://localhost:3000";
    for (const [url, expected] of [[local, local], [pages + "/fake-news-detection-ai/", backend]]) {
        const dom = new JSDOM(read("index.html"), { url, runScripts: "outside-only" });
        try {
            assert.equal(dom.window.eval(read("script.js") + "\nAPI_URL;"), expected);
        } finally { dom.window.close(); }
    }
});
