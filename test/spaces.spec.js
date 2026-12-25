// The Spaces column (spaces.js): the live Spaces of the people the user follows from X's fleetline, the ones to
// come from what they tweeted (TweetDeck's search, through interception.js), each one's details from
// AudioSpaceById; what the people the user follows do in each, hosting, speaking or listening; X asked again on its
// own, not while the page is hidden; its column's requests for tweets answered empty without asking X.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const { ROOT, openPage, addTweetDeck, addScripts } = require("./helpers");

test.use({ locale: "ru-RU", timezoneId: "Europe/Moscow", viewport: { width: 700, height: 900 } });

const CORS = { "access-control-allow-origin": "http://otd.test", "access-control-allow-credentials": "true" };
// 15:00 in Moscow
const NOW = Date.UTC(2026, 10, 3, 12, 0, 0);
const MINUTE = 60 * 1000;
const HOME = '<html><head><script src="https://abs.twimg.com/responsive-web/client-web/main.abc123.js"></script></head><body><script>window.__INITIAL_STATE__={"featureSwitch":{"defaultConfig":{"f_a":{"value":true}}}};</script></body></html>';
const MAIN = 'e.exports={queryId:"Space_1",operationName:"AudioSpaceById",operationType:"query",metadata:{featureSwitches:["f_a"],fieldToggles:[]}}';

