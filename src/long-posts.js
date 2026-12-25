// Posts longer than 280, as on x.com: TweetDeck's tweet box counts to X Premium's 25 000 instead of 280, so its
// count and its Tweet button don't stop at 280. interception.js sends a longer post the way x.com does, with
// CreateNoteTweet. TweetDeck's limit is twitter-text's: its configs, which TweetDeck's own copy reads on every
// count, and the one files/twitter-text.js puts on window. Loaded by injection.js after otd-common.js.
// Past 280 the box says that X takes such a post only with Premium: the post is not held back, as only X knows the
// account's. Switch "longPosts".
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
