// Threads in the new post box (thread.js): TweetDeck's own composer in its drawer, its own sending and upload, and
// interception.js on top, with X answering CreateTweet here. Each post a reply to the one before; a post that doesn't
// go stops the thread; nothing goes twice; a single post goes as it did.
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addAccount, addScripts, read } = require("./helpers");

test.use({ locale: "ru-RU", viewport: { width: 1000, height: 800 } });

const CORS = { "access-control-allow-origin": "http://otd.test", "access-control-allow-credentials": "true" };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const tweet = (id, text) => ({
    __typename: "Tweet", rest_id: id,
    core: { user_results: { result: { __typename: "User", rest_id: "1", core: { name: "Dezeter", screen_name: "me", created_at: "Wed May 03 18:30:51 +0000 2023" }, legacy: {} } } },
    legacy: { id_str: id, full_text: text.slice(0, 270), created_at: "Thu Oct 30 10:00:00 +0000 2026", user_id_str: "1", conversation_id_str: id, entities: { hashtags: [], symbols: [], urls: [], user_mentions: [] } },
});
const REFUSED = { status: 200, body: { errors: [{ code: 187, message: "Authorization: Status is a duplicate. (187)" }], data: {} } };

let errors = [];
test.afterEach(() => expect(errors).toEqual([]));

