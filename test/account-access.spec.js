// X locking the session till it's confirmed a person uses it (account-access.js, with interception.js seeing X's
// answers): x.com/account/access opened in a new tab for the check by the background script, once in a while, and a
// notice over the columns; X's own fields only, not a tweet's text
const { test, expect } = require("@playwright/test");
const { openPage, addScripts } = require("./helpers");

const CORS = { "access-control-allow-origin": "http://otd.test", "access-control-allow-credentials": "true" };
// X's answer to a locked session, as its API gives it
const LOCKED = JSON.stringify({ errors: [{ code: 326, message: "To protect our users from spam and other malicious activity, this account is temporarily locked. Please log in to https://twitter.com to unlock your account.", sub_error_code: 0, bounce_location: "https://twitter.com/account/access" }] });

// interception.js and account-access.js on a page, X at api.x.com and x.com answering by path: [status, body,
// headers]; what the page asked the content script for kept
async function open(page, { answers = {}, storage } = {}) {
    const reply = route => {
        const url = new URL(route.request().url());
        const [status, body, headers = {}] = answers[url.pathname] ?? [200, '{"ok":true}'];
        return route.fulfill({ status, contentType: url.pathname === "/account/access" ? "text/html" : "application/json", headers: { ...CORS, ...headers }, body });
    };
    await openPage(page, { storage, routes: { "https://api.x.com/": reply, "https://x.com/": reply } });
    await page.evaluate(() => {
        window.solveChallenge = async (path, method) => `tid:${method}:${path}`;
        window.__posted = [];
        window.__told = [];
        window.addEventListener("message", e => e.data?.action && window.__posted.push(e.data.action));
        document.addEventListener("otd-diagnostic", e => window.__told.push(JSON.parse(e.detail)));
    });
    await addScripts(page, "src/interception.js", "src/otd-common.js", "src/account-access.js");
}
// a request the way TweetDeck sends one; one as a module's fetch
const xhr = (page, url) => page.evaluate(url => new Promise(resolve => {
    const request = new XMLHttpRequest();
    request.open("GET", url);
    request.onloadend = () => resolve(request.status);
    request.send();
}), url);
const fetched = (page, url) => page.evaluate(url => fetch(url, { credentials: "include" }).then(res => res.status, () => 0), url);
const notice = page => page.evaluate(() => {
    const box = document.querySelector(".otd-account-access");
    return box && { text: box.querySelector(".otd-account-access-text").textContent, reload: !box.querySelector(".otd-account-access-reload").hidden };
});
const opens = page => page.evaluate(() => window.__posted.filter(action => action === "otdOpenAccountAccess").length);

test("X locking the session: its check opened in a new tab once, a notice says why the columns stopped; back from it, a reload", async ({ page }) => {
    await open(page, { storage: { OTDuiLang: "ru" }, answers: { "/1.1/some/endpoint.json": [403, LOCKED] } });
    expect(await xhr(page, "https://api.x.com/1.1/some/endpoint.json")).toBe(403);
    await expect.poll(() => notice(page)).toEqual({ text: "X просит подтвердить, что вы человек: пока проверка не пройдена, X не отдаёт колонкам ничего нового.", reload: false });
    expect(await opens(page)).toBe(1);
    // the content script saying the background script opened it
    await page.evaluate(() => window.postMessage({ otdAccountAccessOpened: true }, "*"));
    await expect.poll(() => notice(page).then(n => n.text)).toBe("Проверка X открыта в новой вкладке: пройдите её там и вернитесь сюда.");
    // the next locked answers: not opened again a moment later
    await xhr(page, "https://api.x.com/1.1/some/endpoint.json");
    await page.waitForTimeout(200);
    expect(await opens(page)).toBe(1);
    expect(await page.$$(".otd-account-access")).toHaveLength(1);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "account-access").at(-1).text)).toBe("code 326, HTTP 403; the check opened");
    // back in the tab: the reload
    await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await notice(page)).toMatchObject({ reload: true });
});

test("a module's request that ends up at x.com/account/access, or is turned away with code 326, is the same", async ({ page }) => {
    // where X sends a request on to it, the browser follows, and the answer is the check's page at its address
    // (here asked for itself: the test's page isn't x.com's, so it can't follow X's redirect across)
    await open(page, { answers: { "/account/access": [200, "<html>Verify</html>"] } });
    expect(await fetched(page, "https://x.com/account/access")).toBe(200);
    await expect.poll(() => page.evaluate(() => window.__otdAccountAccess)).toMatchObject({ there: true });
    expect(await opens(page)).toBe(1);

    const other = await page.context().newPage();
    await open(other, { answers: { "/i/api/1.1/search/typeahead.json": [403, LOCKED] } });
    expect(await fetched(other, "https://x.com/i/api/1.1/search/typeahead.json")).toBe(403);
    await expect.poll(() => other.evaluate(() => window.__otdAccountAccess?.code)).toBe("326");
    expect(await opens(other)).toBe(1);
});

test("a tweet with the address or the code in its text, or another error, is no lock; switched off, nothing at all", async ({ page }) => {
    const tweet = JSON.stringify({ full_text: 'Log in at https://x.com/account/access to unlock, error {"code":326}', entities: { urls: [{ expanded_url: "https://twitter.com/account/access" }] } });
    await open(page, { answers: { "/1.1/statuses/show.json": [200, tweet], "/1.1/some/endpoint.json": [403, JSON.stringify({ errors: [{ code: 200, message: "Forbidden." }] })] } });
    await xhr(page, "https://api.x.com/1.1/statuses/show.json");
    await xhr(page, "https://api.x.com/1.1/some/endpoint.json");
    await page.waitForTimeout(300);
    expect([await notice(page), await opens(page)]).toEqual([null, 0]);

    const off = await page.context().newPage();
    await open(off, { storage: { OTDaccountAccess: "0" }, answers: { "/1.1/some/endpoint.json": [403, LOCKED] } });
    await xhr(off, "https://api.x.com/1.1/some/endpoint.json");
    await off.waitForTimeout(300);
    expect([await notice(off), await opens(off)]).toEqual([null, 0]);
});

test("the content script and the background script open x.com/account/access and nothing else, whatever the page asks", async ({ page }) => {
    await openPage(page);
    await page.evaluate(() => {
        window.__tabs = [];
        window.__answers = [];
        window.importScripts = () => {};
        window.chrome = {
            runtime: { onMessage: { addListener: fn => { window.__background = fn; } }, sendMessage: (message, callback) => window.__background(message, {}, callback) },
            tabs: { create: async options => { window.__tabs.push(options); return { id: 1 }; } },
            cookies: {}, downloads: {}, declarativeNetRequest: { updateDynamicRules: async () => {} },
        };
        window.addEventListener("message", e => typeof e.data?.otdAccountAccessOpened === "boolean" && window.__answers.push(e.data.otdAccountAccessOpened));
    });
    await addScripts(page, "src/google-translate.js", "src/background3.js", "src/content.js");
    await page.evaluate(() => window.postMessage({ action: "otdOpenAccountAccess", url: "https://example.com/" }, "*"));
    await expect.poll(() => page.evaluate(() => [window.__tabs, window.__answers])).toEqual([[{ url: "https://x.com/account/access", active: true }], [true]]);
});
