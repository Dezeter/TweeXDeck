// Grok's chat (grok-chat.js) and its past chats (grok-history.js): "Ask Grok" under a tweet TweetDeck rendered, G and
// "Grok" in its left menu open the panel; X's CreateGrokConversation, 2/grok/add_response.json, GrokHistory and
// GrokConversationItemsByRestId stubbed
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, addAccount } = require("./helpers");

test.use({ locale: "ru-RU", viewport: { width: 1100, height: 800 } });

const answer = (...objects) => objects.map(o => JSON.stringify(o)).join("\n") + "\n";
const word = (message, extra = {}) => ({ result: { message, sender: "ASSISTANT", messageTag: "final", ...extra } });

const chatList = (...items) => ({ data: { grok_conversation_history: { items } } });

// `replies`: add_response's answers in turn, [status, body, headers]; `create`: CreateGrokConversation's; `history`:
// GrokHistory's; `items`: GrokConversationItemsByRestId's by the chat's id
async function open(page, { storage, replies = [], create = [200, { data: { create_grok_conversation: { conversation_id: "555" } } }], history = [200, chatList()], items = {} } = {}) {
    const asked = [];
    const cors = request => ({
        "access-control-allow-origin": "http://otd.test",
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": request.headers()["access-control-request-headers"] || "",
        "access-control-expose-headers": "x-rate-limit-reset",
    });
    const handler = route => {
        const request = route.request();
        // TweetDeck's own requests to api.x.com aren't Grok's
        if(!/grok/i.test(request.url())) return route.abort();
        const headers = cors(request);
        if(request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        const url = new URL(request.url());
        asked.push({ url: request.url(), headers: request.headers(), body: JSON.parse(request.postData() || "null") });
        const json = ([status, body]) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
        if(url.pathname.endsWith("/CreateGrokConversation")) return json(create);
        if(url.pathname.endsWith("/GrokHistory")) return json(history);
        if(url.pathname.endsWith("/GrokConversationItemsByRestId")) return json(items[JSON.parse(url.searchParams.get("variables")).restId] || [404, {}]);
        const [status, body, extra = {}] = replies.shift() || [500, ""];
        return route.fulfill({ status, headers: { ...headers, ...extra }, contentType: "application/json", body: typeof body === "string" ? body : JSON.stringify(body) });
    };
    await openPage(page, { storage, routes: { "https://otd.test/": handler, "https://grok.otd.test/": handler, "https://api.otd.test/": handler } });
    await page.evaluate(() => {
        window.solveChallenge = async (path, method) => `tid:${method}:${path}`;
        document.cookie = "ct0=csrf123";
        window.__told = [];
        document.addEventListener("otd-diagnostic", e => window.__told.push(JSON.parse(e.detail)));
    });
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await addScripts(page, "src/otd-common.js", "src/grok-history.js", "src/grok-chat.js");
    await page.evaluate(() => {
        TD.settings.getColumnWidth = () => "medium";
        const user = (id, screenName) => ({ id_str: id, screen_name: screenName, name: screenName.toUpperCase(), profile_image_url_https: "", entities: {} });
        const tweet = (id, author, text, entities = {}, extra = {}) => ({ id_str: id, full_text: text, text, created_at: "Tue Dec 22 10:30:00 +0000 2026", source: "web", user: author,
            entities: { hashtags: [], user_mentions: [], symbols: [], urls: [], ...entities }, extended_entities: entities.media ? { media: entities.media } : undefined, ...extra });
        const photo = { id_str: "9", type: "photo", media_url_https: "https://pbs.twimg.com/media/P.jpg", original_info: { width: 8, height: 8 }, ext_alt_text: "a chart", url: "https://t.co/m", display_url: "pic.x.com/m",
            expanded_url: "https://x.com/i/status/100/photo/1", indices: [30, 44], sizes: { large: { w: 8, h: 8 }, medium: { w: 8, h: 8 }, small: { w: 8, h: 8 }, thumb: { w: 8, h: 8 } } };
        const chirps = [
            window.__client.processTweet(tweet("100", user("10", "alice"), "Cats &amp; dogs https://t.co/x https://t.co/m", {
                urls: [{ url: "https://t.co/x", expanded_url: "https://example.com/cats", display_url: "example.com/cats", indices: [12, 29] }], media: [photo] })),
            window.__client.processTweet(tweet("700", user("20", "bob"), "nice https://t.co/q", { urls: [{ url: "https://t.co/q", expanded_url: "https://x.com/alice/status/650", display_url: "x.com/alice/sta…", indices: [5, 19] }] },
                { is_quote_status: true, quoted_status_id_str: "650", quoted_status: tweet("650", user("10", "alice"), "the quoted one") })),
        ];
        window.__chirps = Object.fromEntries(chirps.map(c => [c.id, c]));
        TD.controller.columnManager = {
            get: () => null, getAll: () => ({}),
            findChirpByAccountKey: ({ chirpId }) => window.__chirps[chirpId] || null,
        };
        // TweetDeck's left menu and the area of its columns, as it lays them out
        document.body.insertAdjacentHTML("beforeend", `<div class="application">${TD.ui.template.render("topbar/app_header", {})}<div class="app-content"><section class="js-column column" data-column="c1" style="width:340px"><div class="js-column-scroller column-scroller"><div class="js-chirp-container chirp-container"></div></div></section></div></div>`);
        const container = document.querySelector(".js-chirp-container");
        for(const chirp of chirps) container.insertAdjacentHTML("beforeend", chirp.render({ mediaPreviewSize: "medium" }));
        window.__opened = 0;
        container.querySelectorAll("article").forEach(a => a.addEventListener("click", () => window.__opened++));
    });
    return asked;
}
const ask = (page, id) => page.click(`article[data-key="${id}"] .otd-grok-ask a`);
const panel = page => page.locator(".otd-grok-panel");
const chats = asked => asked.filter(a => a.url.includes("add_response"));

test("\"Ask Grok\" under a tweet explains it at once: the tweet goes with the question, the answer as text", async ({ page }) => {
    const asked = await open(page, { replies: [[200, answer(
        { userChatItemId: "u", agentChatItemId: "a" },
        word("Searching", { isThinking: true, messageTag: "header" }),
        word("**Коты** и собаки. <grok:render type=\"render_inline_citation\"><argument name=\"citation_id\">1</argument></grok:render>\n\n- один\n- [два](https://example.com/2)"),
        word("\n\n<img src=x onerror=window.__owned=1>"),
        { result: { isSoftStop: true } },
    )]] });
    // the row stays on one line, the button before "…"
    const row = await page.evaluate(() => {
        const ul = document.querySelector('article[data-key="100"] ul.js-tweet-actions');
        return { order: [...ul.children].map(li => li.classList.contains("otd-grok-ask") ? "GROK" : li.querySelector("a").getAttribute("rel")), lines: new Set([...ul.children].map(li => li.offsetTop)).size };
    });
    expect(row).toEqual({ order: ["reply", "retweet", "favorite", "GROK", "actionsMenu"], lines: 1 });
    // not in a narrow column, where G asks
    const button = page.locator('article[data-key="100"] li.otd-grok-ask');
    await page.evaluate(() => document.body.classList.add("is-narrow-columns"));
    await expect(button).toBeHidden();
    await page.evaluate(() => document.body.classList.remove("is-narrow-columns"));
    await expect(button).toBeVisible();

    await ask(page, "100");
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator(".otd-grok-question")).toHaveText("Объясни этот пост");
    const said = panel(page).locator(".otd-grok-answer");
    await expect(said.locator("strong")).toHaveText("Коты");
    await expect(said.locator("li")).toHaveText(["один", "два"]);
    await expect(said.locator("li a")).toHaveAttribute("href", "https://example.com/2");
    // Grok's words are text, never markup, and its citation marks are gone
    await expect(said).toContainText("<img src=x onerror=window.__owned=1>");
    await expect(said).not.toContainText("grok:render");
    expect(await said.locator("img").count()).toBe(0);
    expect(await page.evaluate(() => [window.__owned, window.__opened])).toEqual([undefined, 0]);

    const [create, first] = asked;
    expect(create.url).toBe("https://otd.test/i/api/graphql/vvC5uy7pWWHXS2aDi1FZeA/CreateGrokConversation");
    expect(create.headers).toMatchObject({ "x-csrf-token": "csrf123", "x-client-transaction-id": "tid:POST:/i/api/graphql/vvC5uy7pWWHXS2aDi1FZeA/CreateGrokConversation" });
    expect(create.headers.authorization).toMatch(/^Bearer /);
    expect(first.url).toBe("https://grok.otd.test/2/grok/add_response.json");
    expect(first.headers).toMatchObject({ "content-type": "text/plain;charset=UTF-8", "x-client-transaction-id": "tid:POST:/2/grok/add_response.json" });
    expect(first.body).toMatchObject({ conversationId: "555", systemPromptName: "", promptMetadata: { promptSource: "NATURAL", action: "INPUT" }, returnSearchResults: true });
    expect(first.body).not.toHaveProperty("grokModelOptionId");
    expect(first.body.responses).toEqual([{ sender: 1, promptSource: "", fileAttachments: [], message:
        'Объясни этот пост\n\nA post on X by @alice (ALICE), 2026-12-22 10:30 UTC: https://x.com/alice/status/100\n"""\nCats & dogs https://example.com/cats\n"""\n[With a photo; described as: a chart]' }]);
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "grok").at(-1)?.text)).toMatch(/^answered by grok\.otd\.test, \d+ characters$/);
});