// people: Alice's id bigger than a JavaScript number keeps, as most are now
const ALICE = "1600000000000000001";
// a Space's audio as HLS: 40 s of a tone in Opus, in fragmented MP4 of 2 s each, which Chromium and Firefox both
// play as they are (MP3 in MPEG-TS, which hls.js makes over for Firefox, Firefox failed to decode a second in)
const FIXTURES = path.join(__dirname, "fixtures", "space");
const SEGMENTS = [...fs.readFileSync(path.join(FIXTURES, "playlist.m3u8"), "utf8").matchAll(/#EXTINF:([\d.]+),\n(s\d+\.m4s)/g)].map(m => [m[2], m[1]]);
const playlist = (count, end) => `${["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-TARGETDURATION:2", "#EXT-X-MEDIA-SEQUENCE:0", '#EXT-X-MAP:URI="init.mp4"',
    ...SEGMENTS.slice(0, count).flatMap(([file, duration]) => [`#EXTINF:${duration},`, file]), ...end ? ["#EXT-X-ENDLIST"] : []].join("\n")}\n`;
// a live Space's playlist: a segment more every 2 s from its first request, as X's is until the Space ends
function live() {
    let start = 0;
    return () => {
        start ||= Date.now();
        return playlist(Math.min(SEGMENTS.length, 3 + Math.floor((Date.now() - start) / 2000)), false);
    };
}
const person = (id, name) => ({ periscope_user_id: `p${id}`, display_name: name, twitter_screen_name: name.toLowerCase(), avatar_url: `https://pbs.twimg.com/profile_images/${id}/a_normal.jpg`, user_results: { rest_id: id, result: { __typename: "User" } } });
const host = (id, name) => ({ result: { __typename: "User", rest_id: id, core: { name, screen_name: name.toLowerCase() }, avatar: { image_url: `https://pbs.twimg.com/profile_images/${id}/h_normal.jpg` } } });
const audioSpace = ({ id, state, title = "", creator, started, scheduled, listening = 0, admins = [], speakers = [], listeners = [] }) => ({ data: { audioSpace: {
    metadata: { rest_id: id, state, title, media_key: `28_${id}`, started_at: started, scheduled_start: scheduled, total_live_listeners: listening, creator_results: creator },
    participants: { total: admins.length + speakers.length + listeners.length, admins, speakers, listeners },
} } });
const SPACES = {
    // live, hosted by someone the user doesn't follow, Alice speaking and Bob listening; its title isn't markup
    "1LiveAAAAAAAA": audioSpace({ id: "1LiveAAAAAAAA", state: "Running", title: "Утренний <b>эфир</b>", creator: host("50", "Hana"), started: NOW - 25 * MINUTE, listening: 1234,
        admins: [person("50", "Hana")], speakers: [person(ALICE, "Alice"), person("60", "Gus")], listeners: [person("22", "Bob")] }),
    // live, hosted by Carl, whom the user follows; no title
    "1LiveBBBBBBBB": audioSpace({ id: "1LiveBBBBBBBB", state: "Running", creator: host("33", "Carl"), started: NOW - 70 * MINUTE, listening: 5, admins: [person("33", "Carl")] }),
    "1EndedCCCCCCC": audioSpace({ id: "1EndedCCCCCCC", state: "Ended", title: "Вчера", creator: host("44", "Dina"), started: NOW - 600 * MINUTE }),
    // scheduled today at 17:00 and tomorrow at 10:00
    "1SoonDDDDDDDD": audioSpace({ id: "1SoonDDDDDDDD", state: "NotStarted", title: "Вечерний разбор", creator: host("70", "Eve"), scheduled: NOW + 120 * MINUTE }),
    "1NextEEEEEEEE": audioSpace({ id: "1NextEEEEEEEE", state: "NotStarted", title: "Завтрашний", creator: host("71", "Finn"), scheduled: Date.UTC(2026, 10, 4, 7, 0, 0) }),
    "1OldFFFFFFFFF": audioSpace({ id: "1OldFFFFFFFFF", state: "Ended", title: "Давно", creator: host("72", "Gil"), started: NOW - 3000 * MINUTE }),
    // X has nothing of this one
    "1GoneGGGGGGGG": { data: {} },
};
// X's fleetline as text: Alice's id a bare number bigger than a JavaScript number keeps
const FLEETLINE = `{"threads":[],"hydrated_threads":[
    {"thread_id":"t1","user_id":${ALICE},"live_content":{"audiospace":{"broadcast_id":"1LiveAAAAAAAA"}}},
    {"thread_id":"t2","user_id_str":"22","live_content":{"audiospace":{"broadcast_id":"1LiveAAAAAAAA"}}},
    {"thread_id":"t3","user_id":33,"live_content":{"audiospace":{"broadcast_id":"1LiveBBBBBBBB"}}},
    {"thread_id":"t4","user_id":44,"live_content":{"audiospace":{"broadcast_id":"1EndedCCCCCCC"}}}
],"refresh_delay_secs":30}`;
// what the people the user follows tweeted with Spaces' links, as X's SearchTimeline answers
const tweet = (id, author, url) => ({ entryId: `tweet-${id}`, content: { itemContent: { tweet_results: { result: {
    __typename: "Tweet", rest_id: String(id),
    core: { user_results: { result: { __typename: "User", rest_id: author, core: { name: "a", screen_name: "a", created_at: "Wed May 03 18:30:51 +0000 2023" }, legacy: {} } } },
    legacy: { id_str: String(id), full_text: `Заходите ${url}`, created_at: new Date(NOW - id * MINUTE).toUTCString(), user_id_str: author, conversation_id_str: String(id),
        entities: { hashtags: [], symbols: [], user_mentions: [], urls: [{ url: "https://t.co/x", expanded_url: url, display_url: url.replace("https://", "") }] } },
} } } } });
const SEARCH = { data: { search_by_raw_query: { search_timeline: { timeline: { instructions: [{ type: "TimelineAddEntries", entries: [
    tweet(1, "70", "https://x.com/i/spaces/1SoonDDDDDDDD"),
    tweet(2, "71", "https://twitter.com/i/spaces/1NextEEEEEEEE/peek"),
    tweet(3, ALICE, "https://x.com/i/spaces/1LiveAAAAAAAA"),
    tweet(4, "72", "https://x.com/i/spaces/1OldFFFFFFFFF"),
    tweet(5, "73", "https://x.com/i/spaces/1GoneGGGGGGGG"),
] }] } } } } };

// TweetDeck with a Spaces column for the account `user` (the logged in one is 1), interception.js and spaces.js on
// a stubbed X; `answer` is X's: by what's asked, [status, body]. What was asked: path, the variables or the query,
// the features, and whether as another account.
async function open(page, { user = "1", main = MAIN, answer = {}, clock = "fixed", storage = {} } = {}) {
    if(clock === "fixed") await page.clock.setFixedTime(NOW);
    else await page.clock.install({ time: NOW });
    const asked = [];
    const lives = {};
    const answers = { fleetline: () => [200, FLEETLINE], search: () => [200, SEARCH], space: id => [200, SPACES[id] ?? { data: {} }],
        stream: key => [200, { source: { location: `https://stream.test/${key}/playlist.m3u8?type=live`, status: "LIVE_PUBLIC", streamType: "HLS" }, chatToken: "chat-1" }],
        chat: () => [200, { access_token: "access-1", endpoint: "https://chat.test", room_id: "room-1", replay_endpoint: "https://chat.test" }],
        // a signed in listener's way to the chat: X's JWT for Periscope, Periscope's login with it, the chat with that
        periscope: () => [200, { data: { authenticate_periscope: "jwt-1" } }],
        login: () => [200, { cookie: "cookie-1", user: { id: "p1" } }],
        signedChat: () => [200, { access_token: "access-2", endpoint: "https://chat.test", room_id: "room-1" }],
        // the captions asked for, as x.com does
        enable: () => [200, {}],
        // X's live chat, x.com's way to the captions now: none by default, the Periscope chat of before instead
        liveChat: () => [404, ""],
        // the Space's audio: a live one's playlist, a segment more every 2 s, as X's is until the Space ends; each
        // Space a stream of its own, from its own first request on
        playlist: key => (lives[key] ||= live())(), ...answer };
    const reply = (route, [status, body]) => route.fulfill({ status, contentType: "application/json", headers: CORS, body: typeof body === "string" ? body : JSON.stringify(body) });
    // the chat's WebSocket, before the page opens as Playwright has it: what the page sent it, and a way to send
    // the page what X's chat would
    asked.chat = { sent: [], socket: null };
    await page.routeWebSocket("wss://chat.test/chatapi/v1/chatnow", ws => {
        asked.chat.socket = ws;
        ws.onMessage(message => asked.chat.sent.push(JSON.parse(message)));
    });
    await openPage(page, { storage: { device_id: "device-1", ...storage }, routes: {
        "https://otd.test/": route => {
            const request = route.request(), url = new URL(request.url()), actAs = request.headers()["x-act-as-user-id"] || null;
            if(url.pathname.startsWith("/i/api/1.1/live_video_stream/status/")) {
                asked.push({ path: url.pathname, query: url.search, actAs });
                return reply(route, answers.stream(decodeURIComponent(url.pathname.split("/").pop())));
            }
            if(url.pathname === "/i/api/fleets/v1/fleetline") {
                asked.push({ path: url.pathname, query: url.search, actAs });
                return reply(route, answers.fleetline());
            }
            if(url.pathname.startsWith("/i/api/graphql/")) {
                const variables = JSON.parse(url.searchParams.get("variables")), features = JSON.parse(url.searchParams.get("features"));
                asked.push({ path: url.pathname, variables, features, actAs });
                return reply(route, url.pathname.endsWith("/SearchTimeline") ? answers.search() : url.pathname.endsWith("/AuthenticatePeriscope") ? answers.periscope() : answers.space(variables.id));
            }
            asked.push({ path: url.pathname });
            return route.fulfill({ contentType: "text/html", headers: CORS, body: HOME });
        },
        // the extension's own files
        "http://otd.test/ext/": route => {
            const file = new URL(route.request().url()).pathname.replace("/ext/", "");
            asked.push({ path: `/ext/${file}` });
            return route.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(ROOT, file)) });
        },
        "https://stream.test/": route => {
            const [, key, name] = new URL(route.request().url()).pathname.split("/");
            asked.push({ path: `/stream/${name}` });
            const headers = { "access-control-allow-origin": "*" };
            if(name.endsWith(".m3u8")) return route.fulfill({ contentType: "application/vnd.apple.mpegurl", headers, body: answers.playlist(key) });
            return route.fulfill({ contentType: "audio/mp4", headers, body: fs.readFileSync(path.join(FIXTURES, name)) });
        },
        // the Space's chat: its address and token for the stream's chat token
        "https://proxsee.pscp.tv/": route => {
            const request = route.request();
            const method = new URL(request.url()).pathname.split("/").pop();
            asked.push({ path: `/pscp${new URL(request.url()).pathname}`, body: request.postDataJSON(), agent: request.headers()["x-periscope-user-agent"] || null });
            return reply(route, { accessChatPublic: answers.chat, loginTwitterToken: answers.login, accessChat: answers.signedChat, enableSpacesCaption: answers.enable }[method]?.() ?? [404, ""]);
        },
        // X's live chat: the Space's captions, reactions and controls, a line of JSON each
        "https://api.otd.test/": route => {
            const request = route.request(), url = new URL(request.url());
            if(url.pathname !== "/live-chat") return route.abort();
            asked.push({ path: `/api${url.pathname}`, query: Object.fromEntries(url.searchParams), actAs: request.headers()["x-act-as-user-id"] || null, auth: /^Bearer /.test(request.headers().authorization || ""), language: request.headers()["x-twitter-client-language"] || null });
            return Promise.resolve(answers.liveChat(url.searchParams.get("broadcastId"))).then(answer => reply(route, answer));
        },
        "https://abs.twimg.com/": route => {
            asked.push({ path: new URL(route.request().url()).pathname });
            return route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: main });
        },
    } });
    await page.evaluate(() => {
        window.solveChallenge = async (path, method) => `tid:${method}:${path}`;
        window.__told = [];
        document.documentElement.dataset.otdBase = "http://otd.test/ext/";
        // the audio elements played, and what they went through
        window.__events = [];
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function() {
            window.__audio = this;
            if(!this.__watched) {
                this.__watched = true;
                for(const name of ["loadedmetadata", "canplay", "playing", "waiting", "stalled", "pause", "seeking", "seeked", "ended", "error", "emptied"]) {
                    this.addEventListener(name, () => window.__events.push(`${name}@${this.currentTime.toFixed(2)}${name === "error" && this.error ? ` (${this.error.code} ${this.error.message})` : ""}`));
                }
            }
            return play.call(this).catch(e => {
                window.__events.push(`play rejected: ${e.name}`);
                throw e;
            });
        };
        window.addEventListener("error", e => window.__events.push(`error: ${e.message}`));
        document.addEventListener("otd-diagnostic", e => {
            const entry = JSON.parse(e.detail);
            if(entry.kind === "spaces" || entry.kind === "spaces-player") window.__told.push(entry);
        });
    });
    await addScripts(page, "src/interception.js");
    await addTweetDeck(page, { css: true });
    await addScripts(page, "src/otd-common.js", "src/theme.js");
    await page.evaluate(user => {
        const accounts = TD.storage.accountController;
        accounts.getAll = () => [{ state: { username: "me", userId: "1" } }];
        accounts.getUserIdentifier = () => "me";
        accounts.get = key => ({ getUserID: () => String(key).split(":")[1] });
        const feed = { getMetadata: () => ({ otdTimeline: "spaces" }), getAccountKey: () => `twitter:${user}` };
        const home = { getMetadata: () => ({}), getAccountKey: () => "twitter:1" };
        TD.controller.columnManager.get = key => key === "s1" ? { getFeeds: () => [feed] } : key === "h1" ? { getFeeds: () => [home] } : null;
        const column = key => `<section class="js-column column" data-column="${key}" style="height:850px; width:350px; display:inline-block; vertical-align:top">
            <div class="js-column-scroller column-scroller scroll-v" style="height:850px"><div class="js-chirp-container chirp-container"><div class="js-column-loading-placeholder">Loading…</div></div></div></section>`;
        document.body.insertAdjacentHTML("beforeend", `<div class="js-app">${column("s1")}${column("h1")}</div>`);
    }, user);
    await addScripts(page, "src/spaces.js");
    return asked;
}
const flat = text => text.replace(/\s+/g, " ").trim();
// what the column shows: its headings, its cards, its message
const shown = page => page.evaluate(() => {
    const box = document.querySelector('[data-column="s1"] .otd-spaces');
    // its parts, one space between
    const text = el => el ? [...el.childNodes].map(node => node.textContent.trim()).filter(Boolean).join(" ").replace(/\s+/g, " ") : null;
    return box && {
        headings: [...box.querySelectorAll(".otd-spaces-heading")].map(text),
        cards: [...box.querySelectorAll(".otd-space")].map(card => ({
            id: card.dataset.spaceId,
            top: text(card.querySelector(".otd-space-top")),
            title: text(card.querySelector(".otd-space-title")),
            host: text(card.querySelector(".otd-space-host")),
            faces: card.querySelectorAll(".otd-space-faces > img").length,
            people: text(card.querySelector(".otd-space-people")),
            yours: text(card.querySelector(".otd-space-yours")),
            button: text(card.querySelector(".otd-space-listen")),
            href: card.querySelector(".otd-space-title").href,
            // a live one's plays here, a scheduled one's is a link to x.com
            plays: card.querySelector(".otd-space-listen").tagName === "BUTTON",
        })),
        message: [...box.querySelectorAll(".otd-spaces-state > *")].map(text),
        checked: text(box.querySelector(".otd-spaces-checked")),
    };
});
const cards = async page => (await shown(page))?.cards.length ?? 0;

