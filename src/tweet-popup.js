// A link to a tweet clicked in TweeXDeck (in a tweet's text, an answer of Grok's, a Space's chat) opens the tweet in a
// window over the columns, not on x.com in a new tab: TweetDeck's own view of an opened tweet, with what it replies to,
// the replies, its buttons and its reply box. That view wants a column, so it gets one of its own, known only to the
// window. Ctrl, Shift and the middle button open x.com as before. Switch "tweetPopup", live. Loaded by injection.js
// after tweet-actions.js.
(() => {
    const KEY = "otd-popup";
    const GIVE_UP_AFTER = 15 * 1000;
    // a tweet's own address: not its analytics, likes or a photo of it, which TweetDeck opens itself
    const TWEET = /^https?:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/(?:\w{1,15}|i(?:\/web)?)\/status(?:es)?\/(\d+)\/?(?:[?#]|$)/i;
    const LABEL = OTD.label({
        ru: { title: "Твит", close: "Закрыть", site: "Открыть на x.com", loading: "Загрузка…", failed: "Не получилось открыть твит: он удалён, закрыт или X не ответил." },
        en: { title: "Post", close: "Close", site: "Open on x.com", loading: "Loading…", failed: "Couldn't open this post: it's deleted, protected, or X didn't answer." },
    });
    let popup = null; // { shade, section, column, view, id }
    let composerWatched = false;

    const element = (tag, className, text) => {
        const node = document.createElement(tag);
        if(className) node.className = className;
        if(text) node.textContent = text;
        return node;
    };

    // TweetDeck's clicks in a tweet ask the column manager for the column the tweet is in; the view asks for the
    // column's title to be written, which the window has its own of
    function knowColumn() {
        const columns = TD.ui.columns;
        if(columns.refreshTitle && !columns.refreshTitle.otdPopup) {
            const refresh = columns.refreshTitle;
            columns.refreshTitle = function(column) {
                return column?.model?.getKey?.() === KEY ? undefined : refresh.apply(this, arguments);
            };
            columns.refreshTitle.otdPopup = true;
        }
        const manager = TD.controller.columnManager;
        if(manager.get.otdPopup) return;
        const get = manager.get;
        manager.get = function(key) {
            return key === KEY ? popup?.column : get.apply(this, arguments);
        };
        manager.get.otdPopup = true;
    }

    // as much of a column as the view of an opened tweet asks of one
    function makeColumn() {
        const found = id => {
            const view = popup?.view;
            if(!view?.chirp) return null;
            if(view.chirp.id === id) return view.chirp;
            if(view.mainChirp?.id === id) return view.mainChirp;
            return view.repliesTo?.findChirp(id) || view.replies?.findChirp?.(id) || null;
        };
        return {
            temporary: true,
            model: { getKey: () => KEY, getType: () => "other", getHasNotification: () => false, getMetadata: () => ({}) },
            getKey: () => KEY,
            getMediaPreviewSize: () => "medium",
            getFeeds: () => [],
            findChirp: found,
            findMostInterestingChirp: found,
        };
    }

    function close() {
        if(!popup) return;
        const { shade, view, section } = popup;
        popup = null;
        try {
            if(view) {
                view.destroy();
                // it takes itself down once the column has slid away
                OTD.jQuery()?.(section).trigger("transitionend");
            }
        } catch(e) {
            console.warn("[otd-popup] the view didn't close cleanly:", e);
        }
        shade.remove();
    }

    function open(id, href) {
        close();
        const shade = element("div", "otd-popup-shade");
        const box = element("div", "otd-popup");
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("aria-label", LABEL.title);
        const head = element("div", "otd-popup-head");
        const site = element("a", "otd-popup-site", LABEL.site);
        Object.assign(site, { href, target: "_blank", rel: "noopener noreferrer" });
        const shut = element("button", "otd-popup-close", "✕");
        shut.type = "button";
        shut.title = LABEL.close;
        shut.setAttribute("aria-label", LABEL.close);
        shut.addEventListener("click", close);
        head.append(element("span", "otd-popup-title", LABEL.title), site, shut);

        const section = element("section", "js-column column otd-popup-column");
        section.dataset.column = KEY;
        section.innerHTML = `<div class="js-column-holder column-holder"><div class="js-column-detail column-detail column-panel flex flex-column height-p--100"></div></div>`;
        const note = element("div", "otd-popup-note", LABEL.loading);
        box.append(head, note, section);
        shade.append(box);
        // a click beside the window closes it; a drag that ends there, from a text being selected, doesn't
        shade.addEventListener("mousedown", e => {
            if(e.target === shade) shade.addEventListener("click", e => e.target === shade && !typed() && close(), { once: true });
        });
        // inside the app, not beside it: the reply box's component listens on .js-app, and a reply written outside
        // it isn't sent. TweetDeck's own windows are after the app and stay over this one
        (document.querySelector(".js-app") || document.body).append(shade);
        popup = { shade, section, id, column: makeColumn(), view: null };
        const mine = popup;
        shut.focus({ preventScroll: true });

        const failed = e => {
            if(e) console.warn("[otd-popup] the tweet didn't open:", e);
            clearTimeout(patience);
            if(popup !== mine) return;
            note.textContent = LABEL.failed;
        };
        // TweetDeck doesn't always call back when its request comes to nothing
        const patience = setTimeout(failed, GIVE_UP_AFTER);
        try {
            knowColumn();
            TD.controller.clients.getPreferredClient("twitter").show(id, chirp => {
                clearTimeout(patience);
                if(popup !== mine) return;
                if(!chirp?.id) return failed();
                try {
                    mine.view = new TD.components.TweetDetailView(mine.column, OTD.jQuery()(section));
                    mine.view.showChirp(chirp, chirp);
                    note.remove();
                } catch(e) {
                    failed(e);
                }
            }, () => failed());
        } catch(e) {
            failed(e);
        }
    }

    // the composer at the side is under the window: a reply popped out to it, or a quote, closes the window
    function watchComposer() {
        const $ = OTD.jQuery();
        if(composerWatched || !$) return;
        composerWatched = true;
        $(document).on("uiDockedComposeTweet", () => popup && setTimeout(close));
    }

    // something of TweetDeck's own over the window, a profile, a picture, a menu: Escape is its
    const covered = () => [...document.querySelectorAll(".overlay, .ovl, .dropdown-menu")]
        .some(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");

    // a reply being typed isn't lost to a click beside the window
    const typed = () => [...popup.section.querySelectorAll("textarea")].some(box => box.value.trim());

    // a tweet opened from within the window (a reply, a quote) is shown in it, not in a column
    function takeOver() {
        const updates = TD.ui?.updates;
        if(!updates?.showDetailView || updates.showDetailView.otdPopup) return;
        const show = updates.showDetailView;
        updates.showDetailView = function(column, chirp) {
            if(column?.model?.getKey?.() !== KEY) return show.apply(this, arguments);
            if(chirp?.id && popup && popup.view?.chirp?.id !== chirp.id) open(chirp.id, `https://x.com/i/status/${chirp.id}`);
        };
        updates.showDetailView.otdPopup = true;
    }

    // capture: before TweetDeck's own handlers and before the link is followed
    document.addEventListener("click", e => {
        if(!OTD.isOn("tweetPopup") || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        const link = e.target.closest?.("a[href]");
        // the window's own way to x.com, and TweetDeck's media links, which open its media window
        if(!link || link.classList.contains("otd-popup-site") || link.matches("[rel~='mediaPreview'], .js-media-image-link")) return;
        // a link in a tweet has the address it leads to in data-full-url, t.co's in href unless cleanLinks is on
        const href = link.dataset.fullUrl || link.href;
        const id = TWEET.exec(href)?.[1];
        if(!id || !window.TD?.components?.TweetDetailView || !TD.controller?.columnManager) return;
        // the time of the tweet the window already shows leads to x.com
        if(popup?.id === id && popup.shade.contains(link)) return;
        e.preventDefault();
        e.stopPropagation();
        takeOver();
        watchComposer();
        open(id, href);
    }, true);

    document.addEventListener("keydown", e => {
        if(!popup || e.key !== "Escape" || e.target.closest?.("textarea, input, [contenteditable]:not([contenteditable=false])") || covered()) return;
        e.preventDefault();
        e.stopPropagation();
        close();
    }, true);
    // the view's own "back"
    document.addEventListener("click", e => {
        if(!e.target.closest?.(".otd-popup .js-column-back")) return;
        e.preventDefault();
        e.stopPropagation();
        close();
    }, true);

    OTD.addStyle(`
        .otd-popup-shade { position: fixed; inset: 0; z-index: 260; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, .6); }
        .otd-popup { display: flex; flex-direction: column; width: min(600px, 100vw - 24px); height: min(900px, 100vh - 48px); overflow: hidden; border-radius: 16px; background: var(--otd-panel, #fff); color: var(--otd-text, #14171a); box-shadow: 0 8px 40px rgba(0, 0, 0, .45); }
        html.dark .otd-popup { background: var(--otd-panel, #15202b); color: var(--otd-text, #fff); }
        .otd-popup-head { display: flex; flex: none; align-items: center; gap: 12px; height: 48px; padding: 0 10px 0 16px; border-bottom: 1px solid var(--otd-line, rgba(136, 153, 166, .3)); }
        .otd-popup-title { flex: 1; font-size: 16px; font-weight: 700; }
        .otd-popup-site { font-size: 13px; }
        .otd-popup-close, html.dark .otd-popup-close:is(:hover, :focus, :active), html.dark .otd-popup-close { width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; box-shadow: none; color: inherit; font-size: 16px; line-height: 32px; cursor: pointer; }
        .otd-popup-close:is(:hover, :focus-visible) { background: var(--otd-ghost, rgba(136, 153, 166, .18)) !important; }
        .otd-popup-note { padding: 32px 20px; text-align: center; color: var(--otd-text-3, #657786); }
        /* a column with only the opened tweet in it, the window's size; over the width TweetDeck's "Columns" setting
           gives every column, whatever its rule */
        .otd-popup .otd-popup-column { position: relative; flex: 1 1 0 !important; width: 100% !important; max-width: none !important; min-height: 0; margin: 0 !important; }
        .otd-popup .column-holder { position: static; height: 100%; transform: none; }
        .otd-popup .column-detail { position: relative; left: 0; height: 100%; }
        .otd-popup .js-detail-header { display: none !important; }
    `);
})();