test("a table of Grok's is a table, and a long answer is left at its start", async ({ page }) => {
    const long = ["| Name | Count |", "|---|:---:|", "| **cats** | 2 |", "", ...Array.from({ length: 60 }, (_, i) => `Line ${i}.\n`)].join("\n");
    await open(page, { replies: [[200, answer(word(long))]] });
    await ask(page, "100");
    const said = panel(page).locator(".otd-grok-answer");
    await expect(said.locator("th")).toHaveText(["Name", "Count"]);
    await expect(said.locator("td strong")).toHaveText("cats");
    await expect(said).not.toContainText("|");
    await expect.poll(() => page.evaluate(() => window.__told.some(e => e.kind === "grok"))).toBe(true);
    // the answer's first words in view, its end below
    const where = await page.evaluate(() => {
        const box = document.querySelector(".otd-grok-messages"), words = document.querySelector(".otd-grok-words");
        return { start: words.getBoundingClientRect().top - box.getBoundingClientRect().top, below: box.scrollHeight - box.scrollTop - box.clientHeight };
    });
    expect(where.start).toBeGreaterThanOrEqual(0);
    expect(where.start).toBeLessThan(120);
    expect(where.below).toBeGreaterThan(200);
});

test("further questions go on in the same chat; a new chat or another tweet starts over", async ({ page }) => {
    const asked = await open(page, { replies: [
        [200, answer(word("Первый."))], [200, answer(word("Второй."))], [200, answer(word("Третий."))],
    ] });
    await ask(page, "700");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Первый.");
    // the quoted tweet goes with the one asked about
    expect(chats(asked)[0].body.responses[0].message).toContain('The post quotes:\nA post on X by @alice (ALICE), 2026-12-22 10:30 UTC: https://x.com/alice/status/650\n"""\nthe quoted one\n"""');

    await panel(page).locator("textarea").fill("а почему?");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer").nth(1)).toHaveText("Второй.");
    expect(chats(asked)[1].body.conversationId).toBe("555");
    expect(chats(asked)[1].body.responses.map(r => r.sender)).toEqual([1, 2, 1]);
    expect(chats(asked)[1].body.responses[2].message).toBe("а почему?");
    expect(asked.filter(a => a.url.endsWith("CreateGrokConversation"))).toHaveLength(1);

    // closed and asked about the same one again: the chat as it was
    await panel(page).locator(".otd-grok-close").click();
    await expect(panel(page)).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.classList.contains("otd-grok-open"))).toBe(false);
    await ask(page, "700");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveCount(2);
    // closed, another tweet: a new chat that explains it
    await panel(page).locator(".otd-grok-close").click();
    await ask(page, "100");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText(["Третий."]);
    expect(chats(asked)[2].body.responses).toHaveLength(1);

    await panel(page).locator(".otd-grok-new").click();
    await expect(panel(page).locator(".otd-grok-answer")).toHaveCount(0);
    await expect(panel(page).locator(".otd-grok-chip")).toHaveText(["Что сейчас обсуждают в X?", "Помоги написать пост"]);
});