// answer(n, variables): for the n-th post X gets, { status, body }, "lost", "hang", or a promise of one; none is X
// taking it, with id 900 + n. `sent` is what X got: the operation and its variables. A file uploaded gets the next id
// from 7; badUpload(n) has X refuse the n-th.
async function open(page, { answer, storage, badUpload } = {}) {
    let uploads = 0;
    const sent = [];
    errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await openPage(page, { storage, routes: {
        "https://otd.test/": async route => {
            const url = new URL(route.request().url());
            if(!url.pathname.startsWith("/i/api/graphql/")) return route.fulfill({ contentType: "text/html", headers: CORS, body: "<html></html>" });
            const { variables } = route.request().postDataJSON();
            const op = url.pathname.split("/").pop();
            sent.push({ op, ...variables });
            const n = sent.length;
            const reply = await answer?.(n, variables);
            if(reply === "hang") return;
            if(reply === "lost") return route.abort();
            const result = tweet(String(900 + n), variables.tweet_text);
            const body = reply?.body || { data: { [op === "CreateTweet" ? "create_tweet" : "notetweet_create"]: { tweet_results: { result } } } };
            return route.fulfill({ status: reply?.status || 200, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
        },
        "https://upload.otd.test/": route => {
            const request = route.request();
            const headers = { ...CORS, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": request.headers()["access-control-request-headers"] || "" };
            if(request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
            const url = new URL(request.url());
            const command = url.searchParams.get("command");
            if(command === "APPEND") return route.fulfill({ status: 204, headers, body: "" });
            if(command === "INIT" && badUpload?.(uploads + 1)) {
                uploads++;
                return route.fulfill({ status: 400, contentType: "application/json", headers, body: '{"errors":[{"code":324,"message":"no"}]}' });
            }
            const id = command === "INIT" ? 7 + uploads++ : Number(url.searchParams.get("media_id"));
            return route.fulfill({ status: command === "INIT" ? 202 : 200, contentType: "application/json", headers, body: JSON.stringify({ media_id: id, media_id_string: String(id) }) });
        },
        "http://otd.test/ext/files/emoji.json": route => route.fulfill({ contentType: "application/json", body: read("files/emoji.json") }),
    } });
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await page.evaluate(() => {
        window.solveChallenge = async () => "tid";
        document.documentElement.dataset.otdBase = "http://otd.test/ext/";
        const account = window.__account;
        Object.assign(account, {
            isContributor: () => false, isCookieUser: () => true, getOAuthToken: () => "t", getTokenSecret: () => "s",
            getIsPrivate: () => false, getIsAdmin: () => false, isMissingUserData: () => false, requiresConsent: () => false, getPrivate: () => false,
        });
        TD.storage.accountController = TD.storage.accountController || {};
        Object.assign(TD.storage.accountController, { getDefault: () => account, get: () => account, getAccountsForService: () => [account], getAccountFromId: () => account });
        TD.storage.store = TD.storage.store || {};
        TD.storage.store.getTwitterLoginAccount = () => account;
        // no x.com cookie here for TweetDeck to check before it sends
        TD.net.ajax.checkCookie = () => TD.core.defer.succeed();
        TD.decider.updateFromBackend({ upload_use_sru: true, compose_quoted_tweet_as_attachment: true });
    });
    await addScripts(page, "src/interception.js", "files/twitter-text.js", "src/otd-common.js", "src/emoji-picker.js", "src/modern-composer.js", "src/long-posts.js", "src/thread.js");
    // the drawer with TweetDeck's composer in it, as the app mounts it; closing the panel takes it away
    await page.evaluate(() => {
        const require = window.__require;
        const $ = require(0);
        const id = Object.keys(require.m).find(id => require.m[id].toString().includes("t.DockedComposeUiBase = "));
        const Drawer = require(id).DockedComposeUiBase;
        document.body.innerHTML = `<div class="application js-app"><div class="js-app-content app-content is-open" style="transform:translateX(360px);margin-right:360px"><div class="js-drawer drawer" data-drawer="compose"></div></div></div><div id="compose-modal"></div>`;
        // TweetDeck's upload of files, where the app has it: its input, "Add image", drag and drop
        require(Object.keys(require.m).find(id => require.m[id].toString().includes('uploadInputSelector: ".js-media-upload"'))).attachTo("#compose-modal");
        // and as the app passes its files on to the composer
        $(document).on("uiFilesAdded", (e, data) => $(document).trigger("uiComposeFilesAdded", data));
        window.__closed = 0;
        window.__open = () => {
            Drawer.attachTo(".js-drawer", { props: { isVisible: true, shouldOpenOnMount: false, onShow: () => {}, onClose: () => { window.__closed++; Drawer.teardownAll(); } } });
            // the account picked: the app's composer starts with the default one
            $(".js-docked-compose").trigger("uiAccountsSelected", { accountKeys: ["twitter:1"] });
        };
        window.__open();
        // what TweetDeck is asked to send
        window.__asked = [];
        $(document).on("uiSendTweet", (e, data) => window.__asked.push({ type: data.type, accountKey: data.accountKey, text: data.text, inReplyToStatusId: data.inReplyToStatusId || "" }));
    });
    await page.waitForSelector(storage?.OTDthreads === "0" ? "textarea.js-compose-text" : ".js-docked-compose .otd-thread");
    return sent;
}

const box = page => page.locator("textarea.js-compose-text");
const parts = page => page.locator(".otd-thread-text");
const send = page => page.locator(".js-send-button");
const add = page => page.locator(".otd-thread-add");
const said = page => page.locator(".otd-thread-note > span");
const profile = page => page.locator(".otd-thread-note > a");
const values = page => parts(page).evaluateAll(areas => areas.map(area => area.value));
async function write(page, first, ...rest) {
    await box(page).fill(first);
    for(const text of rest) {
        await add(page).click();
        await parts(page).last().fill(text);
    }
}
const chain = sent => sent.map(s => [s.op, s.tweet_text, s.reply?.in_reply_to_tweet_id || ""]);
const closed = page => page.evaluate(() => window.__closed);
const image = (name, type = "image/png") => ({ name, mimeType: type, buffer: Buffer.from(PNG, "base64") });
// the added post i's own files (the first added one is 0)
const part = (page, i) => page.locator(".otd-thread-part").nth(i);
const pick = (page, i, ...files) => part(page, i).locator(".otd-thread-file").setInputFiles(files);
const pictures = (page, i) => part(page, i).locator(".otd-thread-media");
const media = sent => sent.map(s => [s.tweet_text, s.media.media_entities.map(m => m.media_id)]);
// an answer of X held until release()
function held(n, answer) {
    let release;
    const gate = new Promise(resolve => { release = () => resolve(answer); });
    return { release, answer: i => i === n ? gate : undefined };
}

test("a thread goes one post after another, each a reply to the one before, from the account picked; then the panel closes", async ({ page }) => {
    const long = "long ".repeat(100).trim();
    const gate = held(2);
    const sent = await open(page, { answer: gate.answer });
    await expect(add(page)).toHaveText("+Добавить пост в тред");
    await expect(send(page)).toHaveText("Post");
    await write(page, "one", "two", long);
    await expect(send(page)).toHaveText("Post all");
    await expect(page.locator(".js-schedule-button")).toBeDisabled();
    await expect(page.locator(".js-dm-button")).toBeDisabled();
    await send(page).click();

    // while the second is on its way: the box locked, the first said to be out
    await expect.poll(() => sent.length).toBe(2);
    await expect(said(page)).toHaveText("Публикуется пост 2 из 3…");
    await expect(box(page)).toBeDisabled();
    await expect(parts(page).first()).toBeDisabled();
    await expect(page.locator(".otd-thread-state")).toHaveText(["отправляется…", ""]);
    await expect(add(page)).toBeHidden();
    await expect(page.locator(".otd-thread-remove")).toHaveCount(0);
    expect(await closed(page)).toBe(0);
    gate.release();

    await expect.poll(() => closed(page)).toBe(1);
    expect(chain(sent)).toEqual([["CreateTweet", "one", ""], ["CreateTweet", "two", "901"], ["CreateNoteTweet", long, "902"]]);
    expect(sent[1].reply).toEqual({ in_reply_to_tweet_id: "901", exclude_reply_user_ids: [] });
    expect(await page.evaluate(() => window.__asked.map(a => [a.type, a.accountKey, a.inReplyToStatusId]))).toEqual([["tweet", "twitter:1", ""], ["reply", "twitter:1", "901"], ["reply", "twitter:1", "902"]]);
    await expect(page.locator(".js-docked-compose")).toHaveCount(0);
    // nothing kept of it
    await page.evaluate(() => window.__open());
    await expect(add(page)).toBeVisible();
    await expect(page.locator(".otd-thread-draft")).toBeHidden();
    await expect(box(page)).toHaveValue("");
});

test("while a post is on its way, \"Post\" keeps its colour, a ring turning in its middle", async ({ page }) => {
    const gate = held(1);
    const sent = await open(page, { answer: gate.answer });
    await addScripts(page, "src/modern-look.js");
    await write(page, "one");
    await send(page).click();
    await expect.poll(() => sent.length).toBe(1);

    const ring = page.locator(".js-docked-compose .spinner-button-icon-spinner");
    await expect(ring).toBeVisible();
    await expect(ring).toHaveCSS("background-image", /svg\+xml/);
    const button = await send(page).boundingBox(), spin = await ring.boundingBox();
    expect(Math.abs(spin.x + spin.width / 2 - button.x - button.width / 2)).toBeLessThan(1);
    expect(Math.abs(spin.y + spin.height / 2 - button.y - button.height / 2)).toBeLessThan(1);
    await expect(send(page)).toHaveCSS("opacity", "1");
    gate.release();
    await expect(ring).toBeHidden();
});

test("pressed twice, or Ctrl+Enter on top: every post goes once", async ({ page }) => {
    const gate = held(1);
    const sent = await open(page, { answer: gate.answer });
    await write(page, "one", "two");
    await box(page).press("Control+Enter");
    await send(page).dispatchEvent("click");
    await send(page).dispatchEvent("click");
    await page.evaluate(() => {
        const $ = window.__require(0);
        $("textarea.js-compose-text").trigger("uiComposeSendTweet", {}).trigger("uiComposeSendTweet", {});
    });
    await page.waitForTimeout(300);
    expect(sent.length).toBe(1);
    gate.release();
    await expect.poll(() => closed(page)).toBe(1);
    await page.waitForTimeout(700);
    expect(chain(sent)).toEqual([["CreateTweet", "one", ""], ["CreateTweet", "two", "901"]]);
});

test("X refusing a post stops the thread: nothing sent again, the rest kept, and sent next as a reply to the last one out", async ({ page }) => {
    const sent = await open(page, { answer: n => n === 2 ? REFUSED : undefined });
    await write(page, "one", "two", "three");
    // Ctrl+Enter from a post of the thread sends it, as from the first box
    await parts(page).last().press("Control+Enter");
    await expect(said(page)).toContainText("Опубликовано 1 из 3");
    await expect(said(page)).toContainText("X не принял пост 2: Authorization: Status is a duplicate. (187)");
    await expect(profile(page)).toHaveAttribute("href", "https://x.com/me");
    await page.waitForTimeout(700);
    expect(sent.length).toBe(2);
    expect(await closed(page)).toBe(0);
    await expect(said(page)).toContainText("он пойдёт ответом на последний опубликованный");
    await expect(box(page)).toHaveValue("two");
    await expect(box(page)).toBeEnabled();
    expect(await values(page)).toEqual(["three"]);
    await expect(parts(page).first()).toBeEnabled();
    // TweetDeck's own reply to the post that went out
    await expect(page.locator(".js-in-reply-to")).toBeVisible();
    await expect(page.locator(".js-in-reply-to")).toContainText("one");

    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(chain(sent).slice(2)).toEqual([["CreateTweet", "two", "901"], ["CreateTweet", "three", "903"]]);
});

test("a single post X refuses with HTTP 200 stays in the box: TweetDeck doesn't take it for sent", async ({ page }) => {
    const sent = await open(page, { answer: n => n === 1 ? REFUSED : undefined });
    await write(page, "one");
    await send(page).click();
    await expect.poll(() => sent.length).toBe(1);
    await expect(box(page)).toBeEnabled();
    await page.waitForTimeout(700);
    expect(await closed(page)).toBe(0);
    await expect(box(page)).toHaveValue("one");
    expect(sent.length).toBe(1);
});

test("the last one refused: it stays alone, and TweetDeck's own send replies with it", async ({ page }) => {
    const sent = await open(page, { answer: n => n === 2 ? REFUSED : undefined });
    await write(page, "one", "two");
    await send(page).dblclick();
    await expect(box(page)).toHaveValue("two");
    await expect(parts(page)).toHaveCount(0);
    await expect(send(page)).toHaveText("Post");
    await expect(page.locator(".js-schedule-button")).toBeEnabled();
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(chain(sent).slice(2)).toEqual([["CreateTweet", "two", "901"]]);
});

test("no answer for the first: said to be unknown, every text kept, nothing more sent", async ({ page }) => {
    const sent = await open(page, { answer: () => "lost" });
    await write(page, "one", "two");
    await send(page).click();
    await expect(said(page)).toContainText("Неизвестно, опубликован ли пост 1");
    await expect(said(page)).toContainText("Проверьте профиль");
    await page.waitForTimeout(500);
    expect(sent.length).toBe(1);
    await expect(box(page)).toHaveValue("one");
    await expect(box(page)).toBeEnabled();
    expect(await values(page)).toEqual(["two"]);
    await expect(page.locator(".js-in-reply-to")).toBeHidden();
});

test("X never answering: given up after 90 s, as unknown", async ({ page }) => {
    await page.clock.install();
    const sent = await open(page, { answer: n => n === 2 ? "hang" : undefined });
    await write(page, "one", "two", "three");
    await send(page).click();
    await expect.poll(() => sent.length).toBe(2);
    await page.clock.fastForward(60000);
    await expect(said(page)).toHaveText("Публикуется пост 2 из 3…");
    await page.clock.fastForward(40000);
    await expect(said(page)).toContainText("Опубликовано 1 из 3");
    await expect(said(page)).toContainText("Неизвестно, опубликован ли пост 2");
    await expect(box(page)).toHaveValue("two");
    expect(await values(page)).toEqual(["three"]);
    expect(sent.length).toBe(2);
});

test("an empty or too long post: nothing goes at all", async ({ page }) => {
    const sent = await open(page, { storage: { OTDlongPosts: "0" } });
    await write(page, "one", "  ");
    await send(page).click();
    await expect(said(page)).toHaveText("Пост 2 пустой: напишите что-нибудь, прикрепите картинку или уберите его");
    await parts(page).first().fill("x".repeat(281));
    await expect(said(page)).toBeHidden();
    await expect(page.locator(".otd-thread-count")).toHaveText("-1");
    await send(page).click();
    await expect(said(page)).toHaveText("Пост 2 слишком длинный");
    // the first post: TweetDeck's own word
    await parts(page).first().fill("two");
    await box(page).fill("");
    await send(page).click();
    await expect(said(page)).toContainText("Первый пост отправить нельзя");
    await page.waitForTimeout(300);
    expect(sent).toEqual([]);
    // removed, the box is a single post's again
    await page.locator(".otd-thread-remove").click();
    await expect(parts(page)).toHaveCount(0);
    await expect(send(page)).toHaveText("Post");
    await expect(page.locator(".js-dm-button")).toBeEnabled();
});

test("one post goes as without threads: TweetDeck's own send, the same request", async ({ page, context }) => {
    const single = async (tab, storage) => {
        const sent = await open(tab, { storage });
        await box(tab).fill("just one");
        await expect(send(tab)).toHaveText("Post");
        await send(tab).click();
        await expect.poll(() => closed(tab)).toBe(1);
        const asked = await tab.evaluate(() => window.__asked);
        await expect(tab.locator(".js-docked-compose")).toHaveCount(0);
        return { sent, asked };
    };
    const on = await single(page);
    const off = await single(await context.newPage(), { OTDthreads: "0" });
    expect(on.asked).toEqual([{ type: "tweet", accountKey: "twitter:1", text: "just one", inReplyToStatusId: "" }]);
    expect(on).toEqual(off);
    expect(on.sent.length).toBe(1);
});

test("switched off: no \"+\"", async ({ page }) => {
    await open(page, { storage: { OTDthreads: "0" } });
    await box(page).fill("one");
    await page.waitForTimeout(300);
    await expect(page.locator(".otd-thread")).toHaveCount(0);
});

test("the panel closed with a thread in it: kept, brought back on asking, or deleted", async ({ page }) => {
    const sent = await open(page);
    await write(page, "one", "two", "three");
    await page.click(".js-compose-close");
    await expect.poll(() => closed(page)).toBe(1);
    await page.evaluate(() => window.__open());
    // not put back by itself: a new post stays a single one
    await expect(page.locator(".otd-thread-draft")).toContainText("Остался черновик треда, постов: 3");
    await expect(box(page)).toHaveValue("");
    await expect(parts(page)).toHaveCount(0);
    await expect(add(page)).toBeHidden();
    await expect(send(page)).toHaveText("Post");
    await page.click(".otd-thread-restore");
    await expect(box(page)).toHaveValue("one");
    expect(await values(page)).toEqual(["two", "three"]);
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(2);
    expect(chain(sent).map(s => s[1])).toEqual(["one", "two", "three"]);

    await page.evaluate(() => window.__open());
    await write(page, "four", "five");
    await page.click(".js-compose-close");
    await page.evaluate(() => window.__open());
    await page.click(".otd-thread-discard");
    await expect(page.locator(".otd-thread-draft")).toBeHidden();
    await expect(add(page)).toBeVisible();
    expect(sent.length).toBe(3);
});

test("closed while it goes: it goes on, and what didn't is kept with its place in the thread", async ({ page }) => {
    const gate = held(2, REFUSED);
    const sent = await open(page, { answer: gate.answer });
    await write(page, "one", "two", "three");
    await send(page).click();
    await expect.poll(() => sent.length).toBe(2);
    await page.click(".js-compose-close");
    await page.evaluate(() => window.__open());
    await expect(said(page)).toHaveText("Публикуется пост 2 из 3…");
    await expect(add(page)).toBeHidden();
    gate.release();
    await expect(page.locator(".otd-thread-draft")).toContainText("постов: 2");
    await expect(said(page)).toContainText("Опубликовано 1 из 3");
    // the box is empty: nothing of it goes as a reply yet
    await expect(said(page)).not.toContainText("пойдёт ответом");
    await page.click(".otd-thread-restore");
    await expect(box(page)).toHaveValue("two");
    expect(await values(page)).toEqual(["three"]);
    await expect(page.locator(".js-in-reply-to")).toBeVisible();
    await send(page).click();
    await expect.poll(() => sent.length).toBe(4);
    await expect.poll(() => chain(sent).slice(2)).toEqual([["CreateTweet", "two", "901"], ["CreateTweet", "three", "903"]]);
});

test("a thread as a reply, a picture on its first post: both go with the first only", async ({ page }) => {
    const sent = await open(page);
    await page.evaluate(() => {
        const inReplyTo = { id: "77", htmlText: "theirs", user: { screenName: "alice", name: "Alice", profileImageURL: "" } };
        window.__require(0)(document).trigger("uiDockedComposeTweet", { type: "reply", popFromInline: true, text: "", from: ["twitter:1"], inReplyTo, mentions: [], autoPopulateReplyMetadata: true });
    });
    await expect(page.locator(".js-in-reply-to")).toBeVisible();
    await page.evaluate(png => {
        const file = new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], "a.png", { type: "image/png" });
        window.__require(0)(document).trigger("uiComposeFilesAdded", { files: [file] });
    }, PNG);
    await expect(page.locator(".js-media-added")).toBeVisible();
    await write(page, "one", "two");
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(sent.map(s => [s.tweet_text, s.reply?.in_reply_to_tweet_id, s.media.media_entities])).toEqual([
        ["one", "77", [{ media_id: "7", tagged_users: [] }]],
        ["two", "901", []],
    ]);
});

test("closed with attachments: the texts and the files of every post come back", async ({ page }) => {
    const sent = await open(page, { answer: n => n === 1 ? "lost" : undefined });
    await page.evaluate(png => {
        const file = new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], "a.png", { type: "image/png" });
        window.__require(0)(document).trigger("uiComposeFilesAdded", { files: [file] });
    }, PNG);
    await expect(page.locator(".js-media-added")).toBeVisible();
    await write(page, "one", "two");
    await pick(page, 0, image("b.png"));
    await send(page).click();
    await expect(said(page)).toContainText("Неизвестно, опубликован ли пост 1");
    await page.click(".js-compose-close");
    await page.evaluate(() => window.__open());
    await expect(page.locator(".js-media-added")).toBeHidden();
    // the warning stays for the one bringing it back
    await expect(said(page)).toContainText("Проверьте профиль");
    await page.click(".otd-thread-restore");
    await expect(said(page)).toContainText("Проверьте профиль");
    await expect(box(page)).toHaveValue("one");
    await expect(page.locator(".js-media-added")).toBeVisible();
    expect(await values(page)).toEqual(["two"]);
    await expect(pictures(page, 0)).toHaveCount(1);
    expect(sent.length).toBe(1);
});

