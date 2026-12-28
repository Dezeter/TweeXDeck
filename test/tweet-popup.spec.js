// A link to a tweet clicked in TweeXDeck (tweet-popup.js) opens it in a window over the columns, with its replies and
// reply box, in TweetDeck's own view of an opened tweet, not on x.com in a new tab.
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, addAccount } = require("./helpers");

test.use({ locale: "en-US", viewport: { width: 1200, height: 900 } });

// TweetDeck with its clicks' handling, an account, the tweets X would answer with and a page of links to them
async function open(page, storage) {
    await openPage(page, { storage });
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await addScripts(page, "src/otd-common.js", "src/tweet-popup.js");
    await page.evaluate(() => {
        const user = (id, screenName) => ({ id_str: id, screen_name: screenName, name: screenName, profile_image_url_https: "", entities: {} });
        const alice = user("10", "alice"), bob = user("20", "bob");
        const tweet = (id, author, text, reply) => ({ id_str: id, full_text: text, text, created_at: new Date(1790000000000 + Number(id) * 1000).toUTCString(), source: "web", user: author,
            favorite_count: 3, retweet_count: 1, reply_count: 1, entities: { hashtags: [], user_mentions: [], symbols: [], urls: [] },
            ...(reply ? { in_reply_to_status_id_str: reply[0], in_reply_to_user_id_str: reply[1].id_str, in_reply_to_screen_name: reply[1].screen_name } : {}) });
        const tweets = { 100: tweet("100", alice, "the linked post"), 101: tweet("101", bob, "a reply to it", ["100", alice]) };
        const bus = window.__require(0);
        window.__shown = [];
        window.__client.show = (id, success, failure) => {
            window.__shown.push(id);
            setTimeout(() => tweets[id] ? success(window.__client.processTweet(tweets[id])) : failure(), 50);
        };
        window.__client.getConversation = id => setTimeout(() => bus.publish(`/tweets/conversation/${id}`, [id === "100"
            ? { ancestors: [], descendants: [window.__client.processTweet(tweets[101])], root: null }
            : { ancestors: [window.__client.processTweet(tweets[100])], descendants: [], root: null }]), 50);
        window.__account.isContributor = () => false;
        TD.storage.accountController = { get: () => window.__account, getAll: () => [], getAccountsForService: () => [] };
        TD.controller.scheduler.schedulePeriodicTask = (period, run) => { setTimeout(run, 0); return 1; };
        TD.controller.columnManager = { get: () => null };
        TD.controller.stats = new Proxy({}, { get: () => () => {} });
        TD.ui.updates.init();
        // the app shown, and its component that makes reply boxes, as TweetDeck attaches it once logged in
        document.querySelector(".js-app").classList.remove("is-hidden");
        const modules = window.__require.m;
        window.__require(Object.keys(modules).find(id => String(modules[id]).includes('composeDrawerOpenClass: "hide-detail-view-inline"'))).attachTo(".js-app");
        window.__sent = [];
        bus(document).on("uiSendTweet", (e, data) => window.__sent.push({ text: data.text, to: data.inReplyToStatusId, type: data.type }));
        window.__composed = [];
        bus(document).on("uiComposeTweet", (e, data) => window.__composed.push({ type: data.type, to: data.inReplyTo?.id, inWindow: !!data.element?.closest(".otd-popup").length }));
        // as TweetDeck writes a link in a tweet (t.co in href), an answer of Grok's, and links that aren't to a tweet
        document.body.insertAdjacentHTML("beforeend", `<p id="links" style="position:fixed;top:0;left:0;z-index:5">
            <a id="tco" href="https://t.co/abc" data-full-url="https://x.com/alice/status/100?s=20" target="_blank">x.com/alice/status/100</a>
            <a id="grok" href="https://x.com/i/status/100" target="_blank">grok</a>
            <a id="gone" href="https://twitter.com/alice/status/999" target="_blank">gone</a>
            <a id="profile" href="https://x.com/alice" target="_blank">profile</a>
            <a id="likes" href="https://x.com/alice/status/100/likes" target="_blank">likes</a></p>`);
        // where the links would lead otherwise
        window.__followed = [];
        document.addEventListener("click", e => {
            const link = e.target.closest("#links a");
            if(!link) return;
            e.preventDefault();
            window.__followed.push(link.id);
        });
    });
}
const popup = page => page.locator(".otd-popup");

test("a link to a tweet opens it in a window, with its replies and reply box", async ({ page }) => {
    await open(page);
    await page.click("#tco");
    await expect(popup(page).locator(".js-tweet-detail .js-tweet-text")).toHaveText("the linked post");
    await expect(popup(page).locator(".js-replies-to .js-tweet-text")).toHaveText("a reply to it");
    await expect(popup(page).locator(".otd-popup-site")).toHaveAttribute("href", "https://x.com/alice/status/100?s=20");
    expect(await page.evaluate(() => window.__followed)).toEqual([]);

    // the reply box writes the reply here
    await popup(page).locator(".js-detail-view-inline").click();
    await expect.poll(() => page.evaluate(() => window.__composed)).toEqual([{ type: "reply", to: "100", inWindow: true }]);
});