test("with the panel open a tweet goes into the box, to ask about in one's own words", async ({ page }) => {
    const asked = await open(page, { replies: [[200, answer(word("Раз."))], [200, answer(word("Два."))], [200, answer(word("Три."))]] });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("привет");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Раз.");

    await ask(page, "100");
    const box = panel(page).locator(".otd-grok-attached");
    await expect(box.locator(".otd-grok-card-handle")).toHaveText("@alice");
    await expect(box.locator(".otd-grok-card-text")).toHaveText("Cats & dogs https://example.com/cats");
    await expect(box.locator(".otd-grok-card-image")).toHaveAttribute("src", "https://pbs.twimg.com/media/P.jpg:small");
    await expect(panel(page).locator(".otd-grok-chip")).toHaveText(["Объясни этот пост", "Проверь, правда ли это", "Какой тут контекст?", "Предложи ответ на пост"]);
    expect(chats(asked)).toHaveLength(1);
    // taken out again
    await box.locator(".otd-grok-drop").click();
    await expect(box).toBeHidden();

    await ask(page, "100");
    await panel(page).locator("textarea").fill("что за график?");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer").nth(1)).toHaveText("Два.");
    await expect(box).toBeHidden();
    // the same chat, the tweet with this question, and its card over it
    expect(chats(asked)[1].body.conversationId).toBe("555");
    expect(chats(asked)[1].body.responses[2].message).toMatch(/^что за график\?\n\nA post on X by @alice \(ALICE\)/);
    await expect(panel(page).locator(".otd-grok-turn").nth(1).locator(".otd-grok-mine .otd-grok-card")).toHaveAttribute("href", "https://x.com/alice/status/100");
    await expect(panel(page).locator(".otd-grok-turn").nth(1).locator(".otd-grok-question")).toHaveText("что за график?");

    // Enter with a tweet and nothing typed: the tweet alone, no words added
    await ask(page, "700");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer").nth(2)).toHaveText("Три.");
    expect(chats(asked)[2].body.responses.at(-1).message).toMatch(/^A post on X by @bob \(BOB\)[^]*\n\nThe post quotes:\nA post on X by @alice/);
    const sent = panel(page).locator(".otd-grok-turn").nth(2);
    await expect(sent.locator(".otd-grok-mine .otd-grok-card-handle")).toHaveText("@bob");
    await expect(sent.locator(".otd-grok-question")).toHaveCount(0);
});

