// The notifications column on the side (side-notifications.js): "Notifications" in TweetDeck's left menu slides it out
// over the columns, with a count of what's new; TweetDeck's own column markup, its column manager stubbed
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addAccount, addScripts } = require("./helpers");

test.use({ locale: "ru-RU", viewport: { width: 1100, height: 700 } });

const avatar = color => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="${color}"/><circle cx="24" cy="19" r="9" fill="#fff"/><path d="M7 48a17 15 0 0 1 34 0z" fill="#fff"/></svg>`);

// a home column and, unless `notifications` is false, a notifications column after it
async function openDeck(page, { storage, notifications = true, scripts = [] } = {}) {
    await openPage(page, { storage });
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await page.evaluate(([avatars, notifications]) => {
        const user = (screen_name, i) => ({ id_str: String(10 + i), screen_name: screen_name.toLowerCase(), name: screen_name, profile_image_url_https: avatars[i % avatars.length], entities: {} });
        const tweet = (id, name, text, i) => window.__client.processTweet({ id_str: id, full_text: text, text: "", created_at: new Date(Date.now() - i * 6e5).toUTCString(), source: "web", user: user(name, i), entities: { hashtags: [], symbols: [], urls: [], user_mentions: [] } });
        const column = (key, type, title, icon, tweets) => `<section class="js-column column ${type}" data-column="${key}"><div class="js-column-holder column-holder"><div class="column-panel flex flex-column height-p--100">${TD.ui.template.render("column/column_header", { columntitle: title, columniconclass: icon })}<div class="column-content flex-auto position-rel flex flex-column height-p--100"><div class="js-column-scroller column-scroller scroll-v"><div class="js-chirp-container chirp-container">${tweets.map(t => t.render({})).join("")}</div></div></div></div></div></section>`;
        window.__column = (key, type, title, icon, tweets) => column(key, type, title, icon, tweets);
        window.__tweet = tweet;
        window.__home = column("home", "column-type-home", "Home", "icon-home", [tweet("1", "Alice", "Первый твит в ленте", 0), tweet("2", "Bob", "Второй твит", 1)]);
        // as TweetDeck draws its notifications column: no class of its own, the header's icon says what it is
        window.__mine = () => column("n1", "", "Notifications", "icon-notifications", [tweet("101", "Carol", "@me отличная работа!", 2), tweet("102", "Dave", "@me а когда релиз?", 3)]);
        document.body.innerHTML = `<div class="application js-app">${TD.ui.template.render("topbar/app_header", {})}<div class="js-app-content app-content"><div class="js-app-columns-container app-columns-container scroll-h" id="container"><div class="js-app-columns app-columns">${window.__home}${notifications ? window.__mine() : ""}</div></div></div></div>`;
        // the columns' list in the left menu, as TweetDeck draws it
        const item = (key, title, icon) => `<li class="js-column-nav-menu-item column-nav-item" data-column="${key}"><a class="column-nav-link link-clean cf padding-h--16" data-column="${key}"><div class="obj-left"><i class="icon ${icon} icon-medium"></i></div><div class="nbfc hide-condensed">${title}</div></a></li>`;
        document.querySelector(".js-column-nav").innerHTML = `<div class="js-column-nav-list"><ul>${item("home", "Home", "icon-home")}${notifications ? item("n1", "Notifications", "icon-notifications") : ""}</ul></div>`;
        // what TweetDeck does to add one: the column manager makes it and its DOM goes at the end of the row
        TD.storage.accountController.getPreferredAccount = () => ({ getKey: () => "twitter:1" });
        window.__made = [];
        TD.controller.columnManager.makeColumnFor = options => (window.__made.push(options), options);
        TD.controller.columnManager.addColumnToUI = () => document.querySelector(".js-app-columns").insertAdjacentHTML("beforeend", window.__mine());
    }, [["#7a5cd6", "#1f6f8b", "#e0245e", "#17bf63"].map(avatar), notifications]);
    await addScripts(page, "src/otd-common.js", ...scripts, "src/side-notifications.js");
    await page.waitForSelector(".otd-notif-nav", { state: "attached" });
}
// the column sent to the side by its header's button, the panel closed
const dock = page => column(page).locator(".otd-side-dock").click();

const bell = page => page.locator(".otd-notif-nav");
const badge = page => page.locator(".otd-notif-badge");
const column = page => page.locator('.column[data-column="n1"]');
const box = async locator => {
    const { x, y, width, height } = await locator.boundingBox();
    return [Math.round(x), Math.round(y), Math.round(width), Math.round(height)];
};
const addNew = (page, ...ids) => page.evaluate(ids => {
    const list = document.querySelector('[data-column="n1"] .js-chirp-container');
    for(const id of ids) list.insertAdjacentHTML("afterbegin", window.__tweet(id, "Erin", `@me новое ${id}`, 1).render({}));
}, ids);

test("the button takes the column out of the row and slides it out over the others, and back", async ({ page }) => {
    await openDeck(page);
    // in its column until sent to the side: its icon among the columns' is enough there
    await expect(column(page)).toBeVisible();
    await expect(bell(page)).toBeHidden();
    const row = await box(column(page));
    await dock(page);
    expect(await page.evaluate(() => document.querySelector(".app-navigator").firstElementChild.className)).toContain("otd-notif-nav");
    await expect(bell(page)).toContainText("Уведомления");

    await bell(page).click();
    await expect(column(page)).toBeVisible();
    await expect(bell(page)).toHaveAttribute("aria-expanded", "true");
    // the one there is, not another
    expect(await page.evaluate(() => window.__made)).toEqual([]);
    // at the left menu's side, the whole height, over the first column, which keeps its place
    await expect.poll(() => box(column(page))).toEqual([200, 0, 380, 700]);
    expect((await box(page.locator('.column[data-column="home"]')))[0]).toBeLessThan(220);
    expect(row[0]).toBeGreaterThan(400);
    await expect(column(page).locator("article")).toHaveCount(2);
    // its own icon among the columns' gives way to the button
    await expect(page.locator('.js-column-nav-list li[data-column="n1"]')).toBeHidden();
    await expect(page.locator('.js-column-nav-list li[data-column="home"]')).toBeVisible();

    await bell(page).click();
    await expect(column(page)).toBeHidden();
    // not back in the row: the side is where it is now
    await page.reload();
    await openDeck(page);
    await expect(column(page)).toBeHidden();

    // back to the columns by its header's button, and to the side again from there
    await bell(page).click();
    await column(page).locator(".otd-side-undock").click();
    await expect(column(page)).toBeVisible();
    expect((await box(column(page)))[0]).toBeGreaterThan(400);
    await expect(page.locator('.js-column-nav-list li[data-column="n1"]')).toBeVisible();
    await expect(column(page).locator(".otd-side-undock")).toBeHidden();
    await column(page).locator(".otd-side-dock").click();
    await expect(column(page)).toBeHidden();
    await expect(page.locator(".otd-side-dock")).toHaveCount(1);
});

test("the count of what came since it was last open", async ({ page }) => {
    await openDeck(page);
    await expect(badge(page)).toBeHidden();
    await addNew(page, "103");
    // in its column, what's new is in sight
    await expect(badge(page)).toBeHidden();

    await dock(page);
    await addNew(page, "104", "105");
    await expect(badge(page)).toHaveText("2");
    // the count is there after a reload too
    await page.evaluate(() => { window.__kept = document.querySelector('[data-column="n1"] .js-chirp-container').innerHTML; });
    const kept = await page.evaluate(() => window.__kept);
    await page.reload();
    await openDeck(page);
    await page.evaluate(html => { document.querySelector('[data-column="n1"] .js-chirp-container').innerHTML = html; }, kept);
    await expect(badge(page)).toHaveText("2");

    await bell(page).click();
    await expect(badge(page)).toBeHidden();
    // open: what comes is seen
    await addNew(page, "106");
    await bell(page).click();
    await expect(badge(page)).toBeHidden();
});

test("closed by Esc and by a click on another column, not by one inside it", async ({ page }) => {
    await openDeck(page);
    await dock(page);
    await bell(page).click();
    await column(page).locator("article").first().click({ position: { x: 100, y: 20 } });
    await expect(column(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(column(page)).toBeHidden();

    await bell(page).click();
    await page.mouse.click(800, 500);
    await expect(column(page)).toBeHidden();

    // an opened tweet in it is TweetDeck's to close first
    await bell(page).click();
    await page.evaluate(() => document.querySelector('[data-column="n1"]').classList.add("is-shifted-1"));
    await page.keyboard.press("Escape");
    await expect(column(page)).toBeVisible();
});

test("TweetDeck going to its column opens it, to another closes it; the drawer moves it with the columns", async ({ page }) => {
    await openDeck(page);
    await dock(page);
    const go = data => page.evaluate(data => OTD.jQuery()(document).trigger("uiColumnFocus", data), data);
    await go({ columnKey: "n1" });
    await expect(column(page)).toBeVisible();
    await go({ index: 0 });
    await expect(column(page)).toBeHidden();
    await go({ index: 1 });
    await expect(column(page)).toBeVisible();

    // as TweetDeck opens a drawer: the columns' part moves right, the panel with it
    await page.evaluate(() => { document.querySelector(".js-app-content").style.cssText = "transform: translateX(270px); transition: none"; });
    await expect.poll(async () => (await box(column(page)))[0]).toBe(470);
});

test("no notifications column yet: TweetDeck's own is added, on the side", async ({ page }) => {
    await openDeck(page, { notifications: false });
    await bell(page).click();
    expect(await page.evaluate(() => window.__made)).toEqual([{ type: "interactions", service: "twitter", accountKey: "twitter:1" }]);
    await expect.poll(() => box(column(page))).toEqual([200, 0, 380, 700]);
});

// the column isn't drawn in the same moment it's asked for
test("asked for again before it's drawn: not made twice, and opens as it's drawn", async ({ page }) => {
    await openDeck(page, { notifications: false });
    await page.evaluate(() => {
        TD.controller.columnManager.addColumnToUI = () => setTimeout(() => document.querySelector(".js-app-columns").insertAdjacentHTML("beforeend", window.__mine()), 500);
    });
    await bell(page).click();
    await bell(page).click();
    await expect.poll(() => box(column(page))).toEqual([200, 0, 380, 700]);
    expect(await page.evaluate(() => window.__made.length)).toBe(1);
    // there now: the button closes and opens it, and makes no other
    await bell(page).click();
    await expect(column(page)).toBeHidden();
    await bell(page).click();
    await expect(column(page)).toBeVisible();
    expect(await page.evaluate(() => window.__made.length)).toBe(1);
});

// what the columns here are made after: TweetDeck's own code, not what its names suggest
test("TweetDeck's notifications column has no type class, only its icon", async ({ page }) => {
    await openPage(page);
    await addTweetDeck(page);
    await addAccount(page);
    expect(await page.evaluate(() => {
        const utils = Object.values(window.__require.c).map(m => m.exports?.default || m.exports).find(e => e?.getColumnClassByColumn);
        const column = TD.controller.columnManager.makeColumnFor({ type: "interactions", service: "twitter", accountKey: "twitter:1" });
        return [utils.getColumnClassByColumn(column) ?? "", utils.getColumnIconClassByColumn(column)];
    })).toEqual(["", "icon-notifications"]);
});

test("OTDsideNotifications=0: no button, the column as it was", async ({ page }) => {
    await openPage(page, { storage: { OTDsideNotifications: "0", OTDnotifDock: "1" } });
    await addTweetDeck(page, { css: true });
    await page.evaluate(() => {
        document.body.innerHTML = `<div class="application">${TD.ui.template.render("topbar/app_header", {})}<div class="app-content"><div class="app-columns"><section class="js-column column" data-column="n1"><header class="column-header"><i class="column-type-icon icon icon-notifications"></i></header></section></div></div></div>`;
    });
    await addScripts(page, "src/otd-common.js", "src/side-notifications.js");
    await page.waitForTimeout(200);
    await expect(page.locator(".otd-notif-nav")).toHaveCount(0);
    await expect(column(page)).toBeVisible();
});