test("each post has pictures of its own, one with a picture and no text too", async ({ page }) => {
    const sent = await open(page);
    await write(page, "one", "two", "");
    await pick(page, 0, image("a.png"), image("b.png"));
    await pick(page, 1, image("c.gif", "image/gif"));
    await expect(pictures(page, 0)).toHaveCount(2);
    await expect(pictures(page, 1).locator(".otd-thread-kind")).toHaveText("GIF");
    // nothing goes up till the thread is sent, and the caret stays where it was
    await parts(page).first().press("End");
    await pick(page, 0, image("d.png"));
    await pictures(page, 0).nth(2).locator(".otd-thread-detach").click();
    await expect(pictures(page, 0)).toHaveCount(2);
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(media(sent)).toEqual([["one", []], ["two", ["7", "8"]], ["", ["9"]]]);
});

test("what a post can't have is said, and not added", async ({ page }) => {
    await open(page);
    await write(page, "one", "two");
    await pick(page, 0, image("1.png"), image("2.png"), image("3.png"), image("4.png"), image("5.png"));
    await expect(said(page)).toHaveText("Не больше 4 картинок на пост");
    await expect(pictures(page, 0)).toHaveCount(0);
    await pick(page, 0, image("a.gif", "image/gif"));
    await pick(page, 0, image("b.png"));
    await expect(said(page)).toHaveText("Видео и GIF — по одному на пост, без других вложений");
    await expect(pictures(page, 0)).toHaveCount(1);
    await pick(page, 0, image("c.webp", "image/webp"));
    await expect(said(page)).toHaveText("Можно прикрепить JPG, PNG, GIF или MP4");
});