test("G asks about the tweet under the pointer or the selected one, not while typing", async ({ page }) => {
    await open(page, { replies: [[200, answer(word("Про котов."))]] });
    await page.mouse.move(1000, 700);
    await page.keyboard.press("KeyG");
    expect(await page.$(".otd-grok-panel")).toBe(null);
    await page.hover('article[data-key="100"]');
    await page.keyboard.press("KeyG");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Про котов.");
    await expect(panel(page).locator(".otd-grok-card-handle")).toHaveText("@alice");
    // the letter didn't go into the box, and typed there it's a letter
    await expect(panel(page).locator("textarea")).toHaveValue("");
    await panel(page).locator("textarea").press("KeyG");
    await expect(panel(page).locator("textarea")).toHaveValue("g");
    await expect(panel(page).locator(".otd-grok-attached")).toBeHidden();

    // the one selected with TweetDeck's arrows, the pointer elsewhere; a Russian layout's key too
    await page.evaluate(() => {
        document.activeElement.blur();
        document.querySelector('article[data-key="700"]').classList.add("is-selected-tweet");
    });
    await page.mouse.move(600, 700);
    await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "п", code: "KeyG", bubbles: true, cancelable: true })));
    await expect(panel(page).locator(".otd-grok-attached .otd-grok-card-handle")).toHaveText("@bob");
});

