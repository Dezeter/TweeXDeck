// X's Chat in a panel (x-chat.js): "Chat" in TweetDeck's left menu opens x.com's chat page in a frame, stubbed here;
// the header rules that let the frame in, Chrome's (ruleset.json) and Firefox's (background.js)
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, read } = require("./helpers");

test.use({ locale: "ru-RU", viewport: { width: 1400, height: 800 } });

// as much of x.com's chat page as the panel touches: X's menu at the side and under it, and the chat
const CHAT_PAGE = `<!doctype html><html><head><title>Chat / X</title></head><body>
<header role="banner">X menu</header><main><div data-testid="dm-inbox"><a href="#">Alice</a></div></main><div data-testid="BottomBar">bar</div></body></html>`;

async function open(page, { headers = {}, storage, scripts = [] } = {}) {
    const asked = [];
    const chat = route => {
        asked.push(route.request().resourceType());
        route.fulfill({ contentType: "text/html", headers, body: CHAT_PAGE });
    };
    await openPage(page, { storage, routes: { "http://otd.test/i/chat": chat } });
    await page.evaluate(() => {
        window.__told = [];
        document.addEventListener("otd-diagnostic", e => window.__told.push(JSON.parse(e.detail)));
        window.__windows = [];
        window.open = (...args) => window.__windows.push(args);
    });
    await addTweetDeck(page, { css: true });
    await addScripts(page, "src/otd-common.js", ...scripts, "src/x-chat.js");
    // TweetDeck's left menu and the area of its columns, as it lays them out
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend",
        `<div class="application">${TD.ui.template.render("topbar/app_header", {})}<div class="app-content"></div></div>`));
    return asked;
}

const panel = page => page.locator(".otd-chat-panel");
const frame = page => page.frameLocator(".otd-chat-frame");

test("\"Chat\" in the left menu opens x.com's chat in a panel, without x.com's menu, and hides it with the chat kept", async ({ page }) => {
    const asked = await open(page);
    await page.click(".otd-chat-nav");
    await expect(frame(page).getByTestId("dm-inbox")).toBeVisible();
    await expect(frame(page).locator("header[role=banner]")).toBeHidden();
    await expect(frame(page).getByTestId("BottomBar")).toBeHidden();
    await expect(page.locator(".otd-chat-note")).toBeHidden();
    // the columns make room for it
    expect(await page.evaluate(() => Math.round(innerWidth - document.querySelector(".app-content").getBoundingClientRect().right))).toBe(420);

    await page.evaluate(() => document.querySelector(".otd-chat-frame").contentWindow.__kept = 1);
    await page.click(".otd-chat-nav");
    await expect(panel(page)).toBeHidden();
    await page.click(".otd-chat-nav");
    expect(await page.evaluate(() => document.querySelector(".otd-chat-frame").contentWindow.__kept)).toBe(1);
    expect(asked).toEqual(["document"]);

    // "back to the chats" loads them anew
    await page.click(".otd-chat-home");
    await expect(frame(page).getByTestId("dm-inbox")).toBeVisible();
    await expect.poll(() => asked.length).toBe(2);
    await expect(page.locator(".otd-chat-frame")).toHaveCount(1);
});

test("the chat opens in a window of its own when asked to", async ({ page }) => {
    await open(page);
    await page.click(".otd-chat-nav");
    await page.click(".otd-chat-window");
    await expect(panel(page)).toBeHidden();
    expect(await page.evaluate(() => window.__windows)).toEqual([["http://otd.test/i/chat", "otd-x-chat", "popup=yes,width=480,height=760"]]);
});

for(const [name, headers, said] of [
    ["X-Frame-Options", { "x-frame-options": "DENY" }, "HTTP 200; X-Frame-Options: DENY; no frame-ancestors"],
    ["frame-ancestors", { "content-security-policy": "default-src 'self'; frame-ancestors 'none'" }, "HTTP 200; X-Frame-Options: none; frame-ancestors 'none'"],
]) {
    test(`a chat X refuses to have framed by ${name} says what X sent, and offers a window`, async ({ page }) => {
        await open(page, { headers });
        await page.click(".otd-chat-nav");
        await expect(page.locator(".otd-chat-why")).toHaveText(`Что прислал X: ${said}`);
        await expect(page.locator(".otd-chat-frame")).toBeHidden();
        expect(await page.evaluate(() => window.__told.filter(t => t.kind === "xchat"))).toEqual([{ kind: "xchat", text: `refused the frame: ${said}` }]);
        await page.click(".otd-chat-popout");
        expect(await page.evaluate(() => window.__windows.length)).toBe(1);
    });
}

