const { JSDOM } = require("jsdom");
const { Readability } = require("@mozilla/readability");
const { fetchPublicArticle, ArticleFetchError } = require("./safeArticleFetch");

async function extractArticle(url) {
    const page = await fetchPublicArticle(url);
    if (page.type === "text/plain") {
        if (!page.html.trim()) throw new ArticleFetchError("The article is empty.", 422);
        return { success: true, title: "", content: page.html };
    }
    const dom = new JSDOM(page.html, { url: page.url });
    try {
        const article = new Readability(dom.window.document).parse();
        if (!article || !article.textContent || !article.textContent.trim()) {
            throw new ArticleFetchError("No readable article found. Try pasting the text.", 422);
        }
        return { success: true, title: article.title, content: article.textContent };
    } finally { dom.window.close(); }
}

module.exports = { extractArticle };