test("the history: chats started here and x.com's, searched, opened and gone on with", async ({ page }) => {
    const day = 864e5, now = Date.now();
    const asked = await open(page, {
        replies: [[200, answer(word("Местный ответ."))], [200, answer(word("Дальше."))]],
        history: [200, chatList(
            { grokConversation: { rest_id: "555" }, title: "Про котов", created_at_ms: now - 1000 },
            { grokConversation: { rest_id: "900" }, title: "Рецепт борща", created_at_ms: now - 3 * day },
        )],
        items: { 900: [200, { data: { grok_conversation_items_by_rest_id: { items: [
            // the newest first, as X gives them
            { sender_type: "Agent", message: "Свёкла." },
            { sender_type: "User", message: "а главное?" },
            { sender_type: "Agent", message: "**Вари** долго." },
            { sender_type: "User", message: 'Объясни этот пост\n\nA post on X by @chef (Chef), 2026-12-19 09:00 UTC: https://x.com/chef/status/5\n"""\nБорщ!\n"""' },
            // sent alone, with nothing asked
            { sender_type: "Agent", message: "Понял." },
            { sender_type: "User", message: 'A post on X by @chef (Chef), 2026-12-19 08:00 UTC: https://x.com/chef/status/4\n"""\nЩи!\n"""' },
        ] } } }] },
    });
    await ask(page, "100");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Местный ответ.");
    await panel(page).locator(".otd-grok-new").click();

    await panel(page).locator(".otd-grok-past").click();
    await expect(panel(page).locator(".otd-grok-item-title")).toHaveText(["Про котов", "Рецепт борща"]);
    await expect(panel(page).locator(".otd-grok-day")).toHaveText(["Сегодня", "Раньше"]);
    await expect(panel(page).locator("textarea")).toBeHidden();
    // searched by what was asked and answered too
    await panel(page).locator(".otd-grok-search").fill("местный");
    await expect(panel(page).locator(".otd-grok-item-title")).toHaveText(["Про котов"]);
    await panel(page).locator(".otd-grok-search").fill("ничего такого");
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("Ничего не нашлось");
    await panel(page).locator(".otd-grok-search").fill("");

    // one started here: from what's kept, with the tweet's card
    await panel(page).locator(".otd-grok-item").first().click();
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Местный ответ.");
    await expect(panel(page).locator(".otd-grok-mine .otd-grok-card-handle")).toHaveText("@alice");
    expect(asked.filter(a => a.url.includes("ItemsByRestId"))).toHaveLength(0);

    // x.com's: asked for, the oldest first, the tweet back into a card
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-item", { hasText: "Рецепт борща" }).click();
    await expect(panel(page).locator(".otd-grok-question")).toHaveText(["Объясни этот пост", "а главное?"]);
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Понял.", "Вари долго.", "Свёкла."]);
    await expect(panel(page).locator(".otd-grok-mine .otd-grok-card-text")).toHaveText(["Щи!", "Борщ!"]);
    const items = asked.find(a => a.url.includes("ItemsByRestId"));
    expect(items.url).toContain("https://otd.test/i/api/graphql/LXb-pfaedDsQKHE_rCJhcQ/GrokConversationItemsByRestId?variables=");
    expect(new URL(items.url).searchParams.get("features")).toContain('"articles_preview_enabled":true');
    expect(items.headers["x-client-transaction-id"]).toBe("tid:GET:/i/api/graphql/LXb-pfaedDsQKHE_rCJhcQ/GrokConversationItemsByRestId");

    // gone on with, in that chat
    await panel(page).locator("textarea").fill("спасибо");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(3)).toHaveText("Дальше.");
    const next = chats(asked)[1].body;
    expect(next.conversationId).toBe("900");
    expect(next.responses.map(r => r.sender)).toEqual([1, 2, 1, 2, 1, 2, 1]);
    expect(next.responses[0].message).toMatch(/^A post on X by @chef/);
    expect(next.responses[3].message).toBe("**Вари** долго.");

    // kept over a reload
    const again = await page.context().newPage();
    await open(again, { history: [200, chatList()] });
    await again.click(".otd-grok-nav");
    await panel(again).locator(".otd-grok-past").click();
    await expect(panel(again).locator(".otd-grok-item-title")).toHaveText([/^Объясни|^@chef/, /^@alice: Cats & dogs/]);
});

