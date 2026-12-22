// The "New Tweet" panel as x.com has it (modern-composer.js): TweetDeck's own composer, drawn differently and in
// X's words. TweetDeck's template in its drawer, as it is when open for a new tweet
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, read } = require("./helpers");

test.use({ locale: "ru-RU", viewport: { width: 1000, height: 800 } });

async function openComposer(page, { storage, scripts = [] } = {}) {
    await openPage(page, { storage, routes: { "http://otd.test/ext/files/emoji.json": route => route.fulfill({ contentType: "application/json", body: read("files/emoji.json") }) } });
    await page.evaluate(() => { document.documentElement.dataset.otdBase = "http://otd.test/ext/"; });
    await addTweetDeck(page, { css: true });
    await page.evaluate(() => {
        document.body.innerHTML = `<div class="application js-app">${TD.ui.template.render("topbar/app_header", {})}<div class="js-app-content app-content is-open" style="transform:translateX(270px);margin-right:270px"><div class="js-drawer drawer" data-drawer="compose">${TD.ui.template.render("compose/docked_compose", {})}</div></div></div>`;
        // as TweetDeck leaves it for a new tweet: no "To", no check box, no way back from a direct message
        for(const s of [".js-compose-message-recipient-container", ".js-account-safeguard-checkbox", ".js-tweet-button"]) document.querySelector(s).classList.add("is-hidden");
        for(const s of [".js-send-button", ".js-add-image-button", ".js-schedule-button", ".js-dm-button"]) document.querySelector(s).classList.remove("is-disabled");
    });
    await addScripts(page, "src/otd-common.js", ...scripts, "src/emoji-picker.js", "src/gif-picker.js", "src/modern-composer.js");
    await page.waitForSelector('.otd-compose-button[data-otd-button="gif"]');
}
const box = async locator => {
    const { x, y, width, height } = await locator.boundingBox();
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), right: Math.round(x + width), bottom: Math.round(y + height) };
};
const title = page => page.locator(".js-compose-title");
const send = page => page.locator(".js-send-button");

test("X's words for TweetDeck's, also when TweetDeck writes its own again", async ({ page }) => {
    await openComposer(page);
    await expect(title(page)).toHaveText("New post");
    await expect(send(page)).toHaveText("Post");
    await expect(page.locator(".app-header .tweet-button .label")).toHaveText("Post");
    await expect(page.locator("textarea.js-compose-text")).toHaveAttribute("placeholder", "What's happening?");

    const write = (selector, text) => page.evaluate(([selector, text]) => OTD.jQuery()(selector).text(text), [selector, text]);
    await write(".js-compose-title", "New message");
    await expect(title(page)).toHaveText("New message");
    await write(".js-compose-title", "Edit scheduled Tweet");
    await expect(title(page)).toHaveText("Edit scheduled post");
    await write(".js-send-button", "Send message");
    await expect(send(page)).toHaveText("Send message");
    await write(".js-send-button", "Tweet");
    await expect(send(page)).toHaveText("Post");

    // a date picked: "Schedule" on the button, the date over the text box
    const schedule = page.locator(".js-schedule-button");
    await expect(schedule).toHaveAttribute("aria-label", "Schedule");
    await write(".js-send-button", "Tweet at 10:00");
    await write(".js-schedule-button-label", "25 Dec, 10:00");
    await expect(send(page)).toHaveText("Schedule");
    await expect(schedule).toContainText("25 Dec, 10:00");
    await expect.poll(async () => (await box(schedule)).bottom <= (await box(page.locator("textarea.js-compose-text"))).y).toBe(true);
    // and back in the row when it's taken off
    await write(".js-schedule-button-label", "Schedule Tweet");
    await expect(page.locator(".js-schedule-button-label")).toHaveText("Schedule");
    await expect.poll(async () => (await box(schedule)).y > (await box(page.locator("textarea.js-compose-text"))).bottom).toBe(true);
});

test("a wider panel, its buttons one row of icons under the text box with \"Post\" at its end", async ({ page }) => {
    await openComposer(page);
    expect((await box(page.locator(".drawer"))).width).toBe(360);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector(".app-content")).transform)).toBe("matrix(1, 0, 0, 1, 360, 0)");

    const row = [".js-add-image-button", '[data-otd-button="emoji"]', '[data-otd-button="gif"]', ".js-schedule-button", ".js-dm-button"];
    const boxes = [];
    for(const selector of row) boxes.push(await box(page.locator(`.js-docked-compose ${selector}`)));
    const post = await box(send(page));
    for(const [i, b] of boxes.entries()) {
        expect([b.width, b.height], row[i]).toEqual([34, 34]);
        expect(b.y, row[i]).toBe(boxes[0].y);
        if(i) expect(b.x, row[i]).toBeGreaterThanOrEqual(boxes[i - 1].right);
    }
    expect(post.x).toBeGreaterThan(boxes.at(-1).right);
    expect(Math.abs((post.y + post.height / 2) - (boxes[0].y + 17))).toBeLessThanOrEqual(1);
    expect(boxes[0].y).toBeGreaterThan((await box(page.locator("textarea.js-compose-text"))).bottom);
    // TweetDeck's hidden ones stay hidden
    await expect(page.locator(".js-tweet-button")).toBeHidden();
    await expect(page.locator(".js-compose-message-recipient-container")).toBeHidden();
    // an icon still has its name
    await expect(page.locator(".js-add-image-button")).toHaveAttribute("title", "Add image");

    // a panel opens under the row
    await page.click('[data-otd-button="emoji"]');
    await expect.poll(async () => (await box(page.locator(".otd-emoji-panel"))).y).toBeGreaterThan(post.bottom);
});

test("OTDmodernComposer=0: TweetDeck's own panel", async ({ page }) => {
    await openComposer(page, { storage: { OTDmodernComposer: "0" } });
    await expect(title(page)).toHaveText("New Tweet");
    await expect(page.locator("html")).not.toHaveClass(/otd-composer/);
    expect((await box(page.locator(".drawer"))).width).toBe(270);
});
