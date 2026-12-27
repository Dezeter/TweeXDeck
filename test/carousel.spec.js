const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, addAccount } = require("./helpers");

test.use({ viewport: { width: 600, height: 900 } });

// A column of 440px with tweets TweetDeck rendered, of so many photos each; the last of a tweet's media a video
async function openColumn(page, counts, { size = "medium", video = false } = {}) {
    await page.route("https://pbs.twimg.com/**", route => route.fulfill({ contentType: "image/svg+xml", body: "<svg xmlns='http://www.w3.org/2000/svg' width='80' height='60'/>" }));
    await openPage(page);
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await addScripts(page, "src/otd-common.js", "src/carousel.js");
    await page.evaluate(([counts, size, video]) => {
        TD.settings.getColumnWidth = () => "medium";
        // as TweetDeck has it from X
        const decide = TD.decider.get.bind(TD.decider);
        TD.decider.get = key => key === "multi_photo_media_grid" || decide(key);
        const user = { id_str: "10", screen_name: "alice", name: "alice", profile_image_url_https: "", entities: {} };
        const media = (id, type) => ({ id_str: String(id), type, media_url_https: `https://pbs.twimg.com/${type === "video" ? "ext_tw_video_thumb" : "media"}/P${id}.jpg`,
            original_info: { width: 800, height: 600 }, sizes: { large: { w: 800, h: 600, resize: "fit" }, medium: { w: 800, h: 600, resize: "fit" }, small: { w: 800, h: 600, resize: "fit" }, thumb: { w: 150, h: 150, resize: "crop" } },
            url: "https://t.co/m", display_url: "pic.x.com/m", expanded_url: "https://x.com/i/status/1/photo/1", indices: [0, 18],
            ...(type === "video" ? { video_info: { aspect_ratio: [4, 3], variants: [{ content_type: "video/mp4", bitrate: 1, url: "https://video.twimg.com/v.mp4" }] } } : {}) });
        const chirps = counts.map((count, n) => {
            const all = Array.from({ length: count }, (_, i) => media(n * 100 + i + 1, video && i === count - 1 ? "video" : "photo"));
            return window.__client.processTweet({ id_str: String(1000 + n), full_text: "https://t.co/m", text: "https://t.co/m", created_at: new Date().toUTCString(), source: "web", user,
                entities: { hashtags: [], user_mentions: [], symbols: [], urls: [], media: [all[0]] }, extended_entities: { media: all } });
        });
        window.__chirps = Object.fromEntries(chirps.map(chirp => [chirp.id, chirp]));
        TD.controller.columnManager = {
            get: key => key === "c1" ? { findChirp: id => window.__chirps[id], getMediaPreviewSize: () => size } : null,
            findChirpByAccountKey: ({ chirpId }) => window.__chirps[chirpId],
        };
        document.body.insertAdjacentHTML("beforeend", `<section class="js-column column" data-column="c1" style="width:440px;display:block"><div class="js-column-scroller column-scroller"><div class="js-chirp-container chirp-container"></div></div></section>`);
        for(const chirp of chirps) document.querySelector(".js-chirp-container").insertAdjacentHTML("beforeend", chirp.render({ mediaPreviewSize: size }));
        // what TweetDeck would open the tweet with
        window.__opened = 0;
        document.querySelector(".js-column").addEventListener("click", () => window.__opened++);
    }, [counts, size, video]);
    await addScripts(page, "src/media-layout.js");
    await page.waitForTimeout(300);
}

const tweet = (page, n) => page.locator(".js-chirp-container > article").nth(n);
const sizes = (page, n) => tweet(page, n).locator(".media-image").evaluateAll(list => list.map(e => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));

test("five photos and more: each shown, in a row to scroll through with its arrows; four as TweetDeck has them", async ({ page }) => {
    await openColumn(page, [4, 5, 20]);
    // TweetDeck's four: two by two
    const four = await sizes(page, 0);
    expect(four).toHaveLength(4);
    expect(four.every(([w, h]) => w > 100 && h > 40 && h < 80)).toBe(true);
    await expect(tweet(page, 0).locator(".otd-carousel-arrow")).toHaveCount(0);

    for(const [n, count] of [[1, 5], [2, 20]]) {
        const shown = await sizes(page, n);
        expect(shown).toHaveLength(count);
        expect(shown.every(([w, h]) => w === 130 && h === 130)).toBe(true);
    }

    const row = tweet(page, 1).locator("[class^='media-grid-']");
    const at = () => row.evaluate(e => Math.round(e.scrollLeft));
    await tweet(page, 1).locator(".js-media").hover();
    const prev = tweet(page, 1).locator(".otd-carousel-arrow.is-prev"), next = tweet(page, 1).locator(".otd-carousel-arrow.is-next");
    await expect(prev).toBeHidden();
    // how many are past the edge, gone at the row's end
    const past = tweet(page, 1).locator(".js-media");
    await expect(past).toHaveAttribute("data-otd-past", /^\+\d+$/);
    await next.click();
    await expect.poll(at).toBeGreaterThan(100);
    await expect(prev).toBeVisible();
    // the next click once the row is at rest: made on its way there, Firefox doesn't always get to the end by it
    const rest = await row.evaluate(e => new Promise(resolve => {
        let last = -1, same = 0;
        const tick = () => {
            same = e.scrollLeft === last ? same + 1 : 0;
            last = e.scrollLeft;
            if(same < 10) return requestAnimationFrame(tick);
            resolve(Math.round(last));
        };
        tick();
    }));
    if(await next.isVisible()) await next.click();
    await expect(next, `the row was at rest at ${rest}`).toBeHidden();
    await expect(past).not.toHaveAttribute("data-otd-past", /./);
    await prev.click();
    await expect(next).toBeVisible();
    // an arrow doesn't open the tweet
    expect(await page.evaluate(() => window.__opened)).toBe(0);
});

test("in the dark theme the arrows stay on the pictures", async ({ page }) => {
    await openColumn(page, [6]);
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await tweet(page, 0).locator(".js-media").hover();
    const next = tweet(page, 0).locator(".otd-carousel-arrow.is-next");
    expect(await next.evaluate(e => [getComputedStyle(e).position, getComputedStyle(e).backgroundColor, e.getBoundingClientRect().width])).toEqual(["absolute", expect.stringMatching(/^rgba\(15, 20, 25/), 32]);
});

test("a video among them has a play mark, a photo none", async ({ page }) => {
    await openColumn(page, [6], { video: true });
    const marks = await tweet(page, 0).locator(".media-image").evaluateAll(list => list.map(e => getComputedStyle(e, "::after").content));
    expect(marks).toEqual(["none", "none", "none", "none", "none", "\"▶\""]);
});

test("photos and videos together: all of them, where TweetDeck kept the one kind", async ({ page }) => {
    await openColumn(page, [2, 3], { video: true });
    for(const [n, count] of [[0, 2], [1, 3]]) await expect(tweet(page, n).locator(".media-image")).toHaveCount(count);
});

test("the small square of a wide column keeps the first with \"+5\", no arrows", async ({ page }) => {
    await openColumn(page, [6], { size: "small" });
    const shown = await sizes(page, 0);
    expect(shown.filter(([w]) => w)).toEqual([[80, 80]]);
    await expect(tweet(page, 0).locator(".js-media")).toHaveAttribute("data-otd-more", "+5");
    await expect(tweet(page, 0).locator(".otd-carousel-arrow:visible")).toHaveCount(0);
});