test("a chat of x.com's that doesn't load says so and keeps what's typed", async ({ page }) => {
    await open(page, { history: [200, chatList({ grokConversation: { rest_id: "901" }, title: "Пропавший", created_at_ms: Date.now() })] });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-item").click();
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Этот чат не загрузился");
    await expect(panel(page).locator(".otd-grok-error a")).toHaveAttribute("href", "https://x.com/i/grok?conversation=901");
    await panel(page).locator("textarea").fill("не пропади");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator("textarea")).toHaveValue("не пропади");
    await expect(panel(page).locator(".otd-grok-send")).toBeDisabled();
});

test("x.com's list not there: the chats started here, a note and a line in the report", async ({ page }) => {
    await open(page, { history: [400, { errors: [{ message: "bad query" }] }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("Чаты с x.com не загрузились, показаны только начатые в TweeXDeck");
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "grok-history").map(e => e.text))).toEqual(["GrokHistory: HTTP 400, bad query"]);
    // Esc goes back to the chat, then closes
    await panel(page).locator(".otd-grok-search").press("Escape");
    await expect(panel(page).locator("textarea")).toBeVisible();
    await panel(page).locator("textarea").press("Escape");
    await expect(panel(page)).toBeHidden();
});

test("\"Grok\" in the left menu opens an empty chat beside the columns, Esc closes it and the shortcuts stay out", async ({ page }) => {
    const asked = await open(page, { replies: [[200, answer(word("Привет."))]] });
    await page.evaluate(() => {
        window.__keys = 0;
        document.addEventListener("keydown", () => window.__keys++);
    });
    await page.click(".otd-grok-nav");
    await expect(panel(page)).toBeVisible();
    // the columns make room for it
    expect(await page.evaluate(() => getComputedStyle(document.querySelector(".app-content")).right)).toBe("420px");
    await panel(page).locator("textarea").pressSequentially("nn привет");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Привет.");
    expect(chats(asked)[0].body.responses[0].message).toBe("nn привет");
    expect(await page.evaluate(() => window.__keys)).toBe(0);
    await panel(page).locator("textarea").press("Escape");
    await expect(panel(page)).toBeHidden();
});