test("live ones first, the ones the people you follow host first, then the ones to come; ended and gone ones left out", async ({ page }) => {
    const asked = await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    const column = await shown(page);
    expect(column.headings).toEqual(["В эфире · 2", "Запланированы · 2"]);
    expect(column.cards).toEqual([
        { id: "1LiveBBBBBBBB", top: "В эфире идёт 1 ч 10 мин", title: "Спейс · Carl", host: "Carl @carl", faces: 0, people: "5 слушателей", yours: null, button: "Слушать", href: "https://x.com/i/spaces/1LiveBBBBBBBB", plays: true },
        { id: "1LiveAAAAAAAA", top: "В эфире идёт 25 мин", title: "Утренний <b>эфир</b>", host: "Hana @hana", faces: 2, people: "1 234 слушателя", yours: "Из ваших подписок: Alice выступает · Bob слушает", button: "Слушать", href: "https://x.com/i/spaces/1LiveAAAAAAAA", plays: true },
        { id: "1SoonDDDDDDDD", top: "Запланирован начнётся сегодня в 17:00", title: "Вечерний разбор", host: "Eve @eve", faces: 0, people: null, yours: null, button: "Открыть на x.com", href: "https://x.com/i/spaces/1SoonDDDDDDDD", plays: false },
        { id: "1NextEEEEEEEE", top: "Запланирован начнётся завтра в 10:00", title: "Завтрашний", host: "Finn @finn", faces: 0, people: null, yours: null, button: "Открыть на x.com", href: "https://x.com/i/spaces/1NextEEEEEEEE", plays: false },
    ]);
    expect(column.checked).toBe("Проверено в 15:00 · Обновить");
    // a title is text, not markup
    expect(await page.locator('[data-column="s1"] .otd-space b').count()).toBe(0);
    // TweetDeck's own in it hidden, the other column as it was
    expect(await page.evaluate(() => ["s1", "h1"].map(key => getComputedStyle(document.querySelector(`[data-column="${key}"] .js-chirp-container`)).display))).toEqual(["none", "block"]);
    expect(await page.locator('[data-column="h1"] .otd-spaces').count()).toBe(0);

    // X asked: its fleetline, its search for what the people the user follows tweeted with Spaces, each Space once
    // by main.js's id and features, as the logged in account
    expect(asked.find(a => a.path === "/i/api/fleets/v1/fleetline")).toEqual({ path: "/i/api/fleets/v1/fleetline", query: "?only_spaces=true", actAs: null });
    const search = asked.filter(a => a.path.endsWith("/SearchTimeline"));
    expect(search).toHaveLength(1);
    expect(search[0].variables).toMatchObject({ rawQuery: "filter:follows filter:spaces", product: "Latest" });
    const spaces = asked.filter(a => a.path.endsWith("/AudioSpaceById"));
    expect(spaces.map(a => a.variables.id).sort()).toEqual(Object.keys(SPACES).sort());
    expect(new Set(spaces.map(a => a.path))).toEqual(new Set(["/i/api/graphql/Space_1/AudioSpaceById"]));
    expect(spaces[0]).toMatchObject({ variables: { isMetatagsQuery: false, withReplays: true, withListeners: true }, features: { f_a: true }, actAs: null });
    // for the load watchdog
    expect(await page.evaluate(() => window.__told)).toEqual([{ kind: "spaces", fleetline: "ok", search: "ok", details: "7 fine, 0 failed", live: 2, coming: 2 }]);
});

test("a column for another of the user's accounts asks as that account", async ({ page }) => {
    const asked = await open(page, { user: "7" });
    await expect.poll(() => cards(page)).toBe(4);
    const toX = asked.filter(a => a.path.startsWith("/i/api/"));
    expect(toX.length).toBeGreaterThan(2);
    expect(new Set(toX.map(a => a.actAs))).toEqual(new Set(["7"]));
});

test("nothing live and nothing to come: says so; X answering neither: says that, and tries again", async ({ page }) => {
    let down = true;
    await open(page, { answer: {
        fleetline: () => down ? [500, ""] : [200, '{"threads":[],"hydrated_threads":[]}'],
        search: () => down ? [500, ""] : [200, { data: { search_by_raw_query: { search_timeline: { timeline: { instructions: [] } } } } }],
    } });
    await expect.poll(async () => (await shown(page))?.message).toEqual(["X не ответил", "Не удалось получить спейсы (HTTP 500). Колонка попробует снова через минуту.", "Повторить"]);
    down = false;
    await page.click('[data-column="s1"] .otd-column-state-action');
    await expect.poll(async () => (await shown(page))?.message).toEqual(["Сейчас никто не в эфире", "Здесь появятся спейсы ваших подписок — идущие и запланированные. Колонка проверяет X раз в минуту, пока вкладка открыта."]);
});

test("the fleetline failing: what the search found still shows, live ones too", async ({ page }) => {
    await open(page, { answer: { fleetline: () => [503, ""] } });
    await expect.poll(() => cards(page)).toBe(3);
    expect((await shown(page)).cards.map(card => card.id)).toEqual(["1LiveAAAAAAAA", "1SoonDDDDDDDD", "1NextEEEEEEEE"]);
    // who's in it unknown without the fleetline
    expect((await shown(page)).cards[0].yours).toBeNull();
    expect(await page.evaluate(() => window.__told.at(-1))).toMatchObject({ fleetline: "HTTP 503", search: "ok" });
});

test("AudioSpaceById not in x.com's main.js: the id x.com had; main.js not asked again for an hour", async ({ page }) => {
    const asked = await open(page, { main: "e.exports={}", clock: "install" });
    await expect.poll(async () => {
        await page.clock.runFor(200);
        return cards(page);
    }).toBe(4);
    const spaces = asked.filter(a => a.path.endsWith("/AudioSpaceById"));
    expect(new Set(spaces.map(a => a.path))).toEqual(new Set(["/i/api/graphql/bpQedjCUnMgs3yXNi8fZlA/AudioSpaceById"]));
    expect(spaces[0].features).toMatchObject({ spaces_2022_h2_clipping: true, longform_notetweets_consumption_enabled: true });
    const mains = () => asked.filter(a => a.path.startsWith("/responsive-web/")).length;
    const before = mains();
    // live ones are asked again two minutes later
    await page.clock.runFor(3 * MINUTE);
    await expect.poll(() => asked.filter(a => a.path.endsWith("/AudioSpaceById")).length).toBeGreaterThan(spaces.length);
    expect(mains()).toBe(before);
});

test("asked again on its own: live ones every minute, the search every five; ended ones not again; nothing while the page is hidden", async ({ page }) => {
    const asked = await open(page, { clock: "install" });
    const count = path => asked.filter(a => a.path.endsWith(path)).length;
    const details = id => asked.filter(a => a.variables?.id === id).length;
    const run = async ms => {
        for(let left = ms; left > 0; left -= 10000) {
            await page.clock.runFor(Math.min(10000, left));
            // X's answers come in real time
            await page.waitForTimeout(50);
        }
    };
    await expect.poll(async () => {
        await page.clock.runFor(200);
        return cards(page);
    }).toBe(4);
    expect([count("/fleetline"), count("/SearchTimeline")]).toEqual([1, 1]);
    // a tick every 10 s: the first one a minute after the answer
    await run(MINUTE + 10000);
    await expect.poll(() => count("/fleetline")).toBe(2);
    expect(count("/SearchTimeline")).toBe(1);
    await run(4 * MINUTE + 10000);
    await expect.poll(() => count("/SearchTimeline")).toBe(2);
    // live ones every two minutes, the scheduled ones every ten, the ended and gone ones once, unless the fleetline
    // has them
    await expect.poll(() => details("1LiveAAAAAAAA")).toBeGreaterThanOrEqual(3);
    expect([details("1SoonDDDDDDDD"), details("1OldFFFFFFFFF"), details("1GoneGGGGGGGG")]).toEqual([1, 1, 1]);

    await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
    });
    const before = asked.length;
    await run(6 * MINUTE);
    expect(asked.length).toBe(before);
});

test("the Spaces column's requests for tweets are answered empty, X not asked", async ({ page }) => {
    const asked = await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    const before = asked.length;
    expect(await page.evaluate(() => new Promise(resolve => {
        const xhr = new XMLHttpRequest();
        xhr.open("GET", "https://api.x.com/1.1/statuses/home_timeline.json?user_id=1&count=40&otd_timeline=spaces");
        xhr.setRequestHeader("x-act-as-user-id", "1");
        xhr.onload = () => resolve([xhr.status, xhr.responseText]);
        xhr.send();
    }))).toEqual([200, "[]"]);
    expect(asked.length).toBe(before);
});

