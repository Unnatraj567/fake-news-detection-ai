const test = require("node:test");
const assert = require("node:assert/strict");
const { fetchPublicArticle, parsePublicURL, isPublicAddress } = require("../utils/safeArticleFetch");

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const htmlResponse = { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, data: "<h1>Example article</h1>" };

test("reject malformed, non-HTTP, credentialed, nonstandard port, and private literal URLs", () => {
    for (const url of [null, {}, "invalid", "file:///tmp/test", "https://user:password@example.test/", "http://example.test:8080", "http://127.0.0.1/", "http://2130706433/", "http://169.254.169.254/", "http://[::1]/", "http://[::ffff:127.0.0.1]/"]) {
        assert.throws(() => parsePublicURL(url), { name: "Error" }, String(url));
    }
    assert.equal(parsePublicURL("https://example.com/news#anchor").href, "https://example.com/news");
});

test("public address policy denies private, reserved and transition ranges", () => {
    for (const address of ["10.1.2.3", "192.168.0.1", "172.16.0.1", "100.64.0.1", "224.1.2.3", "168.63.129.16", "::1", "fc00::1", "fe80::1", "2001:db8::1", "2002::1", "::ffff:8.8.8.8"]) assert.equal(isPublicAddress(address), false, address);
    assert.equal(isPublicAddress("8.8.8.8"), true);
    assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
});

test("reject one unsafe answer even when DNS also returns a public address", async () => {
    let calls = 0;
    await assert.rejects(fetchPublicArticle("https://example.com/", { lookup: async () => [{ address: "8.8.8.8", family: 4 }, { address: "127.0.0.1", family: 4 }], request: async () => { calls++; } }), /Private or reserved/);
    assert.equal(calls, 0);
});

test("pin the checked DNS answer, retain hostname, disable redirects and proxies", async () => {
    const r = await fetchPublicArticle("https://example.com/article", { lookup: publicLookup, request: async (url, opts) => {
        assert.equal(url, "https://example.com/article");
        assert.equal(opts.proxy, false); assert.equal(opts.maxRedirects, 0);
        assert.ok(opts.timeout <= 12000); assert.equal(opts.maxContentLength, 2 * 1024 * 1024);
        await new Promise((resolve, reject) => opts.httpsAgent.options.lookup("example.com", { all: true }, (e, v) => {
            try { assert.equal(e, null); assert.deepEqual(v, [{ address: "93.184.216.34", family: 4 }]); resolve(); } catch (err) { reject(err); }
        }));
        return htmlResponse;
    } });
    assert.equal(r.html, htmlResponse.data);
});

test("reject unsafe redirects before the second request", async () => {
    let calls = 0;
    await assert.rejects(fetchPublicArticle("https://example.com/", { lookup: publicLookup, request: async () => { calls++; return { status: 302, headers: { location: "http://127.0.0.1/" } }; } }), /Private or reserved/);
    assert.equal(calls, 1);
});

test("resolve each redirect and limit redirect hops", async () => {
    let looks = 0, calls = 0;
    const result = await fetchPublicArticle("https://example.com/", { lookup: async () => { looks++; return publicLookup(); }, request: async () => ++calls === 1 ? { status: 302, headers: { location: "https://example.org/article" } } : htmlResponse });
    assert.equal(looks, 2); assert.equal(result.url, "https://example.org/article");
    calls = 0;
    await assert.rejects(fetchPublicArticle("https://example.com/", { lookup: publicLookup, request: async () => { calls++; return { status: 302, headers: { location: "/again" } }; } }), /Too many/);
    assert.equal(calls, 4);
});

test("reject nonarticle and oversized response bodies", async () => {
    await assert.rejects(fetchPublicArticle("https://example.com/", { lookup: publicLookup, request: async () => ({...htmlResponse, headers: { "content-type": "application/pdf" }}) }), e => e.status === 415);
    await assert.rejects(fetchPublicArticle("https://example.com/", { lookup: publicLookup, request: async () => ({...htmlResponse, data: "x".repeat(2 * 1024 * 1024 + 1)}) }), e => e.status === 413);
});

test("timeout is reported as 504 without exposing network details", async () => {
    await assert.rejects(fetchPublicArticle("https://example.com/", {
        lookup: publicLookup,
        request: async () => { throw Object.assign(new Error("internal"), { code: "ETIMEDOUT" }); }
    }), e => e.status === 504 && !e.message.includes("internal"));
});

test("extract route rejects invalid input and reads an article using simulated DNS and HTTP", async t => {
    const dns = require("node:dns/promises");
    const axios = require("axios");
    const express = require("express");
    const app = express();
    app.use(express.json());
    app.use("/api/extract", require("../routes/extract"));
    const server = app.listen(0, "127.0.0.1");
    t.after(() => server.close());
    await require("node:events").once(server, "listening");
    const post = url => fetch("http://127.0.0.1:" + server.address().port + "/api/extract", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url })
    });
    const lookup = t.mock.method(dns, "lookup", publicLookup);
    const get = t.mock.method(axios, "get", async () => ({
        ...htmlResponse, data: "<article><h1>Local news</h1><p>" +
            "The community garden opened on Saturday, with volunteers from across the city. ".repeat(12) +
            "</p></article>"
    }));
    const bad = await post("http://127.0.0.1/");
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).success, false);
    assert.equal(get.mock.callCount(), 0);
    const good = await post("https://example.com/article");
    assert.equal(good.status, 200);
    const article = await good.json();
    assert.equal(article.success, true);
    assert.match(article.content, /community garden/);
    assert.equal(lookup.mock.callCount(), 1);
    assert.equal(get.mock.callCount(), 1);
});
