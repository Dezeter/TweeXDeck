// TweetDeck's composer ("New Tweet") as x.com has it now: the panel in the columns' colour and wider, a text box
// without a frame, its buttons (image, emoji, GIF, schedule, direct message) a row of icons under a hairline with
// "Post" at its end, and X's words for TweetDeck's: "New post", "Post", "Schedule". The composer stays TweetDeck's own,
// with everything it does; only drawn differently. Loaded by injection.js after otd-common.js. Switch "modernComposer".
(() => {
    if(!OTD.isOn("modernComposer")) return;
    document.documentElement.classList.add("otd-composer");

    // TweetDeck writes these itself, again with each change of what's composed
    const NAMES = {
        // ("Tweet>" is a typo in TweetDeck's template)
        "New Tweet": "New post", "Edit scheduled Tweet": "Edit scheduled post", "Tweet": "Post", "Tweet>": "Post", "Schedule Tweet": "Schedule",
        "Ready to Tweet?": "Ready to post?", "Tweet your reply": "Post your reply", "Add another Tweet": "Add another post",
    };
    const TEXTS = ".js-compose-title, .js-send-button, .js-schedule-button-label, .js-account-safeguard-text, .app-header .tweet-button .label, .js-tweet-button .label";
    // "Tweet at 10:00": x.com's button says "Schedule", and when is over the text box (the schedule button)
    const renamed = text => NAMES[text] || (text.startsWith("Tweet at ") ? "Schedule" : text);
    const inComposer = ".js-docked-compose, .js-inline-reply";

    function words() {
        for(const node of document.querySelectorAll(TEXTS)) {
            const text = node.textContent.trim();
            const name = renamed(text);
            if(name !== text) node.textContent = name;
        }
        for(const box of document.querySelectorAll("textarea.js-compose-text")) {
            const name = renamed(box.placeholder);
            if(name !== box.placeholder) box.placeholder = name;
        }
        // "Tweet (Ctrl+Enter)", "Your Tweet is too long"
        for(const button of document.querySelectorAll(".js-send-button[data-original-title]")) {
            const title = button.getAttribute("data-original-title");
            const name = title.replace(/^Tweet\b/, "Post").replace(/\bTweet\b/g, "post");
            if(name !== title) button.setAttribute("data-original-title", name);
        }
        for(const composer of document.querySelectorAll(".js-docked-compose")) {
            // the icons' names, for the pointer and screen readers
            for(const button of composer.querySelectorAll(".js-add-image-button, .js-schedule-button, .js-dm-button, .js-tweet-button, .otd-compose-button")) {
                const name = button.querySelector(".label")?.textContent.trim();
                if(!name || button.getAttribute("aria-label") === name) continue;
                button.setAttribute("aria-label", name);
                button.title = name;
            }
            // a date picked: the schedule button says it
            const schedule = composer.querySelector(".js-schedule-button");
            const label = schedule?.querySelector(".label")?.textContent.trim();
            schedule?.classList.toggle("otd-scheduled", !!label && label !== "Schedule" && label !== "Schedule Tweet");
        }
    }
    OTD.watch(words);
    // the title and the button's text change without a new element
    new MutationObserver(records => {
        if(records.some(r => (r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest(inComposer))) words();
    }).observe(document.documentElement, { childList: true, characterData: true, subtree: true });

    const icon = shape => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${shape}</svg>`)}")`;
    // Lucide's image, smile and feather
    const IMAGE = icon("<rect width='18' height='18' x='3' y='3' rx='2' ry='2'/><circle cx='9' cy='9' r='2'/><path d='m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'/>");
    const SMILE = icon("<circle cx='12' cy='12' r='10'/><path d='M8 14s1.5 2 4 2 4-2 4-2'/><line x1='9' x2='9.01' y1='9' y2='9'/><line x1='15' x2='15.01' y1='9' y2='9'/>");
    const FEATHER = icon("<path d='M14.086 18.412A2 2 0 0112.67 19H5v-7.672a2 2 0 01.586-1.414L11.75 3.75a6 6 0 118.49 8.49z'/><path d='M16 8 2 22'/><path d='M17.488 15H9'/>");
    const mask = shape => `background: currentColor; -webkit-mask: ${shape} center / contain no-repeat; mask: ${shape} center / contain no-repeat;`;

    const ON = "html.otd-composer";
    const C = `${ON} .drawer .compose.js-docked-compose`;
    const IN = `${C} .antiscroll-inner`;
    // the buttons of the row under the box
    const TOOLS = [`${IN} > .js-add-image-button`, `${IN} > .otd-compose-button`, `${IN} .js-scheduler > .btn`, `${IN} .js-tweet-type-button > .btn`];
    const tools = (suffix = "") => TOOLS.map(tool => tool + suffix).join(", ");

    OTD.addStyle(`
        /* wider than TweetDeck's 270px: the drawer, and how far it moves the columns */
        ${ON} .drawer[data-drawer="compose"] { width: 360px; left: -360px; }
        ${ON} .app-content.is-open:has(> .drawer[data-drawer="compose"]:not(.is-hidden)) { transform: translateX(360px) !important; margin-right: 360px !important; }

        ${C}, ${C} .old-composer-footer { background-color: var(--otd-panel, #fff) !important; color: var(--otd-text, #0f1419) !important; }
        ${C} { box-shadow: inset -1px 0 0 var(--otd-line, rgba(127, 127, 127, .2)); }

        /* one column of rows, the buttons at the bottom in one */
        ${IN} { display: flex; flex-wrap: wrap; align-content: flex-start; align-items: center; column-gap: 2px; padding: 0 16px 80px !important; }
        ${IN} > * { box-sizing: border-box; width: 100%; min-width: 0; }

        ${IN} > .compose-header { display: flex; align-items: center; justify-content: space-between; height: 56px; margin: 0 !important; padding: 0 !important; border: 0; }
        ${IN} .compose-title { margin: 0; }
        ${IN} .compose-title-text { margin: 0; font-size: 20px; font-weight: 800; line-height: 26px; color: var(--otd-text, #0f1419) !important; }
        ${IN} .js-compose-close:not(.is-hidden) { float: none; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; margin: 0 -6px 0 0; border-radius: 50%; color: var(--otd-text, #0f1419); }
        ${IN} .js-compose-close:hover { background: var(--otd-ghost-hover, rgba(127, 127, 127, .2)); }

        /* who it's from: the avatars, without the word */
        ${IN} > .margin-v--14.cf { order: 1; margin: 0 !important; }
        ${IN} > .margin-v--14.cf > .compose-text-title { display: none; }
        ${IN} > .js-account-list { order: 2; }
        ${IN} .compose-accounts { margin: 6px 0 0 !important; padding: 0 3px; }
        ${IN} .compose-accounts .compose-account { margin: 0 12px 10px 0; }
        ${IN} .compose-accounts .compose-account-img { width: 36px; height: 36px; border-radius: 50%; opacity: .4; box-shadow: none; }
        ${IN} .compose-accounts .compose-account:hover .compose-account-img { opacity: .75; }
        ${IN} .compose-accounts .compose-account.is-selected .compose-account-img { opacity: 1; box-shadow: 0 0 0 2px var(--otd-panel, #fff), 0 0 0 4px var(--otd-accent, #1d9bf0); }
        ${IN} .compose-accounts .compose-account:focus-visible .compose-account-img { outline: 2px solid var(--otd-accent, #1d9bf0); outline-offset: 5px; }
        ${IN} .compose-accounts .compose-account-selected { display: none; }
        ${IN} .compose-accounts.is-list .compose-account-names, ${IN} .compose-accounts.is-list .compose-account { color: var(--otd-text, #0f1419); }

        ${IN} > .js-compose-message-recipient-container { order: 3; margin: 0 0 8px !important; }
        ${IN} .js-compose-message-recipient-input-container { border-radius: 12px; background: var(--otd-ghost, rgba(127, 127, 127, .1)) !important; box-shadow: none !important; }
        ${IN} .compose-message-account { background: transparent; color: var(--otd-text, #0f1419); box-shadow: none; }
        /* "Tweet" over the box, which the title says already */
        ${IN} > .js-compose-message-header { display: none; }
        ${IN} > .js-inline-confirmation { order: 1; margin: 0 !important; }

        ${IN} > .js-in-reply-to { order: 4; margin: 4px 0 !important; border: 1px solid var(--otd-line, rgba(127, 127, 127, .25)); border-radius: 16px !important; background: transparent; color: var(--otd-text, #0f1419); }
        ${IN} .js-in-reply-to .fullname { color: var(--otd-text, #0f1419); }

        ${IN} > .compose-text-container { order: 5; margin: 0 !important; padding: 6px 0 4px !important; border-radius: 0; background: transparent !important; box-shadow: none !important; }
        ${IN} textarea.compose-text { height: 150px; min-height: 120px; max-height: 45vh; padding: 0 !important; background: transparent !important; box-shadow: none !important; color: var(--otd-text, #0f1419) !important; font-size: 18px !important; line-height: 1.35; }
        /* TweetDeck sets the box's height itself, over ours: a long post's start went out of sight */
        @supports (field-sizing: content) { ${IN} textarea.compose-text { height: auto !important; field-sizing: content; } }
        /* the emoji and GIF pickers in a low window, not under "Stay open" */
        html .drawer .otd-compose-panel .otd-picker-body { height: clamp(120px, calc(100vh - 480px), 260px) !important; }
        ${IN} textarea.compose-text::placeholder { color: var(--otd-text-3, #8899a6); }

        ${IN} > .js-media-added { order: 6; }
        ${IN} :is(.compose-media-bar-holder, .compose-media-grid-holder) { margin: 4px 0; padding-left: 0; padding-right: 0; border: 0; border-radius: 16px; background: transparent !important; }
        ${IN} > .js-quote-tweet-holder { order: 7; margin: 4px 0 !important; border-radius: 16px !important; background: transparent !important; color: var(--otd-text, #0f1419); }
        ${IN} > .js-quote-tweet-holder:not(:empty) { border: 1px solid var(--otd-line, rgba(127, 127, 127, .25)); }
        ${IN} > .js-quote-tweet-holder:empty { padding: 0 !important; margin: 0 !important; }
        ${IN} > .js-compose-hint { order: 8; margin: 0 !important; }
        ${IN} > .js-account-safeguard-checkbox { order: 9; margin: 4px 0 !important; }

        /* a hairline, then the buttons and "Post" */
        ${IN}::before { content: ""; order: 10; width: 100%; height: 1px; margin: 6px 0 10px; background: var(--otd-line, rgba(127, 127, 127, .25)); }
        ${IN} > .js-add-image-button { order: 11; }
        ${IN} > .otd-compose-button { order: 12; }
        /* its button in the row, its calendar on a row of its own under it */
        ${IN} > .js-scheduler:not(.is-hidden) { display: contents; }
        ${IN} .js-scheduler > .btn { order: 13; }
        ${IN} .js-schedule-datepicker-holder { order: 22; }
        ${IN} .js-schedule-datepicker-holder:has(.popover:not([style*="display: none"])) { display: block; width: 100%; }
        ${IN} .js-schedule-datepicker-holder .popover { position: relative; top: 0; left: 0; max-width: 280px; margin: 12px auto 0 !important; }
        ${IN} .js-schedule-datepicker-holder .popover > .caret { display: none; }
        ${IN} > .js-tweet-type-button { order: 14; display: flex; width: auto; }
        ${tools()} { display: inline-flex; align-items: center; justify-content: center; width: 34px !important; height: 34px; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 50% !important; background: transparent !important; box-shadow: none !important; color: var(--otd-accent, #1d9bf0) !important; }
        ${IN} > .is-hidden, ${IN} .btn.is-hidden { display: none !important; }
        ${tools(":hover:not(.is-disabled, :disabled)")}, ${tools(":focus-visible")} { background: var(--otd-accent-tint, rgba(29, 155, 240, .12)) !important; }
        ${tools(".is-disabled")} { opacity: .4; }
        ${tools(" .label")} { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        ${tools(" :is(i, .Icon, .icon)")} { width: auto; margin: 0; color: var(--otd-accent, #1d9bf0) !important; font-size: 19px !important; line-height: 1; }
        ${ON}.otd-svg-icons .drawer .js-add-image-button .icon-camera { --otd-icon: ${IMAGE}; }
        ${IN} .js-tweet-button .icon-twitter-bird::before { content: ""; display: block; width: 19px; height: 19px; ${mask(FEATHER)} }
        ${IN} .otd-compose-button[data-otd-button="emoji"] .otd-compose-icon { width: 19px; height: 19px; font-size: 0 !important; ${mask(SMILE)} }
        ${IN} .otd-compose-button[data-otd-button="gif"] .otd-compose-icon { width: 21px; height: 17px; font-size: 8px !important; line-height: 14px; vertical-align: 0; }
        /* a date picked: over the box, as on x.com */
        ${IN} .js-scheduler > .btn.otd-scheduled { order: 4; width: auto !important; height: 28px; padding: 0 12px 0 10px !important; border-radius: 14px !important; background: var(--otd-accent-tint, rgba(29, 155, 240, .12)) !important; }
        ${IN} .js-scheduler > .btn.otd-scheduled .label { position: static; width: auto; height: auto; overflow: visible; clip-path: none; margin-left: 6px; font-size: 13px; }
        ${IN} .js-scheduler > .btn.otd-scheduled .icon { font-size: 15px !important; }

        ${IN} > :has(> .pull-right > .js-send-button-container) { order: 15; width: auto; margin: 0 0 0 auto !important; }
        ${IN} .js-send-button { height: 36px; min-width: 76px; margin: 0 !important; padding: 0 18px !important; border: 0; border-radius: 18px; font-size: 15px; font-weight: 700; line-height: 36px; }
        ${IN} > .otd-compose-panel { order: 20; margin: 10px 0 0 !important; border: 1px solid var(--otd-line, rgba(127, 127, 127, .25)); border-radius: 16px; }
        ${IN} > .js-new-composer-upsell-padding { display: none; }

        ${C} .old-composer-footer { border-top: 1px solid var(--otd-line, rgba(127, 127, 127, .25)); }
        ${C} .compose-remember-state { margin: 12px 16px !important; color: var(--otd-text-3, #8899a6) !important; font-size: 13px; }
    `);
})();