test("the column in the light theme, the dark one and Lights out: cards on the column's own shade, text readable", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    for(const theme of ["light", "dark", "lights-out"]) {
        await page.evaluate(theme => {
            document.documentElement.classList.toggle("dark", theme !== "light");
            document.documentElement.classList.toggle("otd-lights-out", theme === "lights-out");
        }, theme);
        const look = await page.evaluate(() => {
            const card = document.querySelector('[data-column="s1"] .otd-space');
            const style = el => getComputedStyle(el);
            return {
                card: style(card).backgroundColor,
                title: style(card.querySelector(".otd-space-title")).color,
                badge: style(card.querySelector(".otd-space-badge")).color,
                button: style(card.querySelector(".otd-space-listen")).backgroundColor,
            };
        });
        expect(look.card, theme).not.toBe("rgba(0, 0, 0, 0)");
        expect(look.title, theme).toBe(theme === "light" ? "rgb(27, 28, 31)" : theme === "dark" ? "rgb(230, 231, 233)" : "rgb(231, 233, 234)");
        expect(look.badge, theme).toBe(theme === "light" ? "rgb(208, 48, 79)" : "rgb(255, 107, 129)");
        expect(look.button, theme).toBe("rgb(68, 102, 238)");
    }
});

// --- listening ---------------------------------------------------------------------------------------------------
const playerShown = page => page.evaluate(() => {
    const box = document.querySelector(".otd-space-player");
    return box && {
        column: box.closest("[data-column]")?.dataset.column,
        title: box.querySelector(".otd-space-player-title").textContent,
        state: box.querySelector(".otd-space-player-state").textContent,
        toggle: box.querySelector(".otd-space-player-toggle").hidden ? null : box.querySelector(".otd-space-player-toggle").getAttribute("aria-label"),
        open: box.querySelector(".otd-space-player-open").href,
    };
});
// the audio played, at least `seconds` in; if not, what the player and the browser said of it, to tell why
const plays = (page, seconds) => explained(page, expect.poll(async () => (await audio(page))?.time ?? 0, { timeout: 15000 }).toBeGreaterThan(seconds));
async function explained(page, check) {
    try {
        await check;
    } catch(e) {
        const said = await page.evaluate(() => {
            const a = window.__audio, ranges = r => r ? [...Array(r.length).keys()].map(i => `${r.start(i).toFixed(2)}-${r.end(i).toFixed(2)}`).join(" ") : "";
            return {
                state: document.querySelector(".otd-space-player-state")?.textContent,
                told: window.__told.filter(t => t.kind === "spaces-player").map(t => `${t.state}${t.error ? ` (${t.error})` : ""}${t.recovered?.length ? ` [going again after ${t.recovered.join("; ")}]` : ""}`).join(", "),
                audio: a && { time: a.currentTime, paused: a.paused, readyState: a.readyState, networkState: a.networkState, error: a.error && `${a.error.code} ${a.error.message}`, buffered: ranges(a.buffered), seekable: ranges(a.seekable), duration: a.duration },
                hls: typeof Hls === "function" ? Hls.version : null,
                events: window.__events?.slice(-30),
            };
        });
        throw new Error(`${e.message}\nthe player: ${JSON.stringify(said, null, 1)}`);
    }
}
const listenButton = (page, id) => page.locator(`[data-column="s1"] .otd-space[data-space-id="${id}"] .otd-space-listen`);
const audio = page => page.evaluate(() => window.__audio && { time: window.__audio.currentTime, paused: window.__audio.paused, volume: window.__audio.volume, src: !!window.__audio.getAttribute("src") || !!window.__audio.srcObject || window.__audio.currentSrc !== "" });

test("Listen plays a live Space right in TweetDeck: its stream from live_video_stream, hls.js, a player on top of the column", async ({ page }) => {
    const asked = await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    // the scheduled ones still open on x.com
    expect(await page.locator('[data-column="s1"] .is-coming a.otd-space-listen').count()).toBe(2);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.5);
    expect(await playerShown(page)).toEqual({ column: "s1", title: "Утренний <b>эфир</b>", state: "В эфире · Hana", toggle: "Пауза", open: "https://x.com/i/spaces/1LiveAAAAAAAA" });
    expect(await page.locator(".otd-space-player b").count()).toBe(0);
    // asked for its stream by its media key, as x.com asks; hls.js loaded from the extension once, the stream's playlist and segments
    expect(asked.filter(a => a.path.startsWith("/i/api/1.1/live_video_stream/"))).toEqual([{ path: "/i/api/1.1/live_video_stream/status/28_1LiveAAAAAAAA", query: "?client=web&use_syndication_guest_id=false&cookie_set_host=otd.test", actAs: null }]);
    expect(asked.filter(a => a.path.startsWith("/ext/")).map(a => a.path)).toEqual(["/ext/files/hls/hls.light.min.js"]);
    expect(asked.some(a => a.path === "/stream/init.mp4") && asked.some(a => a.path === "/stream/s0.m4s")).toBe(true);
    // the one playing isn't shown again under the player; the player's button pauses it
    await expect(page.locator('[data-column="s1"] .otd-space[data-space-id="1LiveAAAAAAAA"]')).toBeHidden();
    await page.click(".otd-space-player-toggle");
    await expect.poll(async () => (await playerShown(page)).state).toBe("На паузе");
    expect((await audio(page)).paused).toBe(true);
    await expect(listenButton(page, "1LiveAAAAAAAA")).toHaveText("Слушать");
    // the player's ▶ goes on
    await page.click(".otd-space-player-toggle");
    await expect.poll(async () => (await audio(page)).paused).toBe(false);

    // the volume, kept for the next time
    await page.locator(".otd-space-player-volume").fill("0.3");
    expect([(await audio(page)).volume, await page.evaluate(() => localStorage.OTDspacesVolume)]).toEqual([0.3, "0.3"]);

    // another one: the first one let go of
    await listenButton(page, "1LiveBBBBBBBB").click();
    await expect.poll(async () => (await playerShown(page))?.title).toBe("Спейс · Carl");
    await plays(page, 0.5);
    expect((await audio(page)).volume).toBe(0.3);
    await expect(listenButton(page, "1LiveAAAAAAAA")).toHaveText("Слушать");
    expect(await page.locator(".otd-space-player").count()).toBe(1);

    // closed: the music stops, the player's gone
    const played = await page.evaluateHandle(() => window.__audio);
    await page.click(".otd-space-player-close");
    expect(await playerShown(page)).toBeNull();
    expect(await played.evaluate(a => a.paused)).toBe(true);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").map(e => e.state).at(-1))).toBe("stopped");
});

