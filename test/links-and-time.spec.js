const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts, addAccount } = require("./helpers");

test.use({ locale: "ru-RU", timezoneId: "Europe/Moscow" });

async function open(page, storage) {
    await openPage(page, { storage });
    await addTweetDeck(page);
    await addScripts(page, "src/otd-common.js", "src/clean-links.js", "src/absolute-time.js");
    await addAccount(page);
}

// A tweet with a t.co link, as TweetDeck renders its text
const renderedLink = page => page.evaluate(() => {
    const text = "смотри https://t.co/abc123 и https://t.co/bad";
    const json = {
        id_str: "100", full_text: text, text, created_at: new Date().toUTCString(), source: "web",
        user: { id_str: "10", screen_name: "alice", name: "alice", profile_image_url_https: "", entities: {} },
        entities: { hashtags: [], user_mentions: [], symbols: [], urls: [
            { url: "https://t.co/abc123", expanded_url: "https://example.com/page?a=1&b=2", display_url: "example.com/page?a=1…", indices: [7, 26] },
            { url: "https://t.co/bad", expanded_url: "javascript:alert(1)", display_url: "bad", indices: [29, 45] },
        ] },
    };
    const chirp = window.__client.processTweet(json);
    const holder = document.createElement("div");
    holder.innerHTML = chirp.htmlText;
    return [...holder.querySelectorAll("a")].map(a => ({ href: a.getAttribute("href"), full: a.dataset.fullUrl ?? null, text: a.textContent }));
});

test("links in tweets go straight to the site, with t.co only for what isn't a web address", async ({ page }) => {
    await open(page);
    expect(await renderedLink(page)).toEqual([
        { href: "https://example.com/page?a=1&b=2", full: "https://example.com/page?a=1&b=2", text: "example.com/page?a=1…" },
        { href: "https://t.co/bad", full: "javascript:alert(1)", text: "bad" },
    ]);
});

test("a profile's website is the site's address", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(() => {
        const user = new TD.services.TwitterUser(window.__account).fromJSONObject({
            id_str: "10", screen_name: "alice", name: "Alice", url: "https://t.co/site", profile_image_url_https: "",
            entities: { url: { urls: [{ url: "https://t.co/site", expanded_url: "https://alice.example/", display_url: "alice.example" }] }, description: { urls: [] } },
        });
        const templates = Object.keys(TD.mustaches).filter(name => typeof TD.mustaches[name] === "string" && TD.mustaches[name].includes("prf-siteurl"));
        const holder = document.createElement("div");
        try {
            holder.innerHTML = TD.ui.template.render("twitter_profile", { twitterProfile: { profile: user }, profile: user, user });
        } catch(e) {
            return { error: e.message };
        }
        return {
            expanded: user.getExpandedURL(),
            templates: templates.map(name => TD.mustaches[name].includes('href="{{getExpandedURL}}" class="prf-siteurl')),
            rendered: [...holder.querySelectorAll("a.prf-siteurl")].map(a => a.getAttribute("href")),
        };
    });
    expect(result.expanded).toBe("https://alice.example/");
    expect(result.templates.length).toBeGreaterThan(0);
    expect(result.templates.every(Boolean)).toBe(true);
    expect(result.rendered).toEqual(["https://alice.example/"]);
});

// A post's own address, as "Copy link to this Tweet", its time and the quote's address give it, is x.com's; a link
// to a post at x.com (or www., mobile.) is a post's link, opened in TweeXDeck, as one at twitter.com is
test("a post's address is x.com's; a link to a post at x.com is a post's link, as at twitter.com", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(() => {
        const text = "см https://t.co/a и https://t.co/b";
        const json = {
            id_str: "100", full_text: text, text, created_at: new Date().toUTCString(), source: "web",
            user: { id_str: "10", screen_name: "alice", name: "alice", profile_image_url_https: "", entities: {} },
            entities: { hashtags: [], user_mentions: [], symbols: [], urls: [
                { url: "https://t.co/a", expanded_url: "https://x.com/bob/status/200", display_url: "x.com/bob/status/200", indices: [3, 17] },
                { url: "https://t.co/b", expanded_url: "https://twitter.com/carol/status/300", display_url: "twitter.com/carol/status/300", indices: [20, 34] },
            ] },
        };
        const chirp = window.__client.processTweet(json);
        const holder = document.createElement("div");
        holder.innerHTML = chirp.htmlText;
        return {
            url: chirp.getChirpURL(),
            links: [...holder.querySelectorAll("a")].map(a => ({ rel: a.getAttribute("rel"), tweet: a.dataset.tweetId ?? null })),
            ids: ["https://x.com/bob/status/200", "https://www.x.com/bob/status/200?s=20", "https://mobile.twitter.com/bob/status/200", "https://twitter.com/bob/status/200",
                "https://example.com/bob/status/200", "https://xx.com/bob/status/200", "https://x.com.example/bob/status/200"].map(url => TD.util.extractTweetIdFromPermalink(url) ?? null),
        };
    });
    expect(result.url).toBe("https://x.com/alice/status/100");
    expect(result.links).toEqual([{ rel: "tweet", tweet: "200" }, { rel: "tweet", tweet: "300" }]);
    expect(result.ids).toEqual(["200", "200", "200", "200", null, null, null]);
});