test("the panel is made wider by its left edge and keeps the width", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await page.click(".otd-chat-nav");
    await expect(frame(page).getByTestId("dm-inbox")).toBeVisible();
    const box = await page.locator(".otd-chat-edge").boundingBox();
    await page.mouse.move(box.x + 3, 400);
    await page.mouse.down();
    await page.mouse.move(700, 400, { steps: 5 });
    await page.mouse.up();
    expect(await page.evaluate(() => [Math.round(document.querySelector(".otd-chat-panel").getBoundingClientRect().width), localStorage.OTDchatWidth,
        document.documentElement.classList.contains("otd-chat-resizing")])).toEqual([700, "700", false]);
});

test("Grok's panel and the chat's take turns on the right", async ({ page }) => {
    await open(page, { scripts: ["src/grok-history.js", "src/grok-chat.js"] });
    await page.click(".otd-grok-nav");
    await expect(page.locator(".otd-grok-panel")).toBeVisible();
    // "Chat" is over "Grok" in the menu
    expect(await page.evaluate(() => document.querySelector(".otd-chat-nav").nextElementSibling.className)).toContain("otd-grok-nav");
    await page.click(".otd-chat-nav");
    await expect(panel(page)).toBeVisible();
    await expect(page.locator(".otd-grok-panel")).toBeHidden();
    await page.click(".otd-grok-nav");
    await expect(page.locator(".otd-grok-panel")).toBeVisible();
    await expect(panel(page)).toBeHidden();
});

test("the chat is off with its switch", async ({ page }) => {
    await open(page, { storage: { OTDxChat: "0" } });
    await expect(page.locator(".js-app-settings")).toBeVisible();
    await expect(page.locator(".otd-chat-nav")).toHaveCount(0);
});

test("Chrome's rule lets x.com frame its chat, and takes only X-Frame-Options off it", async () => {
    const rules = JSON.parse(read("ruleset.json"));
    const chat = rules.filter(rule => rule.condition.regexFilter?.includes("chat"));
    expect(chat).toHaveLength(1);
    const [{ action, condition }] = chat;
    expect(action).toEqual({ type: "modifyHeaders", responseHeaders: [{ header: "x-frame-options", operation: "remove" }] });
    expect(condition.resourceTypes).toEqual(["sub_frame"]);
    expect(condition.initiatorDomains).toEqual(["x.com", "twitter.com"]);
    const matches = url => new RegExp(condition.regexFilter).test(url);
    expect(["https://x.com/i/chat", "https://x.com/i/chat/1-2", "https://twitter.com/i/chat?x=1"].map(matches)).toEqual([true, true, true]);
    expect(["https://x.com/i/chatter", "https://x.com/home", "https://x.com.evil.test/i/chat", "https://evil.test/https://x.com/i/chat"].map(matches)).toEqual([false, false, false, false]);
    expect(new Set(rules.map(rule => rule.id)).size).toBe(rules.length);
});

test("Firefox's background script lets x.com frame its chat, and keeps the rest of its policy", async ({ page }) => {
    await openPage(page);
    const result = await page.evaluate(source => {
        const listeners = [];
        const event = name => ({ addListener: (fn, filter, spec) => listeners.push({ name, fn, filter, spec }), removeListener: () => {} });
        window.chrome = {
            webRequest: { OnHeadersReceivedOptions: {}, onHeadersReceived: event("headers"), onBeforeSendHeaders: event("beforeSend"), onSendHeaders: event("send"),
                onResponseStarted: event("started"), onBeforeRequest: event("request") },
            webNavigation: { onCommitted: event("navigation") },
            runtime: { onMessage: event("message"), getURL: path => path },
            storage: { local: { get: (defaults, done) => done(defaults), set: () => {} } },
        };
        new Function(source)();
        const listener = listeners.find(l => l.name === "headers" && l.filter.urls.some(url => url.includes("/i/chat")));
        const responseHeaders = [
            { name: "X-Frame-Options", value: "DENY" },
            { name: "content-security-policy", value: "script-src 'self'; frame-ancestors 'none'; object-src 'none'" },
            { name: "strict-transport-security", value: "max-age=1" },
        ];
        const answer = framers => listener.fn({ url: "https://x.com/i/chat", documentUrl: framers[0], frameAncestors: framers.map(url => ({ url })), responseHeaders });
        return { filter: listener.filter, spec: listener.spec, ours: answer(["https://x.com/i/tweetdeck"]), theirs: [
            answer(["https://evil.test/"]), answer(["https://x.com/i/tweetdeck", "https://evil.test/"]),
        ] };
    }, read("src/background.js"));
    expect(result.filter).toEqual({ urls: ["https://x.com/i/chat*", "https://twitter.com/i/chat*"], types: ["sub_frame"] });
    expect(result.spec).toEqual(expect.arrayContaining(["blocking", "responseHeaders"]));
    expect(result.ours.responseHeaders).toEqual([
        { name: "content-security-policy", value: "script-src 'self'; frame-ancestors 'self'; object-src 'none'" },
        { name: "strict-transport-security", value: "max-age=1" },
    ]);
    expect(result.theirs).toEqual([{}, {}]);
});