// TweetDeck's reply box answers to .js-app: with the window outside it, nothing typed was seen and "Post" did nothing
test("a reply written in the window is sent", async ({ page }) => {
    await open(page);
    await page.click("#tco");
    await popup(page).locator(".js-detail-view-inline").click();
    await popup(page).locator("textarea").fill("hello there");
    await expect(popup(page).locator(".js-account-safeguard-checkbox")).toBeHidden();
    await popup(page).locator(".js-send-button-container button").click();
    await expect.poll(() => page.evaluate(() => window.__sent)).toEqual([{ text: "hello there", to: "100", type: "reply" }]);
});

test("a reply in the window opens in it too; ✕, Escape and a click beside it close it", async ({ page }) => {
    await open(page);
    await page.click("#grok");
    await popup(page).locator(".js-replies-to .js-tweet-text").click();
    await expect(popup(page).locator(".js-tweet-detail .js-tweet-text")).toHaveText("a reply to it");
    await expect(popup(page).locator(".js-replies-before .js-tweet-text")).toHaveText("the linked post");
    await expect(popup(page)).toHaveCount(1);
    await popup(page).locator(".otd-popup-close").click();
    await expect(popup(page)).toHaveCount(0);

    await page.click("#grok");
    await expect(popup(page).locator(".js-tweet-detail")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popup(page)).toHaveCount(0);

    await page.click("#grok");
    await expect(popup(page).locator(".js-tweet-detail")).toBeVisible();
    await popup(page).locator(".js-tweet-detail .js-tweet-text").click();
    await expect(popup(page)).toHaveCount(1);
    await page.mouse.click(1100, 450);
    await expect(popup(page)).toHaveCount(0);
});

test("a reply being typed stays at a click beside the window; the composer at the side closes it", async ({ page }) => {
    await open(page);
    await page.click("#tco");
    await expect(popup(page).locator(".js-tweet-detail")).toBeVisible();
    await popup(page).locator(".js-detail-content").evaluate(el => el.insertAdjacentHTML("beforeend", "<textarea>half a reply</textarea>"));
    await page.mouse.click(1100, 450);
    await popup(page).locator("textarea").focus();
    await page.keyboard.press("Escape");
    await expect(popup(page)).toHaveCount(1);
    await page.evaluate(() => window.__require(0)(document).trigger("uiDockedComposeTweet", { type: "reply" }));
    await expect(popup(page)).toHaveCount(0);
});

test("a tweet that can't be had says so; other links and Ctrl+click go where they did", async ({ page }) => {
    await open(page);
    await page.click("#gone");
    await expect(popup(page).locator(".otd-popup-note")).toContainText("Couldn't open this post");
    await page.keyboard.press("Escape");

    await page.click("#profile");
    await page.click("#likes");
    await page.click("#tco", { modifiers: ["Control"] });
    await expect(popup(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__followed)).toEqual(["profile", "likes", "tco"]);
});

test("an answer that never comes is given up on", async ({ page }) => {
    await page.clock.install();
    await open(page);
    await page.evaluate(() => { window.__client.show = () => {}; });
    await page.click("#tco");
    await page.clock.runFor(14000);
    await expect(popup(page).locator(".otd-popup-note")).toHaveText("Loading…");
    await page.clock.runFor(2000);
    await expect(popup(page).locator(".otd-popup-note")).toContainText("Couldn't open this post");
});

test("OTDtweetPopup=0 leaves links to x.com", async ({ page }) => {
    await open(page, { OTDtweetPopup: "0" });
    await page.click("#tco");
    await expect(popup(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__followed)).toEqual(["tco"]);
});

// TweetDeck's "Columns" setting puts its widths on every column through classes of the body
for(const theme of ["light", "dark"]) {
    test(`the tweet takes the window's width in the ${theme} theme, whatever the columns' width`, async ({ page }) => {
        await open(page);
        await page.evaluate(theme => document.documentElement.classList.toggle("dark", theme === "dark"), theme);
        await page.click("#tco");
        await expect(popup(page).locator(".js-tweet-detail")).toBeVisible();
        for(const columns of ["", "is-narrow-columns", "is-medium-columns", "is-wide-columns", "is-wide-columns is-superwide-columns", "is-wide-columns is-superwide-columns is-flex-columns"]) {
            const widths = await page.evaluate(columns => {
                document.body.className = columns;
                return [".otd-popup", ".otd-popup .js-tweet-detail"].map(selector => Math.round(document.querySelector(selector).getBoundingClientRect().width));
            }, columns);
            expect(widths, columns).toEqual([600, 600]);
        }
    });
}
