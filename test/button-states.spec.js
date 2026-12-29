// Buttons in all their states: TweetDeck's spinners, the check after sending and the ring a click leaves
// (modern-look.js), its plain buttons in the dark theme (theme.js), and the extension's own buttons, which
// TweetDeck's rules for every button would paint white there
const { test, expect } = require("@playwright/test");
const { openPage, addTweetDeck, addAccount, addScripts } = require("./helpers");

test.use({ locale: "en-US", viewport: { width: 900, height: 900 } });

async function open(page, html, { dark = true, scripts = [] } = {}) {
    await openPage(page, {});
    await addTweetDeck(page, { css: true });
    await addAccount(page);
    await page.evaluate(dark => {
        document.documentElement.classList.toggle("dark", dark);
        TD.settings.getTheme = () => dark ? "dark" : "light";
        TD.settings.setTheme = () => {};
    }, dark);
    await addScripts(page, "src/otd-common.js", "src/modern-look.js", "src/theme.js", ...scripts);
    await page.evaluate(html => {
        document.body.innerHTML = `<div style="padding:40px">${html}</div>`;
        document.body.style.overflow = "auto";
    }, html);
}
const look = locator => locator.evaluate(el => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color, shadow: style.boxShadow };
});
const middle = box => [box.x + box.width / 2, box.y + box.height / 2];
const WHITE = "rgb(255, 255, 255)";

for(const theme of ["dark", "light"]) {
    test(`the ring while a post goes and the check after it are in the middle of the button, ${theme} theme`, async ({ page }) => {
        await open(page, "", { dark: theme === "dark" });
        await page.evaluate(() => {
            document.body.innerHTML = `<div style="width:360px">${TD.ui.template.render("compose/docked_compose", { isInlineCompose: true })}</div>`;
        });
        const button = page.locator(".js-send-button");
        // a line of text, as TweetDeck has it in the dark theme, Firefox measures from elsewhere than Chromium does
        await expect(page.locator(".js-send-button-container")).toHaveCSS("display", "inline-flex");
        // as TweetDeck's spinner has it while the post goes, and once it's out
        for(const [classes, shown] of [[["spinner-button-is-active", "text-hidden", "is-disabled"], ".js-spinner-button-active"], [["text-hidden"], ".js-compose-sending-success"]]) {
            await page.evaluate(([classes, shown]) => {
                const container = document.querySelector(".js-send-button-container");
                container.querySelector(".js-send-button").classList.remove("spinner-button-is-active", "text-hidden", "is-disabled");
                container.querySelector(".js-send-button").classList.add(...classes);
                for(const icon of container.querySelectorAll("i")) icon.classList.toggle("is-hidden", !icon.matches(shown));
            }, [classes, shown]);
            const icon = page.locator(shown);
            await expect(icon).toBeVisible();
            const [x, y] = middle(await button.boundingBox()), [iconX, iconY] = middle(await icon.boundingBox());
            expect(Math.abs(iconX - x), shown).toBeLessThan(1);
            expect(Math.abs(iconY - y), shown).toBeLessThan(1);
            await expect(button).toHaveCSS("opacity", "1");
        }
    });
}

test("TweetDeck's GIF spinners are a ring of the extension's, on follow buttons too", async ({ page }) => {
    const spinners = ["spinner-small", "spinner-large", "spinner-small-trans", "gap-chirp-spinner", "processing-video-spinner"];
    await open(page, `${spinners.map(name => `<div class="${name}">&nbsp;</div>`).join("")}<button class="btn"><span class="btn-loader"><span><img alt="Loading…"></span></span></button>`);
    for(const name of spinners) await expect(page.locator(`.${name}`)).toHaveCSS("background-image", /svg\+xml/);
    await expect(page.locator(".btn-loader img")).toHaveCSS("opacity", "0");
    await expect(page.locator(".btn-loader span")).toHaveCSS("background-image", /svg\+xml/);
});

for(const theme of ["dark", "light"]) {
    test(`the picture viewer has one ring, none once its background is taken away, ${theme} theme`, async ({ page }) => {
        await open(page, "", { dark: theme === "dark" });
        await page.evaluate(() => {
            const viewer = Object.values(TD.mustaches).find(template => template.includes("js-mediatable ovl-block"));
            document.body.innerHTML = `<div class="application js-app"><div class="js-modals-container">${viewer}</div></div>`;
        });
        const viewer = page.locator(".med-embeditem");
        await expect(viewer).toHaveCSS("background-image", /svg\+xml/);
        await expect(viewer).toHaveCSS("background-repeat", "no-repeat");
        await expect(viewer).toHaveCSS("background-position", "50% 50%");
        // a background of its own, a rule's or the element's, resets the no-repeat with the GIF
        await page.addStyleTag({ content: ".js-mediatable .med-embeditem { background: #222; }" });
        await expect(viewer).toHaveCSS("background-repeat", "no-repeat");
        await viewer.evaluate(element => { element.style.background = "none"; });
        await expect(viewer).toHaveCSS("background-image", "none");
    });
}

