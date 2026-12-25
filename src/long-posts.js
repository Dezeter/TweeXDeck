// Posts longer than 280, as on x.com: TweetDeck's tweet box counts to X Premium's 25 000 instead of 280, so its
// count and its Tweet button don't stop at 280. interception.js sends a longer post the way x.com does, with
// CreateNoteTweet. TweetDeck's limit is twitter-text's: its configs, which TweetDeck's own copy reads on every
// count, and the one files/twitter-text.js puts on window. Loaded by injection.js after otd-common.js.
// Past 280 the box says that X takes such a post only with Premium: the post is not held back, as only X knows the
// account's. Switch "longPosts".
// In a column a long post shows its first 12 lines and "Show more", as on x.com: one took screens of the column. An
// opened tweet is whole. Switch "collapseLong"; interception.js has the whole text in retweets and quotes for it
(() => {
    if(!OTD.isOn("collapseLong")) return;

    const LABEL = OTD.label({ ru: { more: "Показать ещё" }, en: { more: "Show more" } });
    const TEXT = ".js-column article.js-stream-item :is(.js-tweet-text, .js-quoted-tweet-text)";
    const LINES = 12, FROM = 14; // collapsed to 12 only where that hides two or more
    const measured = new WeakMap(); // text -> how it was when measured, and whether it's long
    const opened = new Set(); // "Show more" clicked: stays whole, TweetDeck draws tweets anew as it likes

    const lineHeight = text => {
        const css = getComputedStyle(text);
        return parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.35;
    };
    function more(key) {
        const button = document.createElement("a");
        button.href = "#";
        button.className = "otd-more-text";
        button.textContent = LABEL.more;
        // a click on a tweet opens it
        const stop = e => { e.preventDefault(); e.stopPropagation(); };
        button.addEventListener("mousedown", stop);
        button.addEventListener("click", e => {
            stop(e);
            opened.add(key);
            collapse();
        });
        return button;
    }

    function collapse() {
        // measured first, changed after: the page is laid out once
        const changes = [];
        for(const text of document.querySelectorAll(TEXT)) {
            if(text.closest(".tweet-detail, .js-tweet-detail, .otd-notif-compact")) continue;
            const box = text.parentElement;
            const translation = box.querySelector(":scope > .otd-grok-tr");
            const shown = translation?.getClientRects().length ? translation : text;
            const state = `${shown === text} ${shown.textContent.length} ${shown.clientWidth}`;
            let long = measured.get(text);
            if(long?.state !== state) {
                // not laid out (a column off screen or hidden): measured when it is
                if(!shown.clientWidth) continue;
                long = { state, is: shown.scrollHeight > lineHeight(shown) * FROM };
                measured.set(text, long);
            }
            const item = text.closest("article.js-stream-item");
            const key = `${item.dataset.key} ${text.classList.contains("js-quoted-tweet-text")}`;
            changes.push({ text, translation, key, on: long.is && !opened.has(key) });
        }
        for(const { text, translation, key, on } of changes) {
            text.classList.toggle("otd-clamped", on);
            translation?.classList.toggle("otd-clamped", on);
            const after = translation || text;
            const button = text.parentElement.querySelector(":scope > .otd-more-text");
            if(!on) button?.remove();
            else if(after.nextElementSibling !== button || !button) after.after(button || more(key));
        }
    }
    OTD.watch(collapse);

    OTD.addStyle(`
        html .otd-clamped { display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: ${LINES}; overflow: hidden !important; text-box: normal !important; }
        /* the translation and the original are both collapsed: grok-translate.js hides one of them */
        html .otd-grok-translated:not(.otd-grok-original) .otd-clamped.otd-grok-orig, html .otd-grok-original .otd-clamped.otd-grok-tr { display: none !important; }
        .otd-more-text { display: block; width: fit-content; margin: 2px 0 4px; font-size: max(14px, .9375rem); }
        .otd-more-text:hover { text-decoration: underline; }
        /* the tweet quoted or replied to in the tweet box: its first lines, so the box stays in sight */
        .js-docked-compose :is(.js-tweet-text, .js-quoted-tweet-text, .otd-grok-tr) { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; overflow: hidden; text-box: normal; }
    `);
})();

(() => {
    // X cuts a long post's text, as a retweet of it has it, with "…" and a link to the rest; TweetDeck offers "Expand
    // tweet" under every text that ends with "…", one a person ended so too
    const status = window.TD?.services?.TwitterStatus?.prototype;
    const generate = status?._generateHTMLText;
    if(generate) status._generateHTMLText = function() {
        generate.call(this);
        const link = this.text.match(/…\s*(https:\/\/t\.co\/\w+)$/)?.[1];
        const own = link && [...this.entities?.urls || [], ...this.entities?.media || []].find(entity => entity.url === link);
        if(!link || own && !/\/i\/web\/status\//.test(own.expanded_url)) this.htmlText = this.htmlText.replace(/ <a [^>]*class="expand-tweet"[^>]*>Expand tweet<\/a>\s*$/, "");
    };

    if(!OTD.isOn("longPosts")) return;

    const MAX = 25000;
    let modules = {};
    try {
        window.webpackJsonp.push([["otd-long-posts"], { "otd-long-posts": (module, exports, require) => { modules = require.c; } }, [["otd-long-posts"]]]);
    } catch(e) {
        console.warn("[otd] no webpack runtime", e);
    }
    const texts = new Set([...Object.values(modules).map(m => m.exports), window.twttr?.txt, window.twttrTxt].filter(x => x?.configs?.defaults?.maxWeightedTweetLength));
    // the configs of 280; version 1's 140 is no one's now
    for(const text of texts) for(const config of Object.values(text.configs)) if(config.maxWeightedTweetLength >= 280) config.maxWeightedTweetLength = MAX;

    const L = OTD.label({
        ru: { over: n => `${n} знаков: больше 280 X принимает только с Premium` },
        en: { over: n => `${n} characters: X takes more than 280 only with Premium` },
    });
    // as X counts: a link is 23, an emoji and a CJK character 2
    const length = value => (window.twttrTxt || window.twttr?.txt)?.parseTweet?.(value).weightedLength ?? value.length;

    function warn(box) {
        const counter = box.parentElement?.querySelector(":scope > * > .js-character-count")?.parentElement;
        if(!counter) return;
        let note = counter.parentElement.querySelector(":scope > .otd-long-note");
        // a direct message has no such limit
        const message = box.closest(".js-docked-compose")?.querySelector(".js-compose-message-recipient-container:not(.is-hidden)");
        const n = message ? 0 : length(box.value);
        if(n <= 280) return note?.remove();
        if(!note) {
            note = document.createElement("div");
            note.className = "otd-long-note";
            note.setAttribute("role", "status");
            counter.after(note);
        }
        if(note.textContent !== L.over(n)) note.textContent = L.over(n);
    }
    const all = () => document.querySelectorAll("textarea.js-compose-text").forEach(warn);
    document.addEventListener("input", e => { if(e.target.matches?.("textarea.js-compose-text")) warn(e.target); }, true);
    // TweetDeck fills the box itself too (a draft, a quote, a scheduled post), and writes its count then
    OTD.watch(all);

    OTD.addStyle(`
        .otd-long-note { margin: 4px 0; font-size: 12px; line-height: 1.35; text-align: right; color: #b8860b; }
        html.dark .otd-long-note { color: #ffd400; }
    `);
})();
