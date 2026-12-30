const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addAccount, addScripts } = require("./helpers");

// TweetDeck's own picture window for a tweet of `words` words with one photo, 1026 wide
async function openViewer(page, { words, width = 1280, height = 860, dark = false, photoHeight = 576 }) {
    await page.setViewportSize({ width, height });
    await openPage(page);
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await page.evaluate(dark => document.documentElement.classList.toggle("dark", dark), dark);
    await addScripts(page, "src/otd-common.js", "src/media-viewer.js");
    await page.evaluate(({ text, photoHeight }) => {
        document.body.insertAdjacentHTML("beforeend", '<div class="application js-app"><div class="js-modals-container" id="open-modal"></div></div>');
        const photo = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='1026' height='${photoHeight}'><rect width='1026' height='${photoHeight}' fill='white'/></svg>`);
        const status = new TD.services.TwitterStatus({ getKey: () => "twitter:1", getUsername: () => "me", getUserID: () => "1" });
        status.fromJSONObject({
            id_str: "5", id: 5, created_at: "Tue Dec 29 12:00:00 +0000 2026", full_text: `${text}https://t.co/abcdefghij`, text,
            user: { id_str: "2", id: 2, name: "Dom", screen_name: "dom", profile_image_url_https: photo },
            entities: { urls: [], hashtags: [], user_mentions: [], symbols: [], media: [{
                id_str: "9", type: "photo", url: "https://t.co/abcdefghij", media_url_https: photo, display_url: "pic.twitter.com/x",
                expanded_url: "https://twitter.com/dom/status/5/photo/1", indices: [text.length, text.length + 23],
                sizes: { large: { w: 1026, h: photoHeight }, medium: { w: 1026, h: photoHeight }, small: { w: 680, h: 381 }, thumb: { w: 150, h: 150 } },
            }] },
        });
        new TD.components.MediaGallery(status, "https://t.co/abcdefghij", null, { ui: { _$chirpContainer: { trigger() {} } }, model: { getKey: () => "c1" } });
    }, { text: "word ".repeat(words), photoHeight });
    await expect(page.locator(".med-tray img.media-img")).toBeVisible();
}
const box = (page, selector) => page.locator(selector).evaluate(el => el.getBoundingClientRect().toJSON());
// where the picture and the tweet's text are, once TweetDeck has fitted the picture to its box
async function laidOut(page, check) {
    await expect(async () => check(await box(page, ".med-tray img.media-img"), await box(page, ".med-tweet .js-tweet"), await box(page, ".med-fullpanel"))).toPass({ timeout: 8000 });
}

for(const theme of ["dark", "light"]) {
    test(`a long tweet goes beside the picture, not over it, ${theme} theme`, async ({ page }) => {
        await openViewer(page, { words: 200, width: 1600, dark: theme === "dark" });
        await expect(page.locator(".med-fullpanel")).toHaveClass(/otd-med-beside/);
        await laidOut(page, (picture, tweet, panel) => {
            expect(picture.right).toBeLessThanOrEqual(tweet.left);
            // the panel widens past TweetDeck's 1024px, so the picture loses no width to the column
            expect(panel.width).toBeGreaterThan(1400);
            expect(picture.width).toBeGreaterThan(1000);
            expect(tweet.right).toBeLessThanOrEqual(panel.right);
            expect(tweet.top).toBeLessThan(80);
        });
        // the author over the text, the text as wide as the column
        const [avatar, name, username, text] = await Promise.all([".tweet-avatar", ".fullname", ".username", ".js-tweet-text"].map(part => box(page, `.med-tweet ${part}`)));
        expect(avatar.bottom).toBeLessThanOrEqual(text.top);
        expect(Math.abs(avatar.left - text.left)).toBeLessThan(1);
        expect(username.top).toBeGreaterThanOrEqual(name.bottom - 1);
        expect(name.left).toBeGreaterThan(avatar.right);
        const time = await box(page, ".med-tweet .tweet-timestamp");
        expect(Math.abs(time.top + time.height / 2 - (name.top + name.height / 2))).toBeLessThanOrEqual(3);
        // a tweet that fits needs no scrolling, one longer than the window scrolls
        await expect(page.locator(".med-tweet")).not.toHaveClass(/otd-med-over/);
        await page.setViewportSize({ width: 1600, height: 480 });
        await expect(page.locator(".med-tweet")).toHaveCSS("overflow-y", "auto");
    });
}

test("a long tweet in a narrow window scrolls under the picture, which gets the room above", async ({ page }) => {
    await openViewer(page, { words: 300, width: 860 });
    await expect(page.locator(".med-fullpanel")).toHaveClass(/otd-med-scroll/);
    await expect(page.locator(".med-tweet")).toHaveCSS("overflow-y", "auto");
    await laidOut(page, (picture, tweet) => expect(picture.bottom).toBeLessThanOrEqual(tweet.top));
});

test("a tweet of several lines stays under a picture that leaves it the room", async ({ page }) => {
    // lines broken where the test says, as tall with any font, and a picture low enough to leave them the room
    await openViewer(page, { words: 1, photoHeight: 300 });
    await page.locator(".med-tweet .js-tweet-text").evaluate(el => el.innerHTML = "word<br>".repeat(7));
    await page.waitForTimeout(1000);
    expect((await box(page, ".med-tweet .js-tweet")).height).toBeGreaterThan(140);
    await expect(page.locator(".med-fullpanel")).not.toHaveClass(/otd-med/);
    await laidOut(page, (picture, tweet) => expect(picture.bottom).toBeLessThanOrEqual(tweet.top));
});

test("a short tweet stays under the picture; a window made narrower or wider is laid out anew", async ({ page }) => {
    await openViewer(page, { words: 5 });
    await page.waitForTimeout(800);
    await expect(page.locator(".med-fullpanel")).not.toHaveClass(/otd-med/);
    await laidOut(page, (picture, tweet) => expect(picture.bottom).toBeLessThanOrEqual(tweet.top));

    await page.locator(".med-tweet .js-tweet-text").evaluate(el => el.append(" word".repeat(300)));
    await expect(page.locator(".med-fullpanel")).toHaveClass(/otd-med-beside/);
    await page.setViewportSize({ width: 860, height: 860 });
    await expect(page.locator(".med-fullpanel")).toHaveClass(/otd-med-scroll/);
    await expect(page.locator(".med-fullpanel")).not.toHaveClass(/otd-med-beside/);
    await page.setViewportSize({ width: 1600, height: 860 });
    await expect(page.locator(".med-fullpanel")).toHaveClass(/otd-med-beside/);
    await expect(page.locator(".med-embeditem")).not.toHaveAttribute("style", /bottom/);
    await laidOut(page, (picture, tweet) => expect(picture.right).toBeLessThanOrEqual(tweet.left));
});
