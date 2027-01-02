// Grok's chat (grok-chat.js) and its past chats (grok-history.js): "Ask Grok" under a tweet TweetDeck rendered, G and
// "Grok" in its left menu open the panel; X's grokAccountJwtQuery, grok.com's connection and its requests about past
// chats stubbed
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, addAccount } = require("./helpers");

test.use({ locale: "ru-RU", viewport: { width: 1100, height: 800 } });

// a key that says it ends in 2033
const KEY = `eyJhbGciOiJFUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: 2000000000 })).toString("base64url")}.sig`;
const account = (status = "OK") => [200, { data: { grok_account_jwt: status === "OK" ? { token: KEY, grok_user_id: "u-1", status } : { status } } }];
const CHAT = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const word = text => ({ channel: "CHANNEL_ASSISTANT_RESPONSE", text });
const header = text => ({ channel: "CHANNEL_ASSISTANT_NOTETAKER_HEADER", text });
// a picture's card, as a saved answer has it, and a chunk of it as it comes
const card = (imageUrl, extra) => JSON.stringify({ id: "c1", type: "render_edited_image", cardType: "generated_image_card", image_chunk: { imageUuid: "img-1", imageUrl, progress: 100, moderated: false, imageTitle: "Красный круг", ...extra } });
const drawing = (imageUrl, extra) => ({ raw: { card_attachment: { json_data: card(imageUrl, extra) } } });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGO4qa0NRAwQCgAj6gS9G2okigAAAABJRU5ErkJggg==", "base64");