test("a Space whose stream ends: the player says it has ended", async ({ page }) => {
    // 6 s of it, and its end
    await open(page, { answer: { playlist: () => playlist(3, true) } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await expect.poll(async () => (await playerShown(page))?.state, { timeout: 20000 }).toBe("Спейс закончился");
    expect((await playerShown(page)).toggle).toBeNull();
});

test("X not giving a Space's stream: the player says it couldn't connect, and tries again", async ({ page }) => {
    let refused = true;
    await open(page, { answer: { stream: key => refused ? [404, ""] : [200, { source: { location: `https://stream.test/${key}/playlist.m3u8`, status: "LIVE_PUBLIC" } }] } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await expect.poll(async () => (await playerShown(page))?.state).toBe("Не удалось подключиться (HTTP 404)");
    expect((await playerShown(page)).toggle).toBe("Ещё раз");
    refused = false;
    await page.click(".otd-space-player-toggle");
    await plays(page, 0.5);
    expect((await playerShown(page)).state).toBe("В эфире · Hana");
});

test("hls.js goes on the page as a global even where the page has an AMD loader", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await page.evaluate(() => {
        window.define = () => { window.__defined = true; };
        window.define.amd = {};
    });
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.5);
    expect(await page.evaluate(() => [typeof window.Hls, !!window.__defined, typeof window.define])).toEqual(["function", false, "function"]);
});

// a message of the Space's chat as X's sends it: JSON in JSON in JSON
const chatMessage = (kind, body, sender) => JSON.stringify({ kind, payload: JSON.stringify({ room: "room-1", body: JSON.stringify(body), sender }), signature: "sig" });
const caption = (username, text, final = false) => chatMessage(1, { body: text, final, username, type: 45, timestamp: 1 }, { username, display_name: username });
const stageShown = page => page.evaluate(() => [...document.querySelectorAll(".otd-space-player-face")].map(face => `${face.title}${face.classList.contains("is-speaking") ? " *" : ""}`));
const captionLines = page => page.evaluate(() => [...document.querySelectorAll(".otd-space-player-caption:not([hidden]) > .otd-space-player-line")].map(line => line.textContent));
const captionShown = page => page.evaluate(() => {
    const box = document.querySelector(".otd-space-player-caption");
    return box && !box.hidden ? box.textContent : null;
});

test("the player shows who's on stage, and from the Space's chat who speaks and what they say", async ({ page }) => {
    const asked = await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // the host, the co-hosts and the speakers, as AudioSpaceById has them
    expect(await stageShown(page)).toEqual(["Hana @hana", "Alice @alice", "Gus @gus"]);

    // the chat asked for as x.com's listeners do: its address for the stream's chat token, then told its token and room
    await expect.poll(() => asked.chat.sent.length).toBe(2);
    expect(asked.find(a => a.path.startsWith("/pscp/"))).toEqual({ path: "/pscp/api/v2/accessChatPublic", body: { chat_token: "chat-1" }, agent: "Twitter/m5" });
    // the captions asked for, as x.com does: the Space's id and a Periscope login, the chat's address as a guest's
    await expect.poll(() => asked.filter(a => a.path.startsWith("/pscp/")).map(a => a.path)).toEqual(["/pscp/api/v2/accessChatPublic", "/pscp/api/v2/loginTwitterToken", "/pscp/api/v2/enableSpacesCaption"]);
    expect(asked.find(a => a.path === "/pscp/api/v2/enableSpacesCaption")).toMatchObject({ body: { broadcast_id: "1LiveAAAAAAAA", cookie: "cookie-1" }, agent: "Twitter/m5" });
    expect(asked.chat.sent.map(m => [m.kind, JSON.parse(m.payload)])).toEqual([
        [3, { access_token: "access-1" }],
        [2, { body: JSON.stringify({ room: "room-1" }), kind: 1 }],
    ]);
    // no button for captions before there are any
    expect(await page.locator(".otd-space-player-cc").isHidden()).toBe(true);

    // Alice speaks: her face marked, her words under it as they come, the caption's text as text
    asked.chat.socket.send(caption("alice", "Всем привет"));
    await expect.poll(() => stageShown(page)).toEqual(["Hana @hana", "Alice @alice *", "Gus @gus"]);
    expect((await playerShown(page)).state).toBe("Говорит Alice");
    expect(await captionShown(page)).toBe("Всем привет");
    asked.chat.socket.send(caption("alice", "Всем привет, сегодня <b>о главном</b>", true));
    await expect.poll(() => captionShown(page)).toBe("Всем привет, сегодня <b>о главном</b>");
    // the speaker's name in bold, what they say as text
    expect(await page.locator(".otd-space-player-caption b").allTextContents()).toEqual([]);
    // someone not on stage by AudioSpaceById's last answer: by the chat's name
    asked.chat.socket.send(caption("newcomer", "Можно вопрос?"));
    await expect.poll(() => playerShown(page).then(p => p.state)).toBe("Говорит newcomer");
    expect(await stageShown(page)).toEqual(["Hana @hana", "Alice @alice", "Gus @gus"]);

    // across the column, edge to edge, what was said before over the last one; kept
    await page.click(".otd-space-player-wide");
    await expect.poll(() => captionLines(page)).toEqual(["Alice: Всем привет, сегодня <b>о главном</b>", "newcomer: Можно вопрос?"]);
    expect(await page.evaluate(() => {
        const box = document.querySelector(".otd-space-player").getBoundingClientRect(), lines = document.querySelector(".otd-space-player-caption").getBoundingClientRect();
        return [Math.round(lines.left - box.left), Math.round(box.right - lines.right)];
    })).toEqual([0, 0]);
    expect(await page.evaluate(() => localStorage.OTDspacesCaptionsWide)).toBe("1");
    expect(await page.locator(".otd-space-player-wide").getAttribute("aria-pressed")).toBe("true");
    // a click on them folds them back: the last one under the faces
    await page.click(".otd-space-player-caption");
    await expect.poll(() => captionLines(page)).toEqual(["Можно вопрос?"]);
    expect(await page.evaluate(() => localStorage.OTDspacesCaptionsWide)).toBeUndefined();

    // a while after the last caption no one speaks, the caption goes later
    await explained(page, expect.poll(() => playerShown(page).then(p => p.state), { timeout: 6000 }).toBe("В эфире · Hana"));
    expect(await captionShown(page)).toBe("newcomer: Можно вопрос?");
    await expect.poll(() => captionShown(page), { timeout: 10000 }).toBeNull();

    // captions off, kept: who speaks still shows
    await page.click(".otd-space-player-cc");
    expect(await page.evaluate(() => localStorage.OTDspacesCaptions)).toBe("0");
    asked.chat.socket.send(caption("gus", "Согласен"));
    await expect.poll(() => playerShown(page).then(p => p.state)).toBe("Говорит Gus");
    expect(await captionShown(page)).toBeNull();
    expect(await page.locator(".otd-space-player-cc").getAttribute("aria-pressed")).toBe("false");

    // for the load watchdog: the chat open, its captions, its kinds of messages by their fields' names only
    asked.chat.socket.send(chatMessage(2, { occupancy: 40, total_participants: 50 }));
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).messages)).toEqual(["1:45:body,final,timestamp,type,username", "2:-:occupancy,total_participants"]);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1))).toMatchObject({ state: "playing", chat: "live chat HTTP 404; open, as a guest", captionsAsked: "ok", captions: 4,
        // what proxsee's answers were made of, and X's one on stage: fields' names, kinds and hosts only
        answers: { accessChatPublic: "{access_token:text,endpoint:https://chat.test,room_id:text,replay_endpoint:https://chat.test}", enableSpacesCaption: "{}" },
        participant: "{periscope_user_id:text,display_name:text,twitter_screen_name:text,avatar_url:https://pbs.twimg.com,user_results:{rest_id:text,result:{__typename:text}}}" });

    // closed: the chat too
    await page.click(".otd-space-player-close");
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).chat)).toBe("live chat HTTP 404; closed");
});

test("the chat not to be had, as a guest or signed in: the Space plays all the same", async ({ page }) => {
    const asked = await open(page, { answer: { chat: () => [403, ""], signedChat: () => [403, ""] } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.5);
    expect((await playerShown(page)).state).toBe("В эфире · Hana");
    expect(asked.chat.socket).toBeNull();
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).chat)).toBe("live chat HTTP 404; accessChat: HTTP 403");
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1))).toMatchObject({ state: "playing", captions: 0 });
    // refused with the login kept, it's asked again with a new one, once; the captions asked for all the same, as
    // x.com, which opens no chat, asks
    await expect.poll(() => asked.filter(a => a.path.startsWith("/pscp/")).map(a => a.path)).toEqual(["/pscp/api/v2/accessChatPublic", "/pscp/api/v2/loginTwitterToken", "/pscp/api/v2/accessChat", "/pscp/api/v2/loginTwitterToken", "/pscp/api/v2/accessChat", "/pscp/api/v2/enableSpacesCaption"]);
});

test("a Space whose chat a guest gets no address of: the chat as x.com's signed in listeners get it, the login kept", async ({ page }) => {
    // as X answered a signed in listener: a guest's token, the chat's address empty
    const asked = await open(page, { user: "7", answer: { chat: () => [200, { access_token: "guest", endpoint: "", room_id: "room-1" }] } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await expect.poll(() => asked.chat.sent.length).toBe(2);
    await expect.poll(() => asked.filter(a => a.path === "/pscp/api/v2/enableSpacesCaption").length).toBe(1);
    const steps = asked.filter(a => a.path.startsWith("/pscp/") || a.path.endsWith("/AuthenticatePeriscope"));
    expect(steps.map(a => a.path)).toEqual(["/pscp/api/v2/accessChatPublic", "/i/api/graphql/r7VUmxbfqNkx7uwjgONSNw/AuthenticatePeriscope", "/pscp/api/v2/loginTwitterToken", "/pscp/api/v2/accessChat", "/pscp/api/v2/enableSpacesCaption"]);
    // the captions asked for with the same login, the one login asked for once
    expect(steps[4].body).toEqual({ broadcast_id: "1LiveAAAAAAAA", cookie: "cookie-1" });
    // X's JWT as the column's account, for Periscope's login; the chat with its cookie
    expect(steps[1]).toMatchObject({ variables: {}, features: {}, actAs: "7" });
    expect(steps[2].body).toEqual({ jwt: "jwt-1", vendor_id: "m5-proxsee-login-a2011357b73e", create_user: true });
    expect(steps[3].body).toEqual({ chat_token: "chat-1", cookie: "cookie-1" });
    // the chat told the signed in token
    expect(JSON.parse(asked.chat.sent[0].payload)).toEqual({ access_token: "access-2" });
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).chat)).toBe("live chat HTTP 404; open, signed in");
    asked.chat.socket.send(caption("alice", "Привет"));
    await expect.poll(() => playerShown(page).then(p => p.state)).toBe("Говорит Alice");

    // another Space: the login kept, no new one; its captions asked for too
    const before = asked.filter(a => a.path === "/pscp/api/v2/loginTwitterToken").length;
    await listenButton(page, "1LiveBBBBBBBB").click();
    await expect.poll(() => asked.filter(a => a.path === "/pscp/api/v2/enableSpacesCaption").map(a => a.body.broadcast_id)).toEqual(["1LiveAAAAAAAA", "1LiveBBBBBBBB"]);
    expect(asked.filter(a => a.path === "/pscp/api/v2/loginTwitterToken").length).toBe(before);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1))).toMatchObject({ chat: "live chat HTTP 404; open, signed in", captionsAsked: "ok" });
});