test("a file that doesn't go up: nothing is posted, the texts and files stay", async ({ page }) => {
    const sent = await open(page, { badUpload: n => n === 1 });
    await write(page, "one", "two");
    await pick(page, 0, image("a.png"));
    await send(page).click();
    await expect(said(page)).toContainText("Вложения поста 2 не загрузились. Ничего не опубликовано, тексты остались.");
    await expect(box(page)).toHaveValue("one");
    await expect(box(page)).toBeEnabled();
    expect(await values(page)).toEqual(["two"]);
    await expect(pictures(page, 0)).toHaveCount(1);
    expect(sent).toEqual([]);
    // sent again by hand, it goes
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(media(sent).map(([text, ids]) => [text, ids.length])).toEqual([["one", 0], ["two", 1]]);
});

test("stopped at a post with a picture: it goes to the box above with it", async ({ page }) => {
    const sent = await open(page, { answer: n => n === 2 ? REFUSED : undefined });
    await write(page, "one", "two", "three");
    await pick(page, 0, image("a.png"));
    await pick(page, 1, image("b.png"));
    await send(page).click();
    await expect(said(page)).toContainText("Опубликовано 1 из 3");
    await expect(box(page)).toHaveValue("two");
    await expect(page.locator(".js-media-added")).toBeVisible();
    await expect(pictures(page, 0)).toHaveCount(1);
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(media(sent).slice(2).map(([text, ids]) => [text, ids.length])).toEqual([["two", 1], ["three", 1]]);
});

