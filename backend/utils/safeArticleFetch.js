const dns = require("node:dns/promises");
const net = require("node:net");
const http = require("node:http");
const https = require("node:https");
const axios = require("axios");

const MAX_URL_LENGTH = 2048;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const DEADLINE_MS = 12000;

class ArticleFetchError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// Block IPv4 special-use space, private networks, multicast and link-local
// addresses, including cloud infrastructure addresses. IPv6 is deliberately
// limited to globally routable unicast; special transition and test ranges
// are rejected as well. DNS checks apply to every answer and redirect.
const blockedV4 = new net.BlockList();
for (const [network, prefix] of [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
    ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
    ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
    ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
    ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]
]) blockedV4.addSubnet(network, prefix, "ipv4");
blockedV4.addAddress("168.63.129.16", "ipv4");

const globalV6 = new net.BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new net.BlockList();
for (const [network, prefix] of [
    ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]
]) blockedV6.addSubnet(network, prefix, "ipv6");

function isPublicAddress(address) {
    const family = net.isIP(address);
    if (family === 4) return !blockedV4.check(address, "ipv4");
    if (family === 6) return globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
    return false;
}

function parsePublicURL(value) {
    if (typeof value !== "string" || !value.trim() || value.length > MAX_URL_LENGTH) {
        throw new ArticleFetchError("A valid public news URL is required (maximum 2,048 characters).");
    }
    let url;
    try { url = new URL(value); } catch (_) {
        throw new ArticleFetchError("Enter a valid public HTTP or HTTPS URL.");
    }
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        !hostname || url.port || (!net.isIP(hostname) && !hostname.includes("."))) {
        throw new ArticleFetchError("Only public HTTP/HTTPS URLs on standard ports are allowed.");
    }
    if (net.isIP(hostname) && !isPublicAddress(hostname)) {
        throw new ArticleFetchError("Private or reserved network destinations are not allowed.");
    }
    url.hash = "";
    return url;
}

function remaining(deadline) {
    const ms = deadline - Date.now();
    if (ms <= 0) throw new ArticleFetchError("Article extraction timed out.", 504);
    return ms;
}

async function resolvePublicTarget(url, lookup, deadline) {
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(hostname)) return { address: hostname, family: net.isIP(hostname) };
    let timer;
    let addresses;
    try {
        addresses = await Promise.race([
            lookup(hostname, { all: true, verbatim: true }),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new ArticleFetchError("Article extraction timed out.", 504)), remaining(deadline)); })
        ]);
    } catch (error) {
        if (error instanceof ArticleFetchError) throw error;
        throw new ArticleFetchError("Unable to resolve the article website.", 422);
    } finally { clearTimeout(timer); }
    if (!Array.isArray(addresses) || !addresses.length || addresses.some(a =>
        !isPublicAddress(a.address) || net.isIP(a.address) !== a.family)) {
        throw new ArticleFetchError("Private or reserved network destinations are not allowed.");
    }
    return addresses.find(a => a.family === 4) || addresses[0];
}

// Pin the connection to the checked address instead of looking the name up
// again. This avoids a validation-to-connection DNS rebinding window while
// retaining the original hostname for TLS certificate verification.
function pinnedLookup(target) {
    return (_, options, callback) => {
        if (typeof options === "function") { callback = options; options = {}; }
        if (options && options.all) return callback(null, [target]);
        callback(null, target.address, target.family);
    };
}

async function fetchPublicArticle(value, { lookup = dns.lookup, request = axios.get } = {}) {
    let url = parsePublicURL(value);
    const deadline = Date.now() + DEADLINE_MS;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const target = await resolvePublicTarget(url, lookup, deadline);
        const options = { lookup: pinnedLookup(target), autoSelectFamily: false };
        const httpAgent = new http.Agent(options);
        const httpsAgent = new https.Agent(options);
        let response;
        try {
            const timeout = remaining(deadline);
            response = await request(url.href, {
                headers: { "User-Agent": "FakeNewsDetectionAI/1.0", Accept: "text/html, application/xhtml+xml, text/plain" },
                responseType: "text", maxRedirects: 0, proxy: false,
                maxContentLength: MAX_BYTES, timeout,
                signal: AbortSignal.timeout(timeout),
                httpAgent, httpsAgent, validateStatus: () => true
            });
        } catch (error) {
            if (error instanceof ArticleFetchError) throw error;
            if (Date.now() >= deadline || ["ECONNABORTED", "ETIMEDOUT", "ERR_CANCELED"].includes(error.code)) {
                throw new ArticleFetchError("Article extraction timed out.", 504);
            }
            if (error.code === "ERR_BAD_RESPONSE" && /maxContentLength/i.test(error.message)) {
                throw new ArticleFetchError("The article page is too large.", 413);
            }
            throw new ArticleFetchError("Unable to download the article. Try pasting the text.", 502);
        } finally { httpAgent.destroy(); httpsAgent.destroy(); }
        if ([301, 302, 303, 307, 308].includes(response.status)) {
            if (hop === MAX_REDIRECTS) throw new ArticleFetchError("Too many website redirects.", 422);
            let destination;
            try { destination = new URL(response.headers.location, url); } catch (_) {
                throw new ArticleFetchError("The website returned an invalid redirect.", 422);
            }
            if (!response.headers.location) throw new ArticleFetchError("The website returned an invalid redirect.", 422);
            url = parsePublicURL(destination.href);
            continue;
        }
        if (response.status < 200 || response.status >= 300) throw new ArticleFetchError("The website could not provide the article. Try pasting the text.", 422);
        const type = String(response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
        if (!["text/html", "application/xhtml+xml", "text/plain"].includes(type)) {
            throw new ArticleFetchError("Only HTML or plain-text article pages are supported.", 415);
        }
        if (typeof response.data !== "string" || Buffer.byteLength(response.data) > MAX_BYTES) {
            throw new ArticleFetchError("The article page is too large.", 413);
        }
        return { html: response.data, url: url.href, type };
    }
    throw new ArticleFetchError("Too many website redirects.", 422);
}

module.exports = { fetchPublicArticle, ArticleFetchError, isPublicAddress, parsePublicURL };