test("what X refuses is said in the panel and in the report: the limit, a missing chat, a wrong request", async ({ page }) => {
    const asked = await open(page, { replies: [
        [429, { errors: [{ code: 88, message: "Rate limit exceeded" }] }, { "x-rate-limit-reset": "1798000000" }],
        // X says the request is wrong without a model: asked once more with one
        [400, { errors: [{ message: "model required" }] }], [200, answer(word("С моделью."))],
    ] });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("раз");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Лимит Grok на этом аккаунте исчерпан до");
    await expect(panel(page).locator(".otd-grok-error a")).toHaveAttribute("href", "https://x.com/i/grok");
    await panel(page).locator("textarea").fill("два");
    await panel(page).locator("textarea").press("Enter");
    // the question nothing came of is gone once the next is asked
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText(["С моделью."]);
    const bodies = chats(asked).map(a => a.body);
    expect(bodies.map(b => b.grokModelOptionId)).toEqual([undefined, undefined, "grok-3"]);
    // the unanswered question doesn't go on in the chat
    expect(bodies[2].responses).toHaveLength(1);

    const other = await page.context().newPage();
    await open(other, { create: [404, { errors: [{ message: "query not found" }] }] });
    await ask(other, "100");
    await expect(panel(other).locator(".otd-grok-error")).toContainText("X не начал чат с Grok (HTTP 404)");
    expect(await other.evaluate(() => window.__told.filter(e => e.kind === "grok").map(e => e.text))).toEqual(["no chat by the id it had: HTTP 404, query not found"]);
    // nothing came of it: asked again
    await panel(other).locator(".otd-grok-retry").click();
    await expect.poll(() => other.evaluate(() => window.__told.filter(e => e.kind === "grok").length)).toBe(2);
    await expect(panel(other).locator(".otd-grok-question")).toHaveCount(1);
});

test("an address not there: the next one is asked; an answer in an unknown shape names its fields", async ({ page }) => {
    // grok.x.com turns the request away saying nothing, api.x.com doesn't have it
    const asked = await open(page, { replies: [[403, "<html>Forbidden</html>"], [404, {}], [200, answer({ result: { answerText: "?", somethingNew: true } })]] });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-chip").first().click();
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Grok ничего не ответил");
    expect(chats(asked).map(a => a.url)).toEqual(["https://grok.otd.test/2/grok/add_response.json", "https://api.otd.test/2/grok/add_response.json", "https://otd.test/i/api/2/grok/add_response.json"]);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "grok").at(-1).text)).toBe("no words from otd.test, the answer's fields: answerText, somethingNew; tags: none");
});

test("Stop ends the answer where it is", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
        const real = window.fetch;
        window.fetch = (url, init) => {
            if(!String(url).includes("add_response")) return real(url, init);
            let push;
            const body = new ReadableStream({ start: controller => {
                push = text => controller.enqueue(new TextEncoder().encode(text));
                init.signal.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
                // one object in two chunks, the next not sent yet
                push('{"result":{"message":"Нача');
                setTimeout(() => push('ло, ","messageTag":"final"}}\n'), 50);
            } });
            return Promise.resolve(new Response(body, { status: 200 }));
        };
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("долго");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer p")).toHaveText("Начало,");
    await expect(panel(page).locator(".otd-grok-send")).toHaveText("Остановить");
    await panel(page).locator(".otd-grok-send").click();
    await expect(panel(page).locator(".otd-grok-note")).toHaveText("Остановлено");
    await expect(panel(page).locator(".otd-grok-send")).toHaveText("Отправить");
    expect(await panel(page).locator(".otd-grok-error").count()).toBe(0);
});

test("a connection lost mid-answer keeps what came and is in the report", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
        const real = window.fetch;
        window.fetch = (url, init) => {
            if(!String(url).includes("add_response")) return real(url, init);
            const body = new ReadableStream({ start: controller => {
                controller.enqueue(new TextEncoder().encode('{"result":{"message":"Половина","messageTag":"final"}}\n'));
                setTimeout(() => controller.error(new TypeError("network error")), 50);
            } });
            return Promise.resolve(new Response(body, { status: 200 }));
        };
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("обрыв");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Нет связи с Grok");
    await expect(panel(page).locator(".otd-grok-answer p")).toHaveText("Половина");
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "grok").at(-1).text)).toBe("failed after 8 characters: network error");
});

test("OTDgrokChat=0: no buttons", async ({ page }) => {
    await open(page, { storage: { OTDgrokChat: "0" } });
    await page.waitForTimeout(100);
    expect(await page.$$(".otd-grok-ask, .otd-grok-nav")).toHaveLength(0);
});

