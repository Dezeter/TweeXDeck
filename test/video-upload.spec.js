// A video's upload through TweetDeck's own uploader (interception.js): named tweet_video to X, as x.com names it, so
// X makes it into the same sizes as the same file posted on x.com; a GIF keeps TweetDeck's tweet_gif, an image gets
// nothing; how X takes the video reported to the load watchdog
const { test, expect } = require("@playwright/test");
const { openPage, addScripts, addTweetDeck } = require("./helpers");

// X's upload endpoint: INIT gives the media id, APPEND takes the parts, FINALIZE and STATUS tell how the making goes,
// `making` the states STATUS gives in turn (or a function of the request's query)
async function open(page, { making = ["in_progress", "succeeded"], init } = {}) {
    const asked = [];
    const states = [...making];
    await openPage(page, {
        routes: {
            "https://upload.otd.test/": route => {
                const request = route.request();
                const headers = {
                    "access-control-allow-origin": "http://otd.test",
                    "access-control-allow-credentials": "true",
                    "access-control-allow-methods": "GET, POST",
                    "access-control-allow-headers": request.headers()["access-control-request-headers"] || "",
                };
                if(request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
                const url = new URL(request.url());
                const command = url.searchParams.get("command");
                asked.push(`${request.method()} ${url.pathname}?${url.searchParams}`);
                const json = (status, body) => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) });
                if(command === "INIT") return init ? json(...init) : json(202, { media_id: 7, media_id_string: "7", expires_after_secs: 86400 });
                if(command === "APPEND") return route.fulfill({ status: 204, headers, body: "" });
                const video = /^video\//.test(asked.find(a => a.includes("command=INIT")) ? new URLSearchParams(asked.find(a => a.includes("command=INIT")).split("?")[1]).get("media_type") : "");
                if(command === "FINALIZE") return json(200, video ? { media_id_string: "7", processing_info: { state: "pending", check_after_secs: 0 } } : { media_id_string: "7" });
                const state = states.shift() || "succeeded";
                if(state === "failed") return json(200, { media_id_string: "7", processing_info: { state, error: { code: 3, name: "InvalidMedia", message: "Unsupported video format" } } });
                return json(200, { media_id_string: "7", processing_info: state === "succeeded" ? { state, progress_percent: 100 } : { state, check_after_secs: 0, progress_percent: 40 } });
            },
        },
    });
    await page.evaluate(() => {
        window.__told = [];
        document.addEventListener("otd-diagnostic", e => window.__told.push(JSON.parse(e.detail)));
    });
    await addScripts(page, "src/interception.js");
    await addTweetDeck(page);
    await page.evaluate(() => TD.decider.updateFromBackend({ upload_use_sru: true }));
    return asked;
}
// TweetDeck's upload of a file of that type and size for an account: the media id, or "error"
const upload = (page, type, size = 3000) => page.evaluate(([type, size]) => new Promise(resolve => {
    const file = new File([new Uint8Array(size)], type.startsWith("video/") ? "clip.mp4" : "picture", { type });
    const account = { getUserID: () => "1", isContributor: () => false, isCookieUser: () => true };
    TD.net.ajax.upload(file, account).addCallbacks(id => resolve(String(id)), () => resolve("error"));
}), [type, size]);
const inits = asked => asked.filter(a => a.includes("command=INIT")).map(a => new URLSearchParams(a.split("?")[1]));
const told = page => page.evaluate(() => window.__told.filter(e => e.kind === "upload").map(e => e.text));

test("a video: named tweet_video at INIT, the rest of TweetDeck's upload as it was, X making it reported", async ({ page }) => {
    const asked = await open(page);
    expect(await upload(page, "video/mp4", 2 * 1048576)).toBe("7");
    const [init] = inits(asked);
    expect(Object.fromEntries(init)).toEqual({ command: "INIT", total_bytes: String(2 * 1048576), media_type: "video/mp4", media_category: "tweet_video" });
    // the parts (as many as TweetDeck cuts), FINALIZE asking to make it in the background, and STATUS till it's
    // made: untouched
    const rest = asked.filter(a => !a.includes("command=INIT")).map(a => a.replace(/^(\w+) [^?]+\?/, "$1 "));
    const parts = rest.filter(a => a.includes("command=APPEND"));
    expect(parts.length).toBeGreaterThan(0);
    expect(parts).toEqual(parts.map((a, i) => `POST command=APPEND&media_id=7&segment_index=${i}`));
    expect(rest.slice(parts.length)).toEqual([
        "POST command=FINALIZE&media_id=7&allow_async=true",
        "GET command=STATUS&media_id=7",
        "GET command=STATUS&media_id=7",
    ]);
    expect(asked.every(a => a.includes(" /1.1/media/upload.json?"))).toBe(true);
    await expect.poll(() => told(page)).toEqual([
        "2.0 MB video/mp4 as tweet_video (TweeXDeck named it): sending, 0 s after it started",
        "2.0 MB video/mp4 as tweet_video (TweeXDeck named it): waiting for X to make it, 0 s after it started",
        "2.0 MB video/mp4 as tweet_video (TweeXDeck named it): X is making it, 40%, 0 s after it started",
        "2.0 MB video/mp4 as tweet_video (TweeXDeck named it): made by X, 0 s after it started",
    ]);
});

test("a GIF keeps TweetDeck's tweet_gif, an image is sent as it was; neither reported", async ({ page }) => {
    const asked = await open(page);
    expect(await upload(page, "image/gif")).toBe("7");
    expect(await upload(page, "image/png")).toBe("7");
    expect(inits(asked).map(init => init.getAll("media_category"))).toEqual([["tweet_gif"], []]);
    expect(await told(page)).toEqual([]);
});

test("X refusing the video, or failing to make it: said in the report, TweetDeck's error as it was", async ({ page }) => {
    let asked = await open(page, { making: ["failed"] });
    expect(await upload(page, "video/mp4")).toBe("error");
    expect((await told(page)).at(-1)).toBe("0.0 MB video/mp4 as tweet_video (TweeXDeck named it): X failed to make it (InvalidMedia: Unsupported video format), 0 s after it started");

    const other = await page.context().newPage();
    asked = await open(other, { init: [400, { errors: [{ code: 324, message: "Invalid media category" }] }] });
    expect(await upload(other, "video/mp4")).toBe("error");
    expect(inits(asked)[0].get("media_category")).toBe("tweet_video");
    expect(await told(other)).toEqual(["0.0 MB video/mp4 as tweet_video (TweeXDeck named it): X refused it, HTTP 400 (Invalid media category), 0 s after it started"]);
});
