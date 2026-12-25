const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addScripts } = require("./helpers");

// TweetDeck's left panel, a notice and a tweet box, then the script
async function open(page) {
    await openPage(page);
    await addTweetDeck(page);
    await page.evaluate(() => {
        document.body.insertAdjacentHTML("beforeend", `<div class="application">${TD.ui.template.render("topbar/app_header", {})}</div>
            <div class="activity-header"><div class="nbfc"> <a href="#"><b>Jon</b></a> liked </div></div>
            <div class="tweet-context"><div class="nbfc"> <a href="#">Liked</a> Retweeted </div></div>
            <div class="js-docked-compose"><div class="js-in-reply-to is-hidden"></div><textarea class="js-compose-text" placeholder="What's happening?"></textarea></div>`);
    });
    await addScripts(page, "src/otd-common.js", "src/ui-words.js");
}
const texts = (page, selector) => page.locator(selector).evaluateAll(list => list.map(e => e.textContent.replace(/\s+/g, " ").trim()));
const box = page => page.locator(".js-docked-compose textarea");

test.describe("in Russian", () => {
    test.use({ locale: "ru-RU" });
    test("the left panel and the notices are Russian, the tweet box says what it's for", async ({ page }) => {
        await open(page);
        await expect.poll(() => texts(page, ".app-header .app-nav-link-text")).toEqual(["Добавить колонку", "Свернуть", "Настройки"]);
        expect(await texts(page, ".app-header .tweet-button .label")).toEqual(["Новый пост"]);
        // names stay as they are, TweetDeck's data-title too
        expect(await texts(page, ".activity-header, .tweet-context")).toEqual(["Jon — лайк", "Liked — репост"]);
        await expect(page.locator(".app-header [data-title=Settings]")).toHaveCount(1);
        await expect(box(page)).toHaveAttribute("placeholder", "Что происходит?");
        await page.evaluate(() => {
            document.querySelector(".js-in-reply-to").classList.remove("is-hidden");
            document.body.append(document.createElement("i"));
        });
        await expect(box(page)).toHaveAttribute("placeholder", "Ваш ответ");
    });
});

test.describe("in English", () => {
    test.use({ locale: "en-US" });
    test("TweetDeck's words stay, a reply's box says so", async ({ page }) => {
        await open(page);
        await page.evaluate(() => {
            document.querySelector(".js-in-reply-to").classList.remove("is-hidden");
            document.body.append(document.createElement("i"));
        });
        await expect(box(page)).toHaveAttribute("placeholder", "Post your reply");
        expect(await texts(page, ".activity-header")).toEqual(["Jon liked"]);
    });
});
