"use strict";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const dummy = "local-test-only";
const original = process.env.GEMINI_API_KEY;
let server, endpoint, calls, generate;
const originals = new Map();

// Isolate the SDK and NLP module in this test process. No network model calls.
function stub(name, exports) {
    const id = require.resolve(name);
    originals.set(id, require.cache[id]);
    require.cache[id] = { id, filename: id, loaded: true, exports };
}

before(async () => {
    stub("@google/genai", { GoogleGenAI: class {
        constructor({apiKey}) {
            assert.equal(apiKey, dummy);
            this.models = {generateContent: generate};
        }
    }});
    stub("../services/nlp", { analyzeWithNLP: async () => {
        calls++;
        return {success:true, sentiment:"POSITIVE"};
    }});
    const app = express();
    app.use(express.json());
    app.use("/api/analyze", require("../routes/analyze"));
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    endpoint = "http://127.0.0.1:" + server.address().port + "/api/analyze";
});

after(() => {
    if (original === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = original;
    for (const [id, entry] of originals) {
        if (entry) require.cache[id] = entry;
        else delete require.cache[id];
    }
    server.close();
});

beforeEach(() => {
    process.env.GEMINI_API_KEY = dummy;
    calls = 0;
    generate = async () => ({text: JSON.stringify({summary:"Sample summary"})});
});

async function analyze(t, status) {
    const logs = [];
    for (const method of ["error", "warn", "log"]) {
        t.mock.method(console, method, (...args) => logs.push(require("node:util").inspect(args)));
    }
    const r = await fetch(endpoint, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({article:"A local test article."})
    });
    const raw = await r.text();
    assert.equal(r.status, status);
    assert.ok(!raw.includes(dummy));
    assert.ok(!logs.join("").includes(dummy));
    const parsed = JSON.parse(raw);
    assert.equal(parsed.success, status === 200);
    if (status !== 200) assert.deepEqual(Object.keys(parsed).sort(), ["message","success"]);
    return parsed;
}

test("missing configuration skips both models", async t => {
    delete process.env.GEMINI_API_KEY;
    await analyze(t, 503);
    assert.equal(calls, 0);
});

test("blank key is rejected", async t => {
    process.env.GEMINI_API_KEY = "   ";
    await analyze(t, 503);
    assert.equal(calls, 0);
});

test("SDK failures do not expose request credentials or return fallback scores", async t => {
    generate = async () => { throw new Error("SDK failure " + dummy); };
    await analyze(t, 502);
});

test("malformed model response is not logged or forwarded", async t => {
    generate = async () => ({text: dummy});
    await analyze(t, 502);
});

test("valid response still includes the summary and NLP result", async t => {
    const data = await analyze(t, 200);
    assert.equal(data.summary, "Sample summary");
    assert.equal(data.nlp.sentiment, "POSITIVE");
});

test("failed analysis hides stale results", async t => {
    const read = file => readFileSync(path.join(__dirname, "../../frontend", file), "utf8");
    const dom = new JSDOM(read("index.html"), {url:"http://localhost:3000",runScripts:"outside-only"});
    t.after(() => dom.window.close());
    const w = dom.window;
    w.alert = () => {};
    w.fetch = async () => Response.json({success:false,message:"Unavailable"}, {status:503});
    w.eval(read("script.js"));
    const get = id => w.document.getElementById(id);
    get("articleText").value = "A local test article.";
    get("resultSection").classList.remove("d-none");
    get("analyzeBtn").click();
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(get("resultSection").classList.contains("d-none"));
    assert.ok(get("loading").classList.contains("d-none"));
    assert.equal(get("analyzeBtn").disabled, false);
});