test("pasted, dropped, a GIF picked and \"Add image\" go to the post they're for", async ({ page }) => {
    await open(page);
    await write(page, "one", "two", "three");
    const give = (i, kind) => page.evaluate(([i, kind, png]) => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], "a.png", { type: "image/png" }));
        const area = document.querySelectorAll(".otd-thread-text")[i];
        if(kind === "gif") return OTD.attachFiles(area, [...transfer.files]);
        // Firefox drops files given to the events' constructors, so they're set on an event as a real one has them
        const event = new Event(kind, { bubbles: true, cancelable: true });
        Object.defineProperty(event, kind === "paste" ? "clipboardData" : "dataTransfer", { value: transfer });
        area.dispatchEvent(event);
    }, [i, kind, PNG]);
    await give(0, "paste");
    await expect(pictures(page, 0)).toHaveCount(1);
    await give(0, "drop");
    await expect(pictures(page, 0)).toHaveCount(2);
    expect(await give(1, "gif")).toBe(true);
    await expect(pictures(page, 1)).toHaveCount(1);
    await expect(page.locator(".js-media-added")).toBeHidden();

    // TweetDeck's "Add image", for the post typed in last
    await parts(page).last().click();
    const chosen = page.waitForEvent("filechooser");
    await page.click(".js-add-image-button");
    await (await chosen).setFiles([image("b.png")]);
    await expect(pictures(page, 1)).toHaveCount(2);
    await expect(page.locator(".js-media-added")).toBeHidden();
    // and for the first box when that was
    await box(page).click();
    const own = page.waitForEvent("filechooser");
    await page.click(".js-add-image-button");
    await (await own).setFiles([image("c.png")]);
    await expect(page.locator(".js-media-added")).toBeVisible();
    await expect(pictures(page, 1)).toHaveCount(2);
});