// `replies`: what each question gets in turn: the chunks' texts, or { say, hold, drop, error, status, details }, or
// { refuse } for a connection turned away; `keys`: grokAccountJwtQuery's answers, the last one going on; `list`:
// grok.com's list of chats; `messages`: a chat's messages by its number; `deletions`: the statuses of its deletions
async function open(page, { storage, replies = [], keys = [account()], list = [200, { conversations: [] }], messages = {}, deletions = [] } = {}) {
    const asked = [], sockets = [];
    let chatsMade = 0;
    await page.routeWebSocket(/^wss:\/\/grok\.com\/ws\//, ws => {
        const socket = { url: ws.url(), session: null, question: null, cancelled: false };
        sockets.push(socket);
        if(replies[0]?.refuse) {
            replies.shift();
            return ws.close({ code: 1008 });
        }
        socket.say = event => ws.send(JSON.stringify({ session_id: "s-1", event }));
        socket.chunk = text => socket.say({ type: "response.chunk", chunk: { text, metadata: { phase_index: 0, step_id: 0 } } });
        socket.done = (status = "completed", details) => socket.say({ type: "response.done", response: { status, status_details: details } });
        ws.onMessage(raw => {
            const { session_id, event } = JSON.parse(raw);
            if(event.type === "session.create") {
                socket.session = event.session;
                ws.send(JSON.stringify({ event: { type: "conversation.live.updated" } }));
                socket.say({ type: "session.created", session: { model: event.session.model } });
            } else if(event.type === "response.create") {
                socket.sessionId = session_id;
                socket.question = event.item.content[0].text;
                const reply = replies.shift() || { error: { message: "no reply prepared" } };
                socket.say({ type: "conversation.attached", conversation: { id: socket.session.x_grok.conversation_id || CHAT(++chatsMade) } });
                if(reply.error) return socket.say({ type: "error", error: reply.error });
                for(const text of reply.say || reply) text.raw ? socket.say({ type: "response.chunk", chunk: text.raw }) : socket.chunk(text);
                if(reply.drop) return ws.close({ code: 1011 });
                if(!reply.hold) socket.done(reply.status, reply.details);
            } else if(event.type === "response.cancel") socket.cancelled = true;
        });
    });
    const handler = route => {
        const request = route.request();
        // TweetDeck's own requests to api.x.com aren't Grok's
        if(!/grok|app-chat/i.test(request.url())) return route.abort();
        const headers = {
            "access-control-allow-origin": "http://otd.test",
            "access-control-allow-credentials": "true",
            "access-control-allow-methods": "GET, POST, DELETE",
            "access-control-allow-headers": request.headers()["access-control-request-headers"] || "",
        };
        if(request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        const url = new URL(request.url());
        asked.push({ url: request.url(), method: request.method(), headers: request.headers(), body: JSON.parse(request.postData() || "null") });
        if(url.hostname === "assets.grok.com") return route.fulfill({ status: 200, headers, contentType: "image/png", body: PNG });
        const json = ([status, body]) => route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) });
        if(url.pathname.endsWith("/grokAccountJwtQuery")) return json(keys.length > 1 ? keys.shift() : keys[0]);
        if(url.pathname === "/rest/app-chat/conversations") return json(list);
        if(request.method() === "DELETE" && url.pathname.startsWith("/rest/app-chat/conversations/soft/")) {
            return route.fulfill({ status: deletions.shift() || 200, headers, body: "" });
        }
        const [, id, what] = url.pathname.match(/^\/rest\/app-chat\/conversations\/([^/]+)\/(response-node|load-responses)$/) || [];
        if(!messages[id]) return json([500, { message: "no such chat" }]);
        return json(what === "response-node" ? [200, { responseNodes: messages[id].map(({ responseId, sender, parentResponseId }) => ({ responseId, sender, parentResponseId })), inflightResponses: [] }]
            : [200, { responses: messages[id] }]);
    };
    await openPage(page, { storage, routes: { "https://api.otd.test/": handler, "https://grok.com/": handler, "https://assets.grok.com/": handler } });
    await page.evaluate(() => {
        window.solveChallenge = async (path, method) => `tid:${method}:${path}`;
        document.cookie = "ct0=csrf123";
        window.__told = [];
        // the protocols each connection was opened with
        window.__protocols = [];
        window.WebSocket = new Proxy(window.WebSocket, {
            construct(Real, args) {
                window.__protocols.push(args[1]);
                return Reflect.construct(Real, args);
            },
        });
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
    return { asked, sockets };
}
const ask = (page, id) => page.click(`article[data-key="${id}"] .otd-grok-ask a`);
const panel = page => page.locator(".otd-grok-panel");
const keysAsked = asked => asked.filter(a => a.url.includes("grokAccountJwtQuery"));
const reported = (page, kind = "grok") => page.evaluate(kind => window.__told.filter(e => e.kind === kind).map(e => e.text), kind);

test("\"Ask Grok\" under a tweet explains it at once: the tweet goes with the question, the answer as text", async ({ page }) => {
    const { asked, sockets } = await open(page, { replies: [[
        header("Thinking about your request"),
        word("**Коты** и собаки. <grok:render type=\"render_inline_citation\"><argument name=\"citation_id\">1</argument></grok:render>\n\n- один\n- [два](https://example.com/2)"),
        word("\n\n<img src=x onerror=window.__owned=1>"),
    ]] });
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
    // Grok's words are text, never markup, its citation marks are gone, and what it said it was doing isn't the answer
    await expect(said).toContainText("<img src=x onerror=window.__owned=1>");
    await expect(said).not.toContainText("grok:render");
    await expect(said).not.toContainText("Thinking about");
    expect(await said.locator("img").count()).toBe(0);
    expect(await page.evaluate(() => [window.__owned, window.__opened])).toEqual([undefined, 0]);

    // the key as X's web app asks it, then the connection opened with it
    const [key] = asked;
    expect(key.url).toBe("https://api.otd.test/graphql/DIW0leeI6-dvMzdOMJki4w/grokAccountJwtQuery?variables=%7B%7D");
    expect(key.headers).toMatchObject({ "x-csrf-token": "csrf123", "x-client-transaction-id": "tid:GET:/graphql/DIW0leeI6-dvMzdOMJki4w/grokAccountJwtQuery" });
    expect(key.headers.authorization).toMatch(/^Bearer /);
    expect(sockets.map(s => s.url)).toEqual(["wss://grok.com/ws/mgw/?uid=u-1"]);
    expect(await page.evaluate(() => window.__protocols)).toEqual([[`xai-x-user.${KEY}`]]);
    expect(sockets[0].session).toMatchObject({ model: "auto", x_grok: { use_chunk: true, disable_artifact: true } });
    expect(sockets[0].session.x_grok).not.toHaveProperty("conversation_id");
    expect(sockets[0].sessionId).toBe("s-1");
    expect(sockets[0].question).toBe('Объясни этот пост\n\nA post on X by @alice (ALICE), 2026-12-22 10:30 UTC: https://x.com/alice/status/100\n"""\nCats & dogs https://example.com/cats\n"""\n[With a photo; described as: a chart]');
    await expect.poll(async () => (await reported(page)).at(-1)).toMatch(/^answered in auto, \d+ characters$/);
    // neither the key nor the account's number is in the report
    expect(JSON.stringify(await page.evaluate(() => window.__told))).not.toMatch(/eyJ|u-1/);
});

const pictured = (path, extra) => [
    { responseId: "r1", sender: "human", message: "нарисуй круг", parentResponseId: "", createTime: "2027-01-01T10:00:00Z" },
    { responseId: "r2", sender: "assistant", message: "Готово.", parentResponseId: "r1", createTime: "2027-01-01T10:00:09Z", generatedImageUrls: [], cardAttachmentsJson: [card(path, extra)] },
];
const assets = asked => asked.filter(a => a.url.startsWith("https://assets.grok.com/"));

test("a picture Grok made shows in the answer, as grok.com saved it, fetched with the key", async ({ page }) => {
    const { asked } = await open(page, {
        replies: [[word("Готово."), drawing("users/u-1/generated/g-1-part-0/image.jpg", { progress: 40 })]],
        messages: { [CHAT(1)]: pictured("users/u-1/generated/g-1/image.jpg") },
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("нарисуй круг");
    await panel(page).locator("textarea").press("Enter");
    const image = panel(page).locator(".otd-grok-picture img");
    await expect(image).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(2);
    await expect(panel(page).locator(".otd-grok-picture")).toHaveAttribute("title", "Красный круг");
    await expect(panel(page).locator(".otd-grok-picture")).toHaveAttribute("href", /^blob:/);
    await expect(panel(page).locator(".otd-grok-note")).toHaveText("");
    expect(assets(asked).map(a => [a.url, a.headers.authorization])).toEqual([["https://assets.grok.com/users/u-1/generated/g-1/image.jpg", `Bearer ${KEY}`]]);
    expect(await reported(page)).toContain("answered in auto, 7 characters, pictures: 1; chunks: card_attachment");
    // kept with the chat
    expect(await page.evaluate(() => JSON.parse(localStorage.OTDgrokChats)[0].turns[0].pictures)).toEqual([{ path: "users/u-1/generated/g-1/image.jpg", title: "Красный круг" }]);
});

test("without the saved answer the picture is the one that came; a hidden one is said to be on x.com; only grok.com's are fetched", async ({ page }) => {
    const { asked } = await open(page, { replies: [
        [word("Вот."), drawing("users/u-1/generated/g-2/image.jpg")],
        [drawing("https://evil.example/users/u-1/generated/g-3/image.jpg"), { raw: { tool_result: { image_gen: {} } } }],
        [word("Нельзя."), drawing("users/u-1/generated/g-4/image.jpg", { moderated: true }), { raw: { tool_result: { image_gen: {} } } }],
    ] });
    await page.click(".otd-grok-nav");
    const say = async text => {
        await panel(page).locator("textarea").fill(text);
        await panel(page).locator("textarea").press("Enter");
    };
    await say("раз");
    await expect(panel(page).locator(".otd-grok-picture img")).toHaveAttribute("src", /^blob:/);
    await say("два");
    await expect(panel(page).locator(".otd-grok-note").nth(1)).toHaveText("Grok сделал картинку, она в этом чате на x.com");
    await say("три");
    await expect(panel(page).locator(".otd-grok-note").nth(2)).toHaveText("Grok сделал картинку, она в этом чате на x.com");
    await expect(panel(page).locator(".otd-grok-picture")).toHaveCount(1);
    expect(assets(asked).map(a => a.url)).toEqual(["https://assets.grok.com/users/u-1/generated/g-2/image.jpg"]);
});

test("a chat kept from before its pictures were: opened as grok.com has it, its tweet's card as kept", async ({ page }) => {
    const post = { id: "100", screenName: "alice", name: "ALICE", url: "https://x.com/alice/status/100", text: "Cats", avatar: "", image: "" };
    await open(page, {
        storage: { OTDgrokChats: JSON.stringify([{ id: CHAT(5), at: Date.now(), turns: [{ question: "нарисуй круг", message: "нарисуй круг", post, answer: "Готово." }] }]) },
        messages: { [CHAT(5)]: pictured("users/u-1/generated/g-5/image.jpg") },
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-item").click();
    await expect(panel(page).locator(".otd-grok-picture img")).toHaveAttribute("src", /^blob:/);
    await expect(panel(page).locator(".otd-grok-card-handle")).toHaveText("@alice");
});

test("while Grok thinks, what it says it's doing shows in place of the answer", async ({ page }) => {
    const { sockets } = await open(page, { replies: [{ say: [header("Thinking about your request"), header("Calculating five-digit numbers")], hold: true }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("сколько?");
    await panel(page).locator("textarea").press("Enter");
    const note = panel(page).locator(".otd-grok-note");
    await expect(note).toHaveText("Calculating five-digit numbers");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText("");
    sockets[0].chunk(word("71"));
    sockets[0].chunk(word("4"));
    sockets[0].done();
    await expect(panel(page).locator(".otd-grok-words")).toHaveText("714");
    await expect(note).toBeHidden();
    await expect(panel(page).locator(".otd-grok-send")).toHaveText("Отправить");
});

test("a table of Grok's is a table, and a long answer is left at its start", async ({ page }) => {
    const long = ["| Name | Count |", "|---|:---:|", "| **cats** | 2 |", "", ...Array.from({ length: 60 }, (_, i) => `Line ${i}.\n`)].join("\n");
    await open(page, { replies: [[word(long)]] });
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
    const { asked, sockets } = await open(page, { replies: [[word("Первый.")], [word("Второй.")], [word("Третий.")]] });
    await ask(page, "700");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Первый.");
    // the quoted tweet goes with the one asked about
    expect(sockets[0].question).toContain('The post quotes:\nA post on X by @alice (ALICE), 2026-12-22 10:30 UTC: https://x.com/alice/status/650\n"""\nthe quoted one\n"""');

    await panel(page).locator("textarea").fill("а почему?");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer").nth(1)).toHaveText("Второй.");
    // grok.com has the chat: its number and the new question alone
    expect(sockets[1].session.x_grok.conversation_id).toBe(CHAT(1));
    expect(sockets[1].question).toBe("а почему?");
    // one key does for both
    expect(keysAsked(asked)).toHaveLength(1);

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
    expect(sockets[2].session.x_grok).not.toHaveProperty("conversation_id");

    await panel(page).locator(".otd-grok-new").click();
    await expect(panel(page).locator(".otd-grok-answer")).toHaveCount(0);
    await expect(panel(page).locator(".otd-grok-chip")).toHaveText(["Что сейчас обсуждают в X?", "Помоги написать пост"]);
});

test("with the panel open a tweet goes into the box, to ask about in one's own words", async ({ page }) => {
    const { sockets } = await open(page, { replies: [[word("Раз.")], [word("Два.")], [word("Три.")]] });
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
    expect(sockets).toHaveLength(1);
    // taken out again
    await box.locator(".otd-grok-drop").click();
    await expect(box).toBeHidden();

    await ask(page, "100");
    await panel(page).locator("textarea").fill("что за график?");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer").nth(1)).toHaveText("Два.");
    await expect(box).toBeHidden();
    // the same chat, the tweet with this question, and its card over it
    expect(sockets[1].session.x_grok.conversation_id).toBe(CHAT(1));
    expect(sockets[1].question).toMatch(/^что за график\?\n\nA post on X by @alice \(ALICE\)/);
    await expect(panel(page).locator(".otd-grok-turn").nth(1).locator(".otd-grok-mine .otd-grok-card")).toHaveAttribute("href", "https://x.com/alice/status/100");
    await expect(panel(page).locator(".otd-grok-turn").nth(1).locator(".otd-grok-question")).toHaveText("что за график?");

    // Enter with a tweet and nothing typed: the tweet alone, no words added
    await ask(page, "700");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer").nth(2)).toHaveText("Три.");
    expect(sockets[2].question).toMatch(/^A post on X by @bob \(BOB\)[^]*\n\nThe post quotes:\nA post on X by @alice/);
    const sent = panel(page).locator(".otd-grok-turn").nth(2);
    await expect(sent.locator(".otd-grok-mine .otd-grok-card-handle")).toHaveText("@bob");
    await expect(sent.locator(".otd-grok-question")).toHaveCount(0);
});

test("the chat the tweet in the box goes to is chosen; pinned, it gets every tweet from then on", async ({ page }) => {
    const { asked, sockets } = await open(page, {
        replies: [[word("Раз.")], [word("Черновик.")], [word("Ещё черновик.")], [word("Объяснение.")]],
        list: [200, { conversations: [{ conversationId: CHAT(900), title: "Готовит ответы", modifyTime: new Date(Date.now() - 864e5).toISOString() }] }],
        messages: { [CHAT(900)]: [
            { responseId: "r1", sender: "human", message: "Готовь ответы на посты", parentResponseId: "", createTime: "2026-12-30T10:00:00Z" },
            { responseId: "r2", sender: "assistant", message: "Хорошо.", parentResponseId: "r1", createTime: "2026-12-30T10:00:05Z" },
        ] },
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("раз");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Раз.");
    // no tweet in the box, nothing to choose
    await expect(panel(page).locator(".otd-grok-target")).toBeHidden();

    await ask(page, "100");
    const to = panel(page).locator(".otd-grok-to");
    await expect(to.locator("option")).toHaveText(["Новый чат", "раз", "Готовит ответы"]);
    await expect(to).toHaveValue(CHAT(1));
    await to.selectOption(CHAT(900));
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Хорошо."]);
    await expect(panel(page).locator(".otd-grok-attached .otd-grok-card-handle")).toHaveText("@alice");
    const pin = panel(page).locator(".otd-grok-pin");
    await expect(pin).toHaveAttribute("aria-pressed", "false");
    await pin.click();
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(1)).toHaveText("Черновик.");
    expect(sockets[1].session.x_grok.conversation_id).toBe(CHAT(900));
    expect(sockets[1].question).toMatch(/^A post on X by @alice/);

    // from another chat, the panel closed: the pinned one with the tweet in its box, nothing sent till Enter
    await panel(page).locator(".otd-grok-new").click();
    await panel(page).locator(".otd-grok-close").click();
    await ask(page, "700");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Хорошо.", "Черновик."]);
    await expect(panel(page).locator(".otd-grok-attached .otd-grok-card-handle")).toHaveText("@bob");
    expect(sockets).toHaveLength(2);
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(2)).toHaveText("Ещё черновик.");
    expect(sockets[2].session.x_grok.conversation_id).toBe(CHAT(900));
    // the list was asked for once
    expect(asked.filter(a => new URL(a.url).pathname === "/rest/app-chat/conversations")).toHaveLength(1);

    // unpinned: as before, a new chat explains it at once
    await ask(page, "100");
    await pin.click();
    await expect(pin).toHaveAttribute("aria-pressed", "false");
    await panel(page).locator(".otd-grok-drop").click();
    await panel(page).locator(".otd-grok-new").click();
    await panel(page).locator(".otd-grok-close").click();
    await ask(page, "100");
    await expect(panel(page).locator(".otd-grok-question")).toHaveText("Объясни этот пост");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Объяснение."]);
});

test("a pinned chat grok.com hasn't: the pin moves to the chat it goes on in, and the next tweet goes there too", async ({ page }) => {
    // a chat of the Grok before 5.39.0, kept in the browser only
    const before = "1876543210987654321", rules = `Ты - редактор. ${"Правило. ".repeat(300)}Конец правил.`;
    const { sockets } = await open(page, {
        storage: {
            OTDgrokChats: JSON.stringify([{ id: before, at: Date.now() - 1000, turns: [{ question: "Ты - редактор", message: rules, post: null, answer: "Хорошо.", pictures: [] }] }]),
            OTDgrokPin: JSON.stringify({ id: before, title: "Ты - редактор" }),
        },
        replies: [{ error: { message: "boom" } }, [word("Раз.")], [word("Два.")]],
    });
    const kept = () => page.evaluate(() => [JSON.parse(localStorage.OTDgrokPin).id, JSON.parse(localStorage.OTDgrokChats).map(c => c.id)]);
    await ask(page, "100");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Хорошо."]);
    await panel(page).locator("textarea").press("Enter");
    // nothing came of it: the chat and the pin are as they were, what was said goes along again
    await expect(panel(page).locator(".otd-grok-error")).toBeVisible();
    expect(await kept()).toEqual([before, [before]]);
    await panel(page).locator(".otd-grok-retry").click();
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Хорошо.", "Раз."]);
    // how it began goes whole
    expect(sockets[1].question).toContain(`Earlier in this chat:\nMe: ${rules}\nGrok: Хорошо.\n\nNow: `);
    expect(await kept()).toEqual([CHAT(2), [CHAT(2)]]);

    await panel(page).locator(".otd-grok-close").click();
    await ask(page, "700");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Хорошо.", "Раз."]);
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(2)).toHaveText("Два.");
    expect(sockets[2].session.x_grok.conversation_id).toBe(CHAT(2));
    expect(sockets[2].question).toMatch(/^A post on X by @bob/);
    expect(await reported(page)).toContain("a chat grok.com hasn't went on in a new one there");
});

test("G asks about the tweet under the pointer or the selected one, not while typing", async ({ page }) => {
    await open(page, { replies: [[word("Про котов.")]] });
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

test("the history: chats started here and grok.com's, searched, opened and gone on with", async ({ page }) => {
    const day = 864e5, now = Date.now();
    const time = at => new Date(at).toISOString();
    const message = (n, sender, text, parent) => ({ responseId: `r${n}`, sender, message: text, parentResponseId: parent ? `r${parent}` : "", createTime: time(now - 3 * day + n * 1000) });
    const { asked, sockets } = await open(page, {
        replies: [[word("Местный ответ.")], [word("Дальше.")]],
        list: [200, { conversations: [
            { conversationId: CHAT(1), title: "Про котов", createTime: time(now - 2000), modifyTime: time(now - 1000) },
            { conversationId: CHAT(900), title: "Рецепт борща", createTime: time(now - 3 * day), modifyTime: time(now - 3 * day) },
            { conversationId: CHAT(7), title: "временный", modifyTime: time(now), temporary: true },
        ] }],
        messages: { [CHAT(900)]: [
            message(7, "assistant", "Свёкла.", 6),
            // sent alone, with nothing asked
            message(1, "human", 'A post on X by @chef (Chef), 2026-12-19 08:00 UTC: https://x.com/chef/status/4\n"""\nЩи!\n"""'),
            message(2, "assistant", "Понял.", 1),
            message(3, "human", 'Объясни этот пост\n\nA post on X by @chef (Chef), 2026-12-19 09:00 UTC: https://x.com/chef/status/5\n"""\nБорщ!\n"""', 2),
            // answered again: the later answer is the chat's
            message(4, "assistant", "Вари плохо.", 3),
            message(5, "assistant", "**Вари** долго.", 3),
            // one carried over from a chat grok.com didn't have
            message(6, "human", "Earlier in this chat:\nMe: раз\nGrok: два\n\nNow: а главное?", 5),
        ] },
    });
    await ask(page, "100");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Местный ответ.");
    await panel(page).locator(".otd-grok-new").click();

    await panel(page).locator(".otd-grok-past").click();
    await expect(panel(page).locator(".otd-grok-item-title")).toHaveText(["Про котов", "Рецепт борща"]);
    await expect(panel(page).locator(".otd-grok-day")).toHaveText(["Сегодня", "Раньше"]);
    await expect(panel(page).locator("textarea")).toBeHidden();
    const listed = asked.find(a => new URL(a.url).pathname === "/rest/app-chat/conversations");
    expect(listed.headers).toMatchObject({ authorization: `Bearer ${KEY}`, "x-xai-token-auth": "x-user" });
    expect(listed.headers["x-xai-request-id"]).toBeTruthy();
    expect(listed.headers).not.toHaveProperty("cookie");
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
    expect(asked.filter(a => a.url.includes("load-responses"))).toHaveLength(0);

    // grok.com's: asked for, the oldest first, the tweet back into a card
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-item", { hasText: "Рецепт борща" }).click();
    await expect(panel(page).locator(".otd-grok-question")).toHaveText(["Объясни этот пост", "а главное?"]);
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Понял.", "Вари долго.", "Свёкла."]);
    await expect(panel(page).locator(".otd-grok-mine .otd-grok-card-text")).toHaveText(["Щи!", "Борщ!"]);
    expect(asked.find(a => a.url.includes("response-node")).url).toBe(`https://grok.com/rest/app-chat/conversations/${CHAT(900)}/response-node?includeThreads=true`);
    expect(asked.find(a => a.url.includes("load-responses")).body.responseIds).toHaveLength(7);

    // gone on with, in that chat
    await panel(page).locator("textarea").fill("спасибо");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(3)).toHaveText("Дальше.");
    expect(sockets[1].session.x_grok.conversation_id).toBe(CHAT(900));
    expect(sockets[1].question).toBe("спасибо");

    // kept over a reload
    const again = await page.context().newPage();
    await open(again);
    await again.click(".otd-grok-nav");
    await panel(again).locator(".otd-grok-past").click();
    await expect(panel(again).locator(".otd-grok-item-title")).toHaveText([/^Объясни|^@chef/, /^@alice: Cats & dogs/]);
});

const deletions = asked => asked.filter(a => a.method === "DELETE").map(a => new URL(a.url).pathname);
const titles = page => panel(page).locator(".otd-grok-item-title");
const trashOf = (page, title) => panel(page).locator(".otd-grok-row", { hasText: title }).locator(".otd-grok-delete");
const turnsOf = question => [{ question, message: question, post: null, answer: "Ответ.", pictures: [] }];

test("a chat is deleted from the history after a second click, on grok.com too", async ({ page }) => {
    const at = Date.now() - 1000;
    const { asked } = await open(page, {
        storage: {
            OTDgrokChats: JSON.stringify([{ id: CHAT(901), at, turns: turnsOf("Про котов") }, { id: "555", at: at - 1000, turns: turnsOf("Старый чат") }]),
            OTDgrokPin: JSON.stringify({ id: CHAT(901), title: "Про котов" }),
        },
        list: [200, { conversations: [{ conversationId: CHAT(900), title: "Рецепт борща", modifyTime: "2026-01-02T00:00:00Z" },
            { conversationId: CHAT(901), title: "Про котов", modifyTime: "2026-01-03T00:00:00Z" }] }],
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await expect(titles(page)).toHaveText(["Про котов", "Старый чат", "Рецепт борща"]);

    // asks first; let go when the pointer leaves, and a double click isn't a yes
    const soup = trashOf(page, "Рецепт борща");
    await soup.click();
    await expect(soup).toHaveText("Удалить?");
    await panel(page).locator(".otd-grok-search").hover();
    await expect(soup).toHaveText("");
    await soup.dblclick();
    await expect(soup).toHaveText("Удалить?");
    expect(deletions(asked)).toEqual([]);

    await soup.click();
    await expect(titles(page)).toHaveText(["Про котов", "Старый чат"]);
    await expect(panel(page).locator(".otd-grok-day")).toHaveText(["Сегодня"]);
    expect(deletions(asked)).toEqual([`/rest/app-chat/conversations/soft/${CHAT(900)}`]);
    expect(asked.find(a => a.method === "DELETE").headers).toMatchObject({ authorization: `Bearer ${KEY}`, "x-xai-token-auth": "x-user" });

    // the pinned one is let go of with it
    const cats = trashOf(page, "Про котов");
    await cats.click();
    await cats.click();
    await expect(titles(page)).toHaveText(["Старый чат"]);
    expect(await page.evaluate(() => localStorage.OTDgrokPin)).toBeUndefined();

    // one grok.com hasn't is only kept here: nothing is asked of it
    const old = trashOf(page, "Старый чат");
    await old.click();
    await old.click();
    await expect(titles(page)).toHaveCount(0);
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("Здесь появятся ваши чаты с Grok");
    expect(deletions(asked)).toHaveLength(2);
    expect(await page.evaluate(() => localStorage.OTDgrokChats)).toBe("[]");

    // opened again, grok.com's old list doesn't bring them back
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-past").click();
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("Здесь появятся ваши чаты с Grok");
    await expect(titles(page)).toHaveCount(0);
});

test("a chat grok.com doesn't delete stays, with a note and a line in the report; one already gone there goes", async ({ page }) => {
    const at = Date.now() - 1000;
    await open(page, {
        storage: { OTDgrokChats: JSON.stringify([{ id: CHAT(901), at, turns: turnsOf("Про котов") }, { id: CHAT(902), at: at - 1000, turns: turnsOf("Уже удалён") }]) },
        list: [200, { conversations: [{ conversationId: CHAT(901), title: "Про котов", modifyTime: "2026-01-03T00:00:00Z" }] }],
        deletions: [404, 404],
    });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await expect(titles(page)).toHaveText(["Про котов", "Уже удалён"]);
    // listed, yet not found: not taken for deleted
    await trashOf(page, "Про котов").click();
    await trashOf(page, "Про котов").click();
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("Не получилось удалить чат");
    await expect(titles(page)).toHaveText(["Про котов", "Уже удалён"]);
    expect(await reported(page, "grok-history")).toContain("HTTP 404 from /rest/app-chat/conversations/soft/{id}");
    // not listed and not found
    await trashOf(page, "Уже удалён").click();
    await trashOf(page, "Уже удалён").click();
    await expect(titles(page)).toHaveText(["Про котов"]);
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("");
});

test("the chat in the panel deleted while it answers: stopped, and not kept again", async ({ page }) => {
    const { sockets, asked } = await open(page, { replies: [[word("Раз.")], { say: [word("Начало")], hold: true }] });
    await ask(page, "100");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Раз."]);
    await panel(page).locator("textarea").fill("ещё");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words")).toHaveText(["Раз.", "Начало"]);
    await panel(page).locator(".otd-grok-past").click();
    const only = panel(page).locator(".otd-grok-row .otd-grok-delete");
    await only.click();
    await only.click();
    await expect(titles(page)).toHaveCount(0);
    await expect.poll(() => sockets[1].cancelled).toBe(true);
    expect(deletions(asked)).toEqual([`/rest/app-chat/conversations/soft/${CHAT(1)}`]);
    await panel(page).locator(".otd-grok-past").click();
    await expect(panel(page).locator(".otd-grok-words")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.OTDgrokChats)).toBe("[]");
});

test("a chat from before, which grok.com hasn't, goes on in a new one with what was said", async ({ page }) => {
    const kept = [{ id: "555", at: Date.now() - 1000, turns: [{ question: "кто ты?", message: "кто ты?", post: null, answer: "Grok." }] }];
    const { sockets } = await open(page, { storage: { OTDgrokChats: JSON.stringify(kept) }, replies: [[word("Помню.")], [word("Да.")]] });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-item").click();
    await panel(page).locator("textarea").fill("помнишь?");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(1)).toHaveText("Помню.");
    await expect(panel(page).locator(".otd-grok-question").nth(1)).toHaveText("помнишь?");
    expect(sockets[0].session.x_grok).not.toHaveProperty("conversation_id");
    expect(sockets[0].question).toBe("Earlier in this chat:\nMe: кто ты?\nGrok: Grok.\n\nNow: помнишь?");

    await panel(page).locator("textarea").fill("точно?");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-words").nth(2)).toHaveText("Да.");
    expect(sockets[1].session.x_grok.conversation_id).toBe(CHAT(1));
    expect(sockets[1].question).toBe("точно?");
});

test("a chat of grok.com's that doesn't load says so and keeps what's typed", async ({ page }) => {
    await open(page, { list: [200, { conversations: [{ conversationId: CHAT(901), title: "Пропавший", modifyTime: new Date().toISOString() }] }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await panel(page).locator(".otd-grok-item").click();
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Этот чат не загрузился");
    await expect(panel(page).locator(".otd-grok-error a")).toHaveAttribute("href", `https://x.com/i/grok?conversation=${CHAT(901)}`);
    await panel(page).locator("textarea").fill("не пропади");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator("textarea")).toHaveValue("не пропади");
    await expect(panel(page).locator(".otd-grok-send")).toBeDisabled();
    expect(await reported(page, "grok-history")).toContain("HTTP 500 from /rest/app-chat/conversations/{id}/response-node: no such chat");
});

test("grok.com's list not there: the chats started here, a note and a line in the report", async ({ page }) => {
    await open(page, { list: [400, { message: "bad query" }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator(".otd-grok-past").click();
    await expect(panel(page).locator(".otd-grok-list-note")).toHaveText("Чаты Grok не загрузились, показаны только начатые в TweeXDeck");
    expect(await reported(page, "grok-history")).toEqual(["HTTP 400 from /rest/app-chat/conversations: bad query"]);
    // Esc goes back to the chat, then closes
    await panel(page).locator(".otd-grok-search").press("Escape");
    await expect(panel(page).locator("textarea")).toBeVisible();
    await panel(page).locator("textarea").press("Escape");
    await expect(panel(page)).toBeHidden();
});

test("\"Grok\" in the left menu opens an empty chat beside the columns, Esc closes it and the shortcuts stay out", async ({ page }) => {
    const { sockets } = await open(page, { replies: [[word("Привет.")]] });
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
    expect(sockets[0].question).toBe("nn привет");
    expect(await page.evaluate(() => window.__keys)).toBe(0);
    await panel(page).locator("textarea").press("Escape");
    await expect(panel(page)).toBeHidden();
});

test("the mode is picked in the box, goes with the question and is kept", async ({ page }) => {
    const { sockets } = await open(page, { replies: [[word("раз")], [word("два")], [word("три")]] });
    await page.click(".otd-grok-nav");
    const modes = panel(page).locator(".otd-grok-mode");
    await expect(modes.locator("option")).toHaveText(["Авто", "Быстрый", "Эксперт"]);
    await expect(modes).toHaveValue("auto");
    const say = async (text, turn) => {
        await panel(page).locator("textarea").fill(text);
        await panel(page).locator("textarea").press("Enter");
        await expect(panel(page).locator(".otd-grok-words").nth(turn)).toHaveText(text);
    };
    await say("раз", 0);
    await modes.selectOption("expert");
    await say("два", 1);
    await modes.selectOption("fast");
    await say("три", 2);
    // in one chat, each question in its mode
    expect(sockets.map(s => s.session.model)).toEqual(["auto", "expert", "fast"]);
    expect(sockets[2].session.x_grok.conversation_id).toBe(CHAT(1));
    expect(await page.evaluate(() => localStorage.OTDgrokMode)).toBe("fast");

    const again = await page.context().newPage();
    await open(again, { storage: { OTDgrokMode: "expert" } });
    await again.click(".otd-grok-nav");
    await expect(panel(again).locator(".otd-grok-mode")).toHaveValue("expert");
});

test("what's refused is said in the panel and in the report: no Grok on the account, the limit, grok.com's error", async ({ page }) => {
    const { asked, sockets } = await open(page, { keys: [account("NOT_LINKED"), [403, { errors: [{ message: "Forbidden" }] }], account()], replies: [
        { error: { code: "rate_limit_exceeded", message: "Too many requests" } },
        { error: { code: "server_error", message: "Something broke" } },
        { say: [], status: "failed", details: { error: { message: "Gave up" } } },
        [],
        [word("Ответ.")],
    ] });
    await page.click(".otd-grok-nav");
    const error = panel(page).locator(".otd-grok-error");
    const say = async text => {
        await panel(page).locator("textarea").fill(text);
        await panel(page).locator("textarea").press("Enter");
    };
    await say("раз");
    await expect(error).toContainText("Grok для этого аккаунта ещё не подключён");
    await expect(error.locator("a")).toHaveAttribute("href", "https://x.com/i/grok");
    // nothing came of it: asked again
    await panel(page).locator(".otd-grok-retry").click();
    await expect(error).toContainText("X не пускает к Grok (HTTP 403)");
    expect(sockets).toHaveLength(0);
    await panel(page).locator(".otd-grok-retry").click();
    await expect(error).toContainText("Лимит Grok на этом аккаунте исчерпан");
    await say("два");
    // the question nothing came of is gone once the next is asked
    await expect(error).toHaveText(/^Grok не ответил: Something broke/);
    await expect(panel(page).locator(".otd-grok-question")).toHaveText(["два"]);
    await say("три");
    await expect(error).toHaveText(/^Grok не ответил: Gave up/);
    await say("четыре");
    await expect(error).toContainText("Grok ничего не ответил");
    await say("пять");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText(["Ответ."]);
    expect(keysAsked(asked)).toHaveLength(3);
    expect(await reported(page)).toEqual([
        "no key: NOT_LINKED",
        "no key: HTTP 403, Forbidden",
        "failed in auto after 0 characters: rate_limit_exceeded, Too many requests",
        "failed in auto after 0 characters: server_error, Something broke",
        "failed in auto after 0 characters: Gave up",
        expect.stringMatching(/^no words in auto, channels: none; events: /),
        "answered in auto, 6 characters",
    ]);
});

test("a connection turned away is tried once more with a new key", async ({ page }) => {
    const { asked, sockets } = await open(page, { replies: [{ refuse: true }, [word("Вот.")], { refuse: true }, { refuse: true }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("раз");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer")).toHaveText("Вот.");
    expect([sockets.length, keysAsked(asked).length]).toEqual([2, 2]);
    await panel(page).locator("textarea").fill("два");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Нет связи с Grok");
    expect(sockets).toHaveLength(4);
});

test("Stop ends the answer where it is and tells grok.com", async ({ page }) => {
    const { sockets } = await open(page, { replies: [{ say: [word("Начало, ")], hold: true }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("долго");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-answer p")).toHaveText("Начало,");
    await expect(panel(page).locator(".otd-grok-send")).toHaveText("Остановить");
    await panel(page).locator(".otd-grok-send").click();
    await expect(panel(page).locator(".otd-grok-note")).toHaveText("Остановлено");
    await expect(panel(page).locator(".otd-grok-send")).toHaveText("Отправить");
    expect(await panel(page).locator(".otd-grok-error").count()).toBe(0);
    await expect.poll(() => sockets[0].cancelled).toBe(true);
});

test("a connection lost mid-answer keeps what came and is in the report", async ({ page }) => {
    await open(page, { replies: [{ say: [word("Половина")], drop: true }] });
    await page.click(".otd-grok-nav");
    await panel(page).locator("textarea").fill("обрыв");
    await panel(page).locator("textarea").press("Enter");
    await expect(panel(page).locator(".otd-grok-error")).toContainText("Нет связи с Grok");
    await expect(panel(page).locator(".otd-grok-answer p")).toHaveText("Половина");
    expect((await reported(page)).at(-1)).toBe("failed in auto after 8 characters: the connection closed (1011)");
});

test("OTDgrokChat=0: no buttons", async ({ page }) => {
    await open(page, { storage: { OTDgrokChat: "0" } });
    await page.waitForTimeout(100);
    expect(await page.$$(".otd-grok-ask, .otd-grok-nav")).toHaveLength(0);
});

// grok-translate.js marks the texts it translates data-otd-grok: the chat took a click on one for "Ask Grok" and
// swallowed it, so a translated tweet didn't open by its text
test("a tweet's text the translation marked is the tweet's: a click opens it, G asks about the tweet", async ({ page }) => {
    await open(page, { replies: [[word("ок")]] });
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
