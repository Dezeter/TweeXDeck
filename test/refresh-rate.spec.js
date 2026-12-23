const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts } = require("./helpers");

// how long TweetDeck waits before it asks again for a column of each kind, with what X usually leaves of its limit
async function periods(page, storage) {
    await openPage(page, { storage });
    await addTweetDeck(page);
    await addScripts(page, "src/otd-common.js", "src/refresh-rate.js");
    return page.evaluate(() => {
        const at = (feedType, remaining, reset = 900) => TD.controller.feedScheduler._calculatePeriod({ feedType, feeds: { a: 1 },
            rateLimitData: { rateLimitRemaining: remaining, rateLimitTotal: 500, rateLimitReset: Date.now() / 1000 + reset } });
        return { home: at("home", 500), interactions: at("interactions", 500), search: at("search", 180), spent: at("home", 5, 600), unknown: TD.controller.feedScheduler._calculatePeriod({ feedType: "home", feeds: {} }) };
    });
}

test("no column asks more often than every 30 s; a longer wait stays as TweetDeck has it", async ({ page }) => {
    const result = await periods(page);
    expect(result).toMatchObject({ home: 30, interactions: 30, search: 30, unknown: 45 });
    // the limit spent: till X gives it again
    expect(result.spent).toBeGreaterThan(500);
});

test("OTDcalmRefresh=0: TweetDeck's own pace", async ({ page }) => {
    expect(await periods(page, { OTDcalmRefresh: "0" })).toMatchObject({ home: 4, unknown: 45 });
});