test("the player's buttons and the cards' keep their look in the dark theme with the pointer over them and pressed", async ({ page }) => {
    const asked = await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await listenButton(page, "1LiveAAAAAAAA").click();
    await expect.poll(() => asked.chat.sent.length).toBe(2);
    asked.chat.socket.send(caption("alice", "Привет"));
    await expect.poll(() => page.locator(".otd-space-player-cc").isVisible()).toBe(true);
    // TweetDeck's dark theme has its light blue under the pointer, a ring pressed or with the focus
    const looks = async selector => {
        const target = page.locator(selector).first();
        await target.hover();
        await page.mouse.down();
        const look = await target.evaluate(el => { const st = getComputedStyle(el); return [st.backgroundColor, st.boxShadow, st.borderTopWidth]; });
        await page.mouse.up();
        await page.mouse.move(0, 0);
        return look;
    };
    // in an order where pressing one leaves the next there: the close last
    for(const selector of [".otd-space-player-toggle", ".otd-space-player-wide", ".otd-space-player-cc", ".otd-spaces-refresh", '[data-column="s1"] .otd-space[data-space-id="1LiveBBBBBBBB"] .otd-space-listen', ".otd-space-player-close"]) {
        const [background, shadow, border] = await looks(selector);
        expect(background, selector).not.toBe("rgb(234, 245, 253)");
        expect(border, selector).toBe("0px");
        if(!selector.includes("-cc")) expect(shadow, selector).toBe("none");
    }
});

// X's live chat as it answers: a line of JSON for each thing, its time in nanoseconds
const ns = ms => `${BigInt(Math.round(ms)) * 1000000n}`;
const liveChat = lines => [200, lines.map(line => JSON.stringify(line)).join("\n") + "\n"];

test("captions from X's live chat, as x.com has them now: what was said before kept to scroll back to, then the new ones as they're said", async ({ page }) => {
    const asked = await open(page, { answer: { liveChat: () => liveChat([
        { ts: ns(NOW - 60000), chatType: 2, userId: "22", message: "💯", isBackfill: true },
        { ts: ns(NOW - 50000), chatType: 45, userId: "50", message: " Доброе утро", legacyUuid: "u1", isBackfill: true, final: true },
        { ts: ns(NOW - 40000), chatType: 40, userId: ALICE, legacyUuid: "u2", isBackfill: true, controlType: 17, targetUserId: ALICE, targetSessionUuid: "s1" },
        // said, then said whole
        { ts: ns(NOW - 1000), chatType: 45, userId: ALICE, message: " Всем привет", legacyUuid: "u3", final: false },
        { ts: ns(NOW - 500), chatType: 45, userId: ALICE, message: " Всем привет, сегодня <b>о главном</b>", legacyUuid: "u3", final: true },
    ]) } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // the last one under the faces, by the name AudioSpaceById has for the id
    await expect.poll(() => captionShown(page)).toBe("Всем привет, сегодня <b>о главном</b>");
    expect(await page.locator(".otd-space-player-cc").isHidden()).toBe(false);
    // across the column, with what was said before the listener came; once each, the chat answering again
    await page.click(".otd-space-player-wide");
    await expect.poll(() => captionLines(page)).toEqual(["Hana: Доброе утро", "Alice: Всем привет, сегодня <b>о главном</b>"]);
    await expect.poll(() => asked.filter(a => a.path === "/api/live-chat").length, { timeout: 8000 }).toBeGreaterThan(1);
    await page.waitForTimeout(300);
    expect(await captionLines(page)).toEqual(["Hana: Доброе утро", "Alice: Всем привет, сегодня <b>о главном</b>"]);

    // asked as x.com asks, signed in; the Periscope chat of before not asked for
    const first = asked.find(a => a.path === "/api/live-chat");
    expect(first).toMatchObject({ query: { broadcastId: "1LiveAAAAAAAA" }, actAs: null, auth: true });
    expect(first.query.sessionId).toMatch(/^\d+$/);
    expect(asked.some(a => a.path === "/pscp/api/v2/accessChatPublic")).toBe(false);
    // for the load watchdog: its kinds of lines by their fields' names only
    const told = await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1));
    expect(told.chat).toMatch(/^live chat (open|reconnecting)$/);
    expect(told.messages).toEqual([
        "live 2:chatType,isBackfill,message,ts,userId", "live 45:chatType,final,isBackfill,legacyUuid,message,ts,userId",
        "live 40/17:chatType,controlType,isBackfill,legacyUuid,targetSessionUuid,targetUserId,ts,userId", "live 45 as it's said:chatType,final,legacyUuid,message,ts,userId", "live 45:chatType,final,legacyUuid,message,ts,userId",
    ]);
});

test("a line for each phrase, the name over the first of one person's one after the other; another person, or a pause of 20 s, and the name again", async ({ page }) => {
    const said = (ms, userId, message, rest = {}) => ({ ts: ns(NOW + ms), chatType: 45, userId, message: ` ${message}`, legacyUuid: `g${ms}`, final: true, isBackfill: true, ...rest });
    await open(page, { storage: { OTDspacesTranslate: "0" }, answer: { liveChat: () => liveChat([
        said(-60000, ALICE, "Раз,"), said(-58000, ALICE, "два."), said(-50000, "50", "Три."), said(-49000, ALICE, "Четыре."),
        // after a pause
        said(-20000, ALICE, "Пять,"),
        said(-19000, ALICE, "шесть.", { isBackfill: false }),
    ]) } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // under the faces: what's being said now, by whom
    await expect.poll(() => captionShown(page)).toBe("шесть.");
    await page.click(".otd-space-player-wide");
    await expect.poll(() => captionLines(page)).toEqual(["Alice: Раз,", "два.", "Hana: Три.", "Alice: Четыре.", "Alice: Пять,", "шесть."]);
    expect(await page.locator(".otd-space-player-caption b").allTextContents()).toEqual(["Alice:", "Hana:", "Alice:", "Alice:"]);
});

// Google through the extension, as content.js and the background script answer: a line each, Russian as it was
// or turning it away, as Google does an address that asked too much (HTTP 429)
const googleAnswers = (page, { refuse = false } = {}) => page.evaluate(refuse => {
    window.__google = [];
    window.addEventListener("message", e => {
        if(e.data?.action !== "otdGoogleTranslate") return;
        const { id, text, to } = e.data;
        window.__google.push({ text, to });
        const lines = text.split("\n"), russian = line => /[а-я]/i.test(line);
        const response = refuse ? { error: "HTTP 429" } : { text: lines.map(line => russian(line) ? line : `[ru] ${line}`).join("\n"), lang: lines.every(russian) ? "ru" : "en" };
        window.postMessage({ otdGoogleTranslateResult: { id, response } }, "*");
    });
}, refuse);

test("captions translated with Google to the translation language, in place, what was said over them; the player's button turns it off", async ({ page }) => {
    await open(page, { storage: { OTDgrokTranslateLang: "ru" }, answer: { liveChat: () => liveChat([
        { ts: ns(NOW - 30000), chatType: 45, userId: "50", message: " Good morning", legacyUuid: "t1", final: true, isBackfill: true },
        { ts: ns(NOW - 29000), chatType: 45, userId: ALICE, message: " Привет", legacyUuid: "t2", final: true, isBackfill: true },
        // as it's said, then said whole
        { ts: ns(NOW - 1000), chatType: 45, userId: ALICE, message: " Hello there", legacyUuid: "t3", final: false },
        { ts: ns(NOW - 900), chatType: 45, userId: ALICE, message: " Hello there, friends", legacyUuid: "t3", final: true },
    ]) } });
    await googleAnswers(page);
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    await page.click(".otd-space-player-wide");
    await expect.poll(() => captionLines(page)).toEqual(["Hana: [ru] Good morning", "Alice: Привет", "Alice: [ru] Hello there, friends"]);
    // what was said over the translation
    expect(await page.evaluate(() => [...document.querySelectorAll(".otd-space-player-line")].map(line => line.title))).toEqual(["Good morning", "", "Hello there, friends"]);
    // to the translation language, all that came together in one request, a line each; not what was still being said
    expect(await page.evaluate(() => window.__google)).toEqual([{ text: "Good morning\nПривет\nHello there, friends", to: "ru" }]);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).translation)).toBe("3 to ru (they came in en)");

    // the player's button, naming the language: what was said, kept off
    const translate = page.locator(".otd-space-player-translate");
    expect(await translate.getAttribute("aria-pressed")).toBe("true");
    expect(await translate.getAttribute("aria-label")).toBe("Перевод субтитров: русский");
    await translate.click();
    await expect.poll(() => captionLines(page)).toEqual(["Hana: Good morning", "Alice: Привет", "Alice: Hello there, friends"]);
    expect([await translate.getAttribute("aria-pressed"), await page.evaluate(() => localStorage.OTDspacesTranslate)]).toEqual(["false", "0"]);
    // and on again: the translations it had
    await translate.click();
    await expect.poll(() => captionLines(page)).toEqual(["Hana: [ru] Good morning", "Alice: Привет", "Alice: [ru] Hello there, friends"]);
});