test("a thread with a quote: the quoted post goes with the first only", async ({ page }) => {
    const sent = await open(page);
    await page.evaluate(quoted => {
        const quotedTweet = window.__client.processTweet(quoted);
        window.__require(0)(document).trigger("uiDockedComposeTweet", { type: "tweet", text: "", from: ["twitter:1"], quotedTweet });
    }, { id_str: "55", id: 55, text: "theirs", full_text: "theirs", created_at: "Thu Oct 30 10:00:00 +0000 2026", user: { id_str: "2", id: 2, name: "Alice", screen_name: "alice" }, entities: { hashtags: [], symbols: [], urls: [], user_mentions: [] } });
    await write(page, "one", "two");
    await send(page).click();
    await expect.poll(() => closed(page)).toBe(1);
    expect(sent.map(s => [s.tweet_text, s.attachment_url || "", s.reply?.in_reply_to_tweet_id || ""])).toEqual([
        ["one", "https://x.com/alice/status/55", ""],
        ["two", "", "901"],
    ]);
});

test("no thread for a scheduled post, two accounts or a direct message", async ({ page }) => {
    const sent = await open(page);
    const composer = (event, data) => page.evaluate(([event, data]) => window.__require(0)(".js-docked-compose").trigger(event, data.date ? { date: new Date(data.date) } : data), [event, data]);
    // scheduled: no "+"
    await composer("uiComposeScheduleDate", { date: "2030-01-01T10:00:00Z" });
    await expect(add(page)).toBeDisabled();
    await expect(said(page)).toBeHidden();
    await composer("uiComposeScheduleDate", { date: null });
    await expect(add(page)).toBeEnabled();
    // and with posts added first, "Post" doesn't send
    await write(page, "one", "two");
    await composer("uiComposeScheduleDate", { date: "2030-01-01T10:00:00Z" });
    await expect(said(page)).toHaveText("Тред нельзя отложить по расписанию");
    await expect(page.locator(".js-schedule-button")).toBeEnabled();
    await send(page).click();
    await composer("uiComposeScheduleDate", { date: null });
    await expect(said(page)).toBeHidden();
    await composer("uiAccountsSelected", { accountKeys: ["twitter:1", "twitter:2"] });
    await expect(add(page)).toBeDisabled();
    await expect(said(page)).toHaveText("Тред публикуется только от одного аккаунта");
    await send(page).click();
    await composer("uiAccountsSelected", { accountKeys: ["twitter:1"] });
    await page.evaluate(() => window.__require(0)(document).trigger("uiDockedComposeTweet", { type: "message" }));
    await expect(page.locator(".otd-thread")).toBeHidden();
    await expect(send(page)).not.toHaveText("Post all");
    await page.waitForTimeout(300);
    expect(sent).toEqual([]);
});

test("emoji go into the post typed in last", async ({ page }) => {
    await open(page);
    await write(page, "one", "two ");
    await page.click('[data-otd-button="emoji"]');
    await page.locator(".otd-emoji").first().click();
    expect((await values(page))[0].length).toBeGreaterThan(4);
    await expect(box(page)).toHaveValue("one");
    await box(page).click();
    await page.locator(".otd-emoji").first().click();
    expect((await box(page).inputValue()).length).toBeGreaterThan(3);
});
