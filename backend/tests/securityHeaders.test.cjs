"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { securityHeaders } = require("../middleware/securityHeaders");
const { createApiCors } = require("../middleware/apiCors");

async function fixture(t, env = {}) {
    const app = express();
    app.use(securityHeaders(env));
    app.use("/api", createApiCors(env));
    app.get("/api/health", (_, res) => res.json({success:true}));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return (path, init) => fetch("http://127.0.0.1:" + server.address().port + path, init);
}

test("development keeps HTTP working and allows the app's assets", async t => {
    const get = await fixture(t);
    const r = await get("/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("referrer-policy"), "no-referrer");
    assert.equal(r.headers.get("x-powered-by"), null);
    assert.equal(r.headers.get("strict-transport-security"), null);
    const csp = r.headers.get("content-security-policy");
    assert.doesNotMatch(csp, /upgrade-insecure-requests|unsafe-inline|unsafe-eval/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.ok(csp.includes("https://fake-news-detection-ai-ten.vercel.app"));
    assert.ok(csp.includes("bootstrap.bundle.min.js"));
});

test("production and Vercel enable HTTPS protections", async t => {
    for (const env of [{NODE_ENV:"production"}, {VERCEL:"1"}]) {
        const get = await fixture(t, env);
        const r = await get("/api/health");
        assert.equal(r.headers.get("strict-transport-security"), "max-age=31536000");
        assert.match(r.headers.get("content-security-policy"), /upgrade-insecure-requests/);
    }
});

test("GitHub Pages preflight and rejected origins both receive headers", async t => {
    const get = await fixture(t, {VERCEL:"1"});
    const origin = "https://unnatraj567.github.io";
    const ok = await get("/api/analyze", {method:"OPTIONS", headers:{
        Origin: origin, "Access-Control-Request-Method":"POST", "Access-Control-Request-Headers":"content-type"
    }});
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get("access-control-allow-origin"), origin);
    assert.equal(ok.headers.get("x-frame-options"), "DENY");
    const denied = await get("/api/extract", {method:"POST",headers:{Origin:"https://example.org"}});
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
    assert.equal(denied.headers.get("x-content-type-options"), "nosniff");
});