test("Google turning translation away for now: no more asked till a wait is over, the player and the diagnostics say so", async ({ page }) => {
    let answered = 0;
    await open(page, { storage: { OTDgrokTranslateLang: "ru" }, answer: { liveChat: () => [
        () => liveChat([
            { ts: ns(NOW - 30000), chatType: 45, userId: "50", message: " Good morning", legacyUuid: "w1", final: true, isBackfill: true },
            { ts: ns(NOW - 1000), chatType: 45, userId: ALICE, message: " Hello there", legacyUuid: "w2", final: true },
        ]),
        // the chat answering again with more said
        () => liveChat([{ ts: ns(NOW - 500), chatType: 45, userId: ALICE, message: " And more", legacyUuid: "w3", final: true }]),
    ][answered++]?.() ?? new Promise(() => {}) } });
    await googleAnswers(page, { refuse: true });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).translation)).toMatch(/^0 to ru, 2 not \(HTTP 429\), asking again in (29|30) s$/);
    const translate = page.locator(".otd-space-player-translate");
    await expect(translate).toHaveAttribute("aria-label", "Перевод субтитров: русский — Google пока не переводит, снова через 1 мин");
    await expect(translate).toHaveClass(/is-waiting/);
    // what's said meanwhile isn't asked about till the wait is over
    await expect.poll(() => captionShown(page), { timeout: 8000 }).toBe("And more");
    expect(await page.evaluate(() => window.__google.length)).toBe(1);
    await page.click(".otd-space-player-wide");
    expect(await captionLines(page)).toEqual(["Hana: Good morning", "Alice: Hello there", "And more"]);
});

test("a caption translated as it's said, not once it's final: its translation goes on with it", async ({ page }) => {
    let answered = 0;
    const asked = await open(page, { storage: { OTDgrokTranslateLang: "ru" }, answer: { liveChat: () => [
        // as it's said, then, the chat answering again, said whole; then nothing more
        () => liveChat([{ ts: ns(NOW - 1000), chatType: 45, userId: ALICE, message: " Hello there", legacyUuid: "r1", final: false }]),
        () => liveChat([{ ts: ns(NOW - 900), chatType: 45, userId: ALICE, message: " Hello there, friends", legacyUuid: "r1", final: true }]),
    ][answered++]?.() ?? new Promise(() => {}) } });
    await googleAnswers(page);
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    await expect.poll(() => captionShown(page)).toBe("[ru] Hello there");
    await expect.poll(() => captionShown(page), { timeout: 8000 }).toBe("[ru] Hello there, friends");
    expect(await page.evaluate(() => window.__google.map(request => request.text))).toEqual(["Hello there", "Hello there, friends"]);
    expect(asked.filter(a => a.path === "/api/live-chat").length).toBeGreaterThan(1);
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).messages)).toContain("live 45 as it's said:chatType,final,legacyUuid,message,ts,userId");
});

test("a caption of X's live chat shows as the audio gets to when it was said, by the stream's clock", async ({ page }) => {
    let send = null;
    await open(page, { answer: { liveChat: () => send ? [404, ""] : new Promise(resolve => send = resolve) } });
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // the stream's clock: a moment ahead in the audio was said at NOW; the caption 2 s after it
    await page.evaluate(now => window.__metadata([["JSONMetadata", { HydraVersion: 1, ntp: now }]], 0.1, 0), NOW);
    await expect.poll(() => typeof send).toBe("function");
    send(liveChat([{ ts: ns(NOW + 2000), chatType: 45, userId: ALICE, message: " Сейчас", legacyUuid: "c1", final: true }]));
    await page.waitForTimeout(800);
    expect(await captionShown(page)).toBeNull();
    await explained(page, expect.poll(() => captionShown(page), { timeout: 8000 }).toBe("Сейчас"));
});

test("captions X won't turn on: the Space plays and its chat stays open, the diagnostics say so", async ({ page }) => {
    const asked = await open(page, { answer: { enable: () => [400, ""] } });
    await expect.poll(() => cards(page)).toBe(4);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.5);
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).captionsAsked)).toBe("enableSpacesCaption: HTTP 400");
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).chat)).toBe("live chat HTTP 404; open, as a guest");
    expect(asked.chat.socket).not.toBeNull();
});

test("the stream's own metadata, ID3 in its chunks: what kinds come, for the diagnostics, nothing of what's in them", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    // the page's hls.js, its instance kept to hand it metadata as from a chunk
    await page.evaluate(async () => {
        const script = document.createElement("script");
        script.textContent = await fetch("http://otd.test/ext/files/hls/hls.light.min.js").then(res => res.text());
        document.head.append(script);
        const Real = window.Hls;
        window.Hls = class extends Real {
            constructor(config) {
                super(config);
                window.__hls = this;
            }
        };
    });
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    await page.evaluate(() => {
        const encode = text => [...new TextEncoder().encode(text)];
        const size = n => [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
        const frame = (id, body) => [...encode(id), ...size(body.length), 0, 0, ...body];
        const frames = [
            ...frame("PRIV", [...encode("com.apple.streaming.transportStreamTimestamp"), 0, 0, 0, 0, 0, 0, 0, 0, 1]),
            ...frame("TXXX", [3, ...encode("captions"), 0, ...encode(JSON.stringify({ speaker: "alice", text: "Привет", final: true }))]),
        ];
        const tag = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, ...size(frames.length), ...frames]);
        // as hls.js has it from a chunk: the fragment's times, for its own cues of them
        for(let i = 0; i < 2; i++) window.__hls.trigger(Hls.Events.FRAG_PARSING_METADATA, { id: "main", frag: { start: 2 * i, duration: 2, end: 2 * i + 2, sn: i, level: 0, type: "main" }, details: { live: true }, samples: [{ data: tag, pts: 2 * i + 0.5, dts: 2 * i + 0.5, len: tag.length, duration: Infinity, type: "https://aomedia.org/emsg/ID3" }] });
    });
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).metadata)).toEqual([
        "PRIV(com.apple.streaming.transportStreamTimestamp):bytes(8) ×2",
        "TXXX(captions):{speaker:text,text:text,final:boolean} ×2",
    ]);
});

// hls.js as the page has it, its instance kept to hand it metadata as from a chunk; an ID3 tag of TXXX frames
async function keptHls(page) {
    await page.evaluate(async () => {
        const script = document.createElement("script");
        script.textContent = await fetch("http://otd.test/ext/files/hls/hls.light.min.js").then(res => res.text());
        document.head.append(script);
        const Real = window.Hls;
        window.Hls = class extends Real {
            constructor(config) {
                super(config);
                window.__hls = this;
            }
        };
        const encode = text => [...new TextEncoder().encode(text)];
        const size = n => [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f];
        // TXXX frames by description and JSON value, at `ahead` seconds past where the audio is, again every 0.15 s
        // for `lasting` seconds, as the stream has its levels
        window.__metadata = (frames, ahead = 0.1, lasting = 0) => {
            const bytes = frames.flatMap(([label, value]) => {
                const body = [3, ...encode(label), 0, ...encode(JSON.stringify(value))];
                return [...encode("TXXX"), ...size(body.length), 0, 0, ...body];
            });
            const tag = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, ...size(bytes.length), ...bytes]);
            const start = window.__audio.currentTime + ahead;
            const samples = [];
            for(let pts = start; pts <= start + lasting + 1e-9; pts += 0.15) samples.push({ data: tag, pts, dts: pts, len: tag.length, duration: Infinity, type: "https://aomedia.org/emsg/ID3" });
            window.__hls.trigger(Hls.Events.FRAG_PARSING_METADATA, { id: "main", frag: { start, duration: 2, end: start + 2, sn: 1, level: 0, type: "main" }, details: { live: true }, samples });
        };
    });
}
const STAGE = [
    { ParticipantIndex: 0, UserName: "hana", UserId: "50", ProfileUrl: "https://pbs.twimg.com/profile_images/50/h_normal.jpg", SessionId: "s0" },
    { ParticipantIndex: 1, UserName: "alice", UserId: "1600000000000000001", ProfileUrl: "https://pbs.twimg.com/profile_images/1/a_normal.jpg", SessionId: "s1" },
    { ParticipantIndex: 2, UserName: "newbie", UserId: "90", ProfileUrl: "https://pbs.twimg.com/profile_images/90/n_normal.jpg", SessionId: "s2" },
];

