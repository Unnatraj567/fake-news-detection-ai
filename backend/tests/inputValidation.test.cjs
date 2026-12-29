"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { JSDOM } = require("jsdom");
const fs = require("node:fs");
const path = require("node:path");
const { installInputValidation, validateInput } = require("../middleware/inputValidation");

let server, base, calls = 0;

before(async () => {
    const app = express();
    installInputValidation(app);
    for (const [name, field] of [["analyze", "article"], ["extract", "url"]]) {
        app.post("/api/" + name, validateInput(field), (req, res) => {
            calls++;
            res.json(req.body);
        });
    }
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = "http://127.0.0.1:" + server.address().port + "/api/";
});
after(() => server.close());

function post(body, route = "analyze", type = "application/json") {
    return fetch(base + route, {
        method: "POST", headers: { "Content-Type": type },
        body: typeof body === "string" ? body : JSON.stringify(body)
    });
}

async function rejected(status, ...args) {
    const before = calls;
    const response = await post(...args);
    assert.equal(response.status, status);
    const data = await response.json();
    assert.equal(data.success, false);
    assert.ok(data.message);
    assert.equal(calls, before);
}

test("invalid JSON, missing fields, wrong types and unexpected keys", async () => {
    for (const value of ["{", {}, [], { url:"https://example.org" }, {article:"OK", extra:true},
        ...[false, 1, null, [], {}].map(article => ({article}))]) await rejected(400, value);
});

test("blank, invisible, malformed and control text", async () => {
    for (const article of ["", " \n\t", "\u200b", "news\u0000", "\ud800"]) {
        await rejected(400, {article});
    }
});

test("trim outer whitespace, preserve Hindi, English, emoji and paragraphs", async () => {
    const article = "आज की खबर 📰\n\nNews & updates.\tMore news.";
    const r = await post({article:"  "+article+"  ", url:""});
    assert.deepEqual(await r.json(), {article});
});

test("article boundary and total body limit", async () => {
    assert.equal((await post({article:"क".repeat(20000)})).status, 200);
    await rejected(413, {article:"a".repeat(20001)});
    await rejected(413, {article:" ".repeat(135000)+"news"});
});

test("unsupported media type and valid legacy form", async () => {
    await rejected(415, "hello", "analyze", "text/plain");
    const r = await post("article=Local+news", "analyze", "application/x-www-form-urlencoded");
    assert.deepEqual(await r.json(), {article:"Local news"});
});

test("URL checks run before extraction and optional legacy URL is discarded", async () => {
    for (const url of [null, {}, "", "bad", "http://localhost/", "https://example.org/\n",
        "https://example.org/" + "a".repeat(2048)]) await rejected(400, {url}, "extract");
    const url = "https://example.org/article";
    assert.deepEqual(await (await post({url}, "extract")).json(), {url});
    assert.deepEqual(await (await post({article:"Text", url})).json(), {article:"Text"});
    await rejected(400, {article:"Text", url:[]});
});

test("frontend blocks excessive input and sends only article text for analysis", async t => {
    const read = file => fs.readFileSync(path.join(__dirname, "../../frontend", file), "utf8");
    const dom = new JSDOM(read("index.html"), { runScripts: "outside-only" });
    t.after(() => dom.window.close());
    const w = dom.window;
    w.alert = () => {};
    const sent = [];
    w.fetch = async (_, options) => {
        sent.push(JSON.parse(options.body));
        return {ok:true, json:async () => ({success:true})};
    };
    w.eval(read("script.js"));
    const el = id => w.document.getElementById(id);
    el("newsUrl").value = "https://example.org/" + "x".repeat(2048);
    el("extractBtn").click();
    el("articleText").value = "x".repeat(20001);
    el("analyzeBtn").click();
    assert.equal(sent.length, 0);
    el("articleText").value = " आज की खबर ";
    el("analyzeBtn").click();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(sent, [{article:"आज की खबर"}]);
});