// grok-translate.js marks the texts it translates data-otd-grok: the chat took a click on one for "Ask Grok" and
// swallowed it, so a translated tweet didn't open by its text
test("a tweet's text the translation marked is the tweet's: a click opens it, G asks about the tweet", async ({ page }) => {
    await open(page, { replies: [[200, answer(word("ок"), { result: { isSoftStop: true } })]] });
    await page.evaluate(() => document.querySelectorAll(".js-tweet-text").forEach(text => { text.dataset.otdGrok = text.closest("article").dataset.key; }));
    const text = page.locator('article[data-key="100"] .js-tweet-text');
    await text.click({ position: { x: 5, y: 5 } });
    expect(await page.evaluate(() => window.__opened)).toBe(1);
    await expect(panel(page)).toHaveCount(0);
    await text.hover();
    await page.keyboard.press("KeyG");
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator(".otd-grok-question")).toHaveText("Объясни этот пост");
});

test("the model picked in the box goes with the question and is kept; Auto names none", async ({ page }) => {
    const asked = await open(page, { replies: [
        [200, answer(word("раз"), { result: { isSoftStop: true } })],
        [200, answer(word("два"), { result: { isSoftStop: true } })],
        // a model X doesn't know it answers with nothing
        [200, ""],
    ] });
    await ask(page, "100");
    const said = panel(page).locator(".otd-grok-answer");
    await expect(said).toHaveText("раз");
    const picker = panel(page).locator(".otd-grok-model");
    await expect(picker).toHaveValue("");
    await expect(picker.locator("option")).toHaveText(["Авто", "Grok 4", "Grok 3"]);

    await picker.selectOption("grok-4");
    await panel(page).locator("textarea").fill("ещё");
    await panel(page).locator("textarea").press("Enter");
    await expect(said.nth(1)).toHaveText("два");
    expect(await page.evaluate(() => localStorage.OTDgrokModel)).toBe("grok-4");

    await picker.selectOption("grok-3");
    await panel(page).locator("textarea").fill("и ещё");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-turn").nth(2)).toContainText("Grok 3 ничего не ответил, выберите другую модель");
    expect(chats(asked).map(a => a.body.grokModelOptionId)).toEqual([undefined, "grok-4", "grok-3"]);
});

test("the panel is made wider or narrower by its left edge, keeps the width, and the columns follow; a double click puts it back", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 800 });
    // the panel where it is at once, not sliding in under the pointer
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await page.click(".otd-grok-nav");
    const edge = page.locator(".otd-grok-edge");
    const widths = () => page.evaluate(() => [Math.round(document.querySelector(".otd-grok-panel").getBoundingClientRect().width), Math.round(innerWidth - document.querySelector(".app-content").getBoundingClientRect().right), localStorage.OTDgrokWidth || ""]);
    expect(await widths()).toEqual([420, 420, ""]);
    const drag = async x => {
        const box = await edge.boundingBox();
        await page.mouse.move(box.x + 3, 400);
        await page.mouse.down();
        await page.mouse.move(x, 400, { steps: 5 });
        await page.mouse.up();
    };
    await drag(700);
    expect(await widths()).toEqual([700, 700, "700"]);
    expect(await page.evaluate(() => document.documentElement.classList.contains("otd-grok-resizing"))).toBe(false);
    // no wider than leaves a column in sight, no narrower than can be read
    await drag(10);
    expect(await widths()).toEqual([1000, 1000, "1000"]);
    await drag(1390);
    expect(await widths()).toEqual([320, 320, "320"]);
    await edge.focus();
    await page.keyboard.press("ArrowLeft");
    expect(await widths()).toEqual([340, 340, "340"]);
    // a smaller window has the width it has room for, and the chosen one is kept
    await edge.dblclick();
    expect(await widths()).toEqual([420, 420, ""]);
    await drag(600);
    await page.setViewportSize({ width: 1100, height: 800 });
    expect(await widths()).toEqual([700, 700, "800"]);
});

test("a width kept from before is the panel's when it opens", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 800 });
    await open(page, { storage: { OTDgrokWidth: "600" } });
    await page.click(".otd-grok-nav");
    expect(Math.round((await panel(page).boundingBox()).width)).toBe(600);
});
