const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { once } = require("node:events");
const { installRateLimits } = require("../middleware/rateLimits");

async function fixture(t, opts = {}) {
    const app = express();
    installRateLimits(app, { env: {}, now: () => 12500, ...opts });
    app.use(express.json());
    app.all("*", (_, res) => res.json({ success: true }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return (route="analyze", ip="192.0.2.1", method="POST") =>
        fetch("http://127.0.0.1:" + server.address().port + "/api/" + route, {
            method, headers: { "x-vercel-forwarded-for": ip }
        });
}

test("separate POST limits and retry message", async t => {
    const send = await fixture(t);
    for (const [route, limit] of [["analyze", 5], ["extract", 10]]) {
        for (let i=0; i<limit; i++) assert.equal((await send(route)).status, 200);
        const r = await send(route);
        assert.equal(r.status, 429);
        assert.equal(r.headers.get("Retry-After"), "48");
        assert.equal((await r.json()).success, false);
    }
    assert.equal((await send("health", undefined, "GET")).status, 200);
    assert.equal((await send("analyze", undefined, "OPTIONS")).status, 200);
});

test("local ignores forwarded headers and resets at the minute boundary", async t => {
    let time = 59999;
    const send = await fixture(t, { now: () => time });
    for (let i=0; i<5; i++) await send();
    assert.equal((await send("analyze", "192.0.2.2")).status, 429);
    time++;
    assert.equal((await send()).status, 200);
});

const env = { VERCEL: "1", VERCEL_ENV: "preview",
    UPSTASH_REDIS_REST_URL: "https://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: "test" };

test("two instances share counts and separate client networks", async t => {
    const counts = new Map();
    async function request(url, options) {
        assert.equal(url.pathname, "/multi-exec");
        const [[op, key], [expiry, other, ttl]] = JSON.parse(options.body);
        assert.deepEqual([op, expiry, other, ttl], ["INCR", "EXPIRE", key, 120]);
        assert.ok(!key.includes("192.0.2."));
        counts.set(key, (counts.get(key) || 0) + 1);
        return Response.json([{result:counts.get(key)}, {result:1}]);
    }
    const a = await fixture(t, {env, request});
    const b = await fixture(t, {env, request});
    for (let i=0; i<5; i++) assert.equal((await a()).status, 200);
    assert.equal((await b("analyze", "::ffff:192.0.2.1")).status, 429);
    assert.equal((await b("analyze", "192.0.2.2")).status, 200);
    for (let i=0; i<5; i++) await a("analyze", "2001:db8::1");
    assert.equal((await b("analyze", "2001:db8::2")).status, 429);
    assert.equal((await b("analyze", "2001:db8:1::2")).status, 200);
});

test("counter outage returns 503 without leaking errors", async t => {
    const send = await fixture(t, {env, request: async () => { throw Error("private"); }});
    const res = await send();
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("retry-after"), "5");
    assert.ok(!(await res.text()).includes("private"));
});

test("incomplete Redis configuration is rejected", () => {
    assert.throws(() => installRateLimits(express(), {env:{UPSTASH_REDIS_REST_TOKEN:"test"}}), /settings/);
});