test("who's on stage and who speaks by the stream itself: HydraParticipants and HydraAudioLevel, as the audio gets to them", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // the stage as the stream has it: someone AudioSpaceById hasn't heard of yet too, by their handle
    await page.evaluate(stage => window.__metadata([["HydraParticipants", stage], ["HydraAudioLevel", [0.02, 0.9, 0]]], 0.1, 2), STAGE);
    await expect.poll(() => stageShown(page)).toEqual(["Hana @hana", "Alice @alice *", "@newbie"]);
    expect((await playerShown(page)).state).toBe("Говорит Alice");
    // not before the audio gets there: Hana a long way ahead, held up neither by nor before what comes after
    await page.evaluate(() => window.__metadata([["HydraAudioLevel", [0.8, 0, 0]]], 20, 1));
    await page.waitForTimeout(1200);
    expect((await playerShown(page)).state).not.toBe("Говорит Hana");
    // two at once: both marked, the loudest named
    await page.evaluate(() => window.__metadata([["HydraAudioLevel", [0.8, 0, 0.7]]], 0.05, 2));
    await explained(page, expect.poll(() => stageShown(page), { timeout: 5000 }).toEqual(["Hana @hana *", "Alice @alice", "@newbie *"]));
    expect((await playerShown(page)).state).toBe("Говорит Hana");
    // quiet once their levels are past: no one a moment later
    await expect.poll(() => playerShown(page).then(p => p.state), { timeout: 8000 }).toBe("В эфире · Hana");
    expect(await stageShown(page)).toEqual(["Hana @hana", "Alice @alice", "@newbie"]);
    // for the diagnostics: how many on stage, their indexes, the levels' lengths and range
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).hydra)).toMatch(/^3 on stage \(indexes 0,1,2\), levels ×\d+ of 3 each, 0…0\.9, by place$/);
});

test("the media choking, as Firefox's does now and then: hls.js gets it going again and it plays on, as it did", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.3);
    // what Firefox's hls.js says of a chunk it couldn't append: the media let go of and taken back, the audio element
    // paused by that without a word, as a browser has it
    const before = await page.evaluate(() => {
        window.__hls.trigger(Hls.Events.ERROR, { type: Hls.ErrorTypes.MEDIA_ERROR, details: Hls.ErrorDetails.BUFFER_APPEND_ERROR, fatal: true, error: new Error("not usable") });
        return window.__audio.currentTime;
    });
    await explained(page, expect.poll(async () => (await audio(page)).time - before, { timeout: 15000 }).toBeGreaterThan(1));
    expect((await audio(page)).paused).toBe(false);
    expect((await playerShown(page)).state).toBe("В эфире · Hana");
    // with what the audio element itself said, if it had given up already: Firefox's without a sound device
    expect((await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).recovered))[0]).toMatch(/^bufferAppendError( \[media \d+ [^\]]*\])?: not usable$/);
});

test("the media choking three times in a row is got going again each time; a fourth, and the player says it couldn't", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.3);
    const choke = n => page.evaluate(n => window.__hls.trigger(Hls.Events.ERROR, { type: Hls.ErrorTypes.MEDIA_ERROR, details: Hls.ErrorDetails.BUFFER_APPEND_ERROR, fatal: true, error: new Error(`not usable ${n}`) }), n);
    for(const n of [1, 2, 3]) {
        await choke(n);
        await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).recovered.length)).toBe(n);
    }
    expect((await playerShown(page)).state).not.toMatch(/Не удалось/);
    await choke(4);
    await expect.poll(async () => (await playerShown(page)).state).toBe("Не удалось подключиться (bufferAppendError: not usable 4)");
});

test("paused by the listener, a Space stays paused after the media chokes", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.3);
    await page.click(".otd-space-player-toggle");
    await expect.poll(async () => (await playerShown(page)).state).toBe("На паузе");
    await page.evaluate(() => window.__hls.trigger(Hls.Events.ERROR, { type: Hls.ErrorTypes.MEDIA_ERROR, details: Hls.ErrorDetails.BUFFER_APPEND_ERROR, fatal: true, error: new Error("not usable") }));
    await expect.poll(() => page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).recovered.at(-1))).toMatch(/^bufferAppendError( \[media \d+ [^\]]*\])?: not usable$/);
    await page.waitForTimeout(1500);
    expect((await audio(page)).paused).toBe(true);
    expect((await playerShown(page)).state).toBe("На паузе");
    // its ▶ goes on
    await page.click(".otd-space-player-toggle");
    await expect.poll(async () => (await audio(page)).paused).toBe(false);
});

test("as X's stream has them: the host not in its list and the first level theirs, X's own big indexes, levels up to 100", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // Hana, the host, isn't in the list; the levels are hers, then Alice's, then the newcomer's, in the list's order
    const stage = [{ ...STAGE[1], ParticipantIndex: 1919683058 }, { ...STAGE[2], ParticipantIndex: 8330558 }];
    await page.evaluate(stage => window.__metadata([["HydraParticipants", stage], ["HydraAudioLevel", [98, 0, 3]]], 0.1, 2), stage);
    await expect.poll(() => stageShown(page)).toEqual(["Hana @hana *", "Alice @alice", "@newbie"]);
    expect((await playerShown(page)).state).toBe("Говорит Hana");
    await page.evaluate(() => window.__metadata([["HydraAudioLevel", [0, 0, 80]]], 0.05, 3));
    await explained(page, expect.poll(() => stageShown(page), { timeout: 5000 }).toEqual(["Hana @hana", "Alice @alice", "@newbie *"]));
    expect(await page.evaluate(() => window.__told.filter(e => e.kind === "spaces-player").at(-1).hydra)).toMatch(/^2 on stage \(indexes 1919683058,8330558\) and the host, levels ×\d+ of 3 each, 0…98, the host's first$/);
});

test("someone on stage AudioSpaceById hasn't told of: it's asked again, as x.com does, and they're named", async ({ page }) => {
    // the newcomer, up on stage, in what AudioSpaceById answers once they are
    const up = structuredClone(SPACES["1LiveAAAAAAAA"]);
    up.data.audioSpace.participants.speakers.push(person("90", "Newbie"));
    let cameUp = false;
    const asked = await open(page, { answer: { space: id => [200, cameUp && id === "1LiveAAAAAAAA" ? up : SPACES[id] ?? { data: {} }] } });
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    const details = () => asked.filter(a => a.path.endsWith("/AudioSpaceById")).length;
    const before = details();
    cameUp = true;
    await page.evaluate(stage => window.__metadata([["HydraParticipants", stage], ["HydraAudioLevel", [0, 0, 0]]], 0.1, 1), STAGE);
    const named = () => stageShown(page).then(faces => faces.map(face => face.replace(/ \*$/, "")));
    await expect.poll(named).toEqual(["Hana @hana", "Alice @alice", "Newbie @newbie"]);
    expect(details()).toBe(before + 1);
    // all of them known: not asked again
    await page.evaluate(stage => window.__metadata([["HydraParticipants", stage]], 0.1, 1), STAGE);
    await page.waitForTimeout(800);
    expect(details()).toBe(before + 1);
});

test("levels by participants' indexes where there aren't as many as on stage", async ({ page }) => {
    await open(page);
    await expect.poll(() => cards(page)).toBe(4);
    await keptHls(page);
    await listenButton(page, "1LiveAAAAAAAA").click();
    await plays(page, 0.2);
    // indexes 0 and 3: four levels, the one at 3 Alice's
    const stage = [{ ...STAGE[0] }, { ...STAGE[1], ParticipantIndex: 3 }];
    await page.evaluate(stage => window.__metadata([["HydraParticipants", stage], ["HydraAudioLevel", [0, 0.5, 0.5, 0.9]]], 0.1, 2), stage);
    await expect.poll(() => playerShown(page).then(p => p.state)).toBe("Говорит Alice");
    expect(await stageShown(page)).toEqual(["Hana @hana", "Alice @alice *"]);
});
