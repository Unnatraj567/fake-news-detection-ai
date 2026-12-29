const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const read = name => readFileSync(path.join(__dirname, "../../frontend", name), "utf8");

function page(t) {
    const dom = new JSDOM(read("index.html"), { runScripts: "outside-only" });
    t.after(() => dom.window.close());
    dom.window.eval(read("script.js") + "\nwindow.updateUI = updateUI;");
    return dom.window;
}

test("analysis fields display markup as literal text, including after Clear", t => {
    const w = page(t);
    const get = id => w.document.getElementById(id);
    const text = "<b>News & opinion</b>";
    const result = { summary: text, grammar: text, risk: text, bias: text,
        explanation: text, nlp: { sentiment: text }, percentage: 67 };
    w.updateUI(result);
    get("clearBtn").click();
    w.updateUI(result);
    for (const id of ["summaryResult", "grammarResult", "riskLevel", "biasLevel",
        "aiExplanation", "nlpSentiment"]) {
        assert.equal(get(id).textContent, text);
        assert.equal(get(id).childElementCount, 0);
    }
    assert.equal(get("sentimentBar").textContent, "67%");
});

test("page has a script policy and no inline handlers", t => {
    const doc = page(t).document;
    const policy = doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
    assert.match(policy, /script-src 'self'/);
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
    assert.equal(doc.querySelectorAll("script:not([src])").length, 0);
    for (const el of doc.querySelectorAll("*")) {
        assert.equal(el.getAttributeNames().some(name => name.startsWith("on")), false);
    }
});