test("OTDcleanLinks=0 keeps t.co", async ({ page }) => {
    await open(page, { OTDcleanLinks: "0" });
    expect((await renderedLink(page))[0].href).toBe("https://t.co/abc123");
});

// today, earlier this year (a day that isn't today) and last year
const times = page => page.evaluate(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 5);
    const thisYear = new Date(now.getFullYear(), 2, now.getMonth() === 2 && now.getDate() === 3 ? 4 : 3, 14, 5);
    const lastYear = new Date(now.getFullYear() - 1, 11, 25, 14, 5);
    // the way TweetDeck refreshes the times of tweets on screen
    document.body.insertAdjacentHTML("beforeend", `<time class="js-timestamp" data-time="${lastYear.getTime()}"><a href="#">5m</a></time>`);
    TD.ui.updates.refreshTimestamps();
    return new Promise(resolve => requestAnimationFrame(() => setTimeout(() => resolve({
        today: TD.util.prettyDate(today),
        thisYear: TD.util.prettyDate(thisYear),
        lastYear: TD.util.prettyDate(lastYear),
        refreshed: document.querySelector("time.js-timestamp a").textContent,
        year: now.getFullYear() - 1,
    }), 50)));
});

test("tweet times as time and date when switched on", async ({ page }) => {
    await open(page, { OTDabsoluteTime: "1" });
    const result = await times(page);
    expect(result.today).toMatch(/^0?0:05$/);
    expect(result.thisYear).toContain("14:05");
    expect(result.thisYear).toMatch(/мар/);
    expect(result.lastYear).toMatch(new RegExp(`^25\\D12\\D${result.year}$`));
    // TweetDeck's own refresh of the times on screen gives the same
    expect(result.refreshed).toBe(result.lastYear);
});

test("relative times stay TweetDeck's by default", async ({ page }) => {
    await open(page);
    const result = await times(page);
    expect(result.thisYear).not.toContain("14:05");
    expect(result.refreshed).toBe(result.lastYear);
});

// TweetDeck's own times and its picker of a scheduled post's time
const clockTimes = (page, storage) => openPage(page, { storage }).then(async () => {
    await addTweetDeck(page, { css: true });
    await addScripts(page, "src/otd-common.js", "src/clock.js", "src/absolute-time.js");
    await addAccount(page);
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<div id="otd-picker" style="width: 300px"></div>'));
});
const written = page => page.evaluate(() => {
    const at = (hours, minutes) => { const d = new Date(); d.setHours(hours, minutes, 0, 0); return d; };
    const picker = new TD.components.ScheduledDatePicker(window.jQuery?.("#otd-picker") || OTD.jQuery()("#otd-picker"), { startDate: at(14, 5) });
    window.__picker = picker;
    return {
        opened: TD.util.prettyTimeString(at(14, 5)),
        today: TD.util.prettyTimeOfDayString(at(0, 7)),
        scheduled: TD.services.ScheduledTweetGroup.prototype.formattedTime.call({ time: at(14, 5) }),
        own: TD.util.prettyDate(at(0, 7)),
        hours: document.querySelector("#scheduled-hour").value,
    };
});

test.describe("in English", () => {
    test.use({ locale: "en-US" });

    test("24-hour clock: tweets, scheduled posts and the picker of their time", async ({ page }) => {
        await clockTimes(page, { OTDhour24: "1", OTDabsoluteTime: "1" });
        const times = await written(page);
        expect(times.opened).toMatch(/^14:05 · /);
        expect(times.today).toBe("00:07");
        expect(times.scheduled).toMatch(/^14:05 · /);
        expect(times.own).toBe("00:07");
        expect(times.hours).toBe("14");
        await expect(page.locator("#amPm")).toBeHidden();
        // typed as it's read on the clock
        const typed = async value => {
            await page.fill("#scheduled-hour", value);
            await page.locator("#scheduled-hour").dispatchEvent("change");
            return page.evaluate(() => [window.__picker.getDate().getHours(), window.__picker.getDate().getMinutes(), document.querySelector("#scheduled-hour").value]);
        };
        expect(await typed("21")).toEqual([21, 5, "21"]);
        expect(await typed("9")).toEqual([9, 5, "9"]);
        expect(await typed("0")).toEqual([0, 5, "0"]);
        expect(await typed("26")).toEqual([2, 5, "02"]);
    });

    test("without it TweetDeck's AM and PM stay", async ({ page }) => {
        await clockTimes(page, {});
        const times = await written(page);
        expect(times.opened).toMatch(/^2:05pm · /i);
        expect(times.scheduled).toMatch(/^2:05 PM · /);
        expect(times.hours).toBe("2");
        await expect(page.locator("#amPm")).toBeVisible();
    });
});