test("a click leaves no ring on a button, the keyboard's Tab still gives one", async ({ page }) => {
    await open(page, `<button class="Button Button--primary" id="one">Retweet</button> <button class="btn" id="two">Cancel</button>`);
    for(const id of ["#one", "#two"]) {
        await page.locator(id).click();
        await expect(page.locator(id)).toBeFocused();
        await expect(page.locator(id)).toHaveCSS("box-shadow", "none");
    }
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator("#one")).toBeFocused();
    await expect(page.locator("#one")).toHaveCSS("outline-style", "solid");
    await expect(page.locator("#one")).toHaveCSS("outline-width", "2px");
});

for(const theme of ["dark", "light"]) {
    test(`TweetDeck's buttons switched off don't light up under the pointer, ${theme} theme`, async ({ page }) => {
        const kinds = ["Button", "btn", "btn btn-on-dark", "Button Button--tertiary btn-on-dark"];
        await open(page, kinds.map((name, i) => `<button class="${name} is-disabled" id="b${i}">Text</button> <button class="${name}" id="on${i}">Text</button>`).join("<br>"), { dark: theme === "dark" });
        for(let i = 0; i < kinds.length; i++) {
            const off = page.locator(`#b${i}`);
            await page.mouse.move(0, 0);
            await page.waitForTimeout(300);
            const before = await look(off);
            await off.hover({ force: true });
            await page.waitForTimeout(300);
            expect(await look(off), kinds[i]).toEqual(before);
            // and no white ones in the dark theme, where TweetDeck's are
            if(theme === "dark") for(const button of [off, page.locator(`#on${i}`)]) expect((await look(button)).background, kinds[i]).not.toBe(WHITE);
        }
    });
}

for(const theme of ["dark", "light"]) {
    test(`an action under a tweet loses its colour once the pointer is gone, a liked one keeps it, ${theme} theme`, async ({ page }) => {
        const action = (rel, icon) => `<li class="tweet-action-item pull-left"><a class="tweet-action" href="#" rel="${rel}"><i class="js-icon-${rel} icon icon-${icon} icon-${rel}-toggle txt-center"></i></a></li>`;
        const tweet = (id, state) => `<article class="stream-item"><div id="${id}" class="js-tweet tweet ${state}"><ul class="tweet-actions full-width cf">${action("reply", "reply")}${action("retweet", "retweet")}${action("favorite", "favorite")}</ul></div></article>`;
        await open(page, `<div class="application js-app"><div class="chirp-container">${tweet("plain", "")}${tweet("liked", "is-favorite is-retweet")}</div></div>`, { dark: theme === "dark" });
        const color = (id, rel) => page.locator(`#${id} [rel=${rel}] i`).evaluate(i => getComputedStyle(i).color);
        for(const rel of ["reply", "retweet", "favorite"]) {
            await page.mouse.move(0, 0);
            const grey = await color("plain", rel);
            await page.locator(`#plain [rel=${rel}]`).click();
            await expect.poll(() => color("plain", rel)).not.toBe(grey);
            await page.mouse.move(0, 0);
            await expect.poll(() => color("plain", rel), rel).toBe(grey);
        }
        for(const rel of ["retweet", "favorite"]) {
            const own = await color("liked", rel);
            expect(own, rel).not.toBe(await color("plain", rel));
            await page.locator(`#liked [rel=${rel}]`).click();
            await page.mouse.move(0, 0);
            await page.waitForTimeout(300);
            expect(await color("liked", rel), rel).toBe(own);
        }
    });
}

test("the extension's own buttons keep their look once clicked, and aren't white switched off", async ({ page }) => {
    // [what they're in, their class]
    const buttons = [
        ["otd-account-access", "otd-account-access-open"], ["otd-account-access", "otd-account-access-close"],
        ["otd-emoji-panel", "otd-emoji"], ["otd-emoji-panel", "otd-emoji-tab"], ["otd-gif-panel", "otd-gif"], ["otd-gif-panel", "otd-gif-more"],
        ["otd-grok-panel", "otd-grok-btn"], ["otd-grok-panel", "otd-grok-send"], ["otd-grok-panel", "otd-grok-chip"], ["otd-grok-panel", "otd-grok-item"],
        ["otd-grok-panel", "otd-grok-drop"], ["otd-grok-panel", "otd-grok-action-btn"], ["otd-article-overlay", "otd-article-close"],
    ];
    const html = buttons.map(([outer, name]) => `<div class="${outer}" style="position:static;display:block;opacity:1;transform:none;width:auto;height:auto;max-height:none"><button class="${name}">x</button></div>`).join("");
    await open(page, html, { scripts: ["src/account-access.js", "src/emoji-picker.js", "src/gif-picker.js", "src/grok-chat.js", "src/x-articles.js"] });
    for(const [, name] of buttons) {
        const button = page.locator(`button.${name}`);
        await page.mouse.move(0, 0);
        await page.waitForTimeout(250);
        const before = await look(button);
        expect(before.background, name).not.toBe(WHITE);
        await button.click();
        await page.mouse.move(0, 0);
        await expect(button).toBeFocused();
        await page.waitForTimeout(250);
        expect(await look(button), name).toEqual(before);
        await button.evaluate(el => { el.disabled = true; });
        await page.waitForTimeout(250);
        expect((await look(button)).background, name).not.toBe(WHITE);
    }
});
