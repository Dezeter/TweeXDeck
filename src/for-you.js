// X's own timelines as columns of their own, in "Add column" by Home, for one of the user's own accounts:
// - For you, X's algorithmic timeline: interception.js asks X's HomeTimeline for its tweets instead of
//   HomeLatestTimeline. X's picks aren't in order of time, and TweetDeck keeps a column in that order: the ones a
//   refresh brings that are older than the column's newest go where their time puts them, instead of being dropped,
//   as TweetDeck drops what isn't newer from a timeline it asks for what's newer. Its icon sparkles, and its header
//   has a button for a new selection in place of the one shown;
// - Spaces, the Spaces of the people the user follows, live and to come: spaces.js draws them in the column, and
//   interception.js answers its requests for tweets empty without asking X. Its icon audio lines.
// Each is TweetDeck's own home column with a mark in its feed's metadata (otdTimeline), so TweetDeck keeps, polls,
// shows and saves it as it does Home: its requests carry otd_timeline=<the mark>.
// Loaded by injection.js after otd-common.js.
(() => {
    const TD = window.TD;
    const manager = TD?.controller?.columnManager;
    if(!manager?.DISPLAY_ORDER || !TD.services?.TwitterClient?.prototype.getTimeline) return;

    // by mark: the type in "Add column", the title, the icon (the font's glyph where the SVG icons are off, icons.js's
    // where they're on), the help in "Add column", and whether a refresh's older tweets are kept
    const KINDS = {
        foryou: { type: "otdforyou", title: "For you", icon: "icon-magic-search icon-otd-foryou", keepAll: true,
            help: "Add a For you column for your account: what X picks for you, from people you follow and people you don't" },
        spaces: { type: "otdspaces", title: "Spaces", icon: "icon-sound icon-otd-spaces",
            help: "Add a Spaces column for your account: the Spaces of people you follow, live and to come" },
    };
    const markOf = feed => feed?.getMetadata?.()?.otdTimeline;
    const kindOf = column => KINDS[column?.getFeeds?.()?.map(markOf).find(mark => KINDS[mark])];

    // "Add column": the types, for the user's own accounts; TweetDeck's own steps choose the account and show the
    // column before it's added, then make it with makeColumnFor
    Object.assign(manager, { FORYOU: KINDS.foryou.type, OTDSPACES: KINDS.spaces.type });
    for(const kind of Object.values(KINDS)) {
        manager.MENU_TITLE[kind.type] = kind.title;
        manager.MODAL_TITLE[kind.type] = `Add a ${kind.title} column`;
        manager.HELP_TEXT[kind.type] = kind.help;
        manager.TWITTER_GENERIC[kind.type] = true;
        manager.SELF_ACCOUNTS_ONLY[kind.type] = true;
        manager.columnTypeToIconClass[kind.type] = kind.icon;
    }
    // first in the row under Home's: For you, Spaces, then TweetDeck's own
    const lists = manager.DISPLAY_ORDER.findIndex(option => option.type === manager.LISTS);
    const added = Object.values(KINDS).filter(kind => !manager.DISPLAY_ORDER.some(option => option.type === kind.type))
        .map(kind => ({ type: kind.type, service: "twitter", title: kind.title, columnIconClass: kind.icon }));
    manager.DISPLAY_ORDER.splice(lists < 0 ? manager.DISPLAY_ORDER.length : lists, 0, ...added);
    const make = manager.makeColumnFor;
    manager.makeColumnFor = function(options) {
        const mark = Object.keys(KINDS).find(mark => KINDS[mark].type === options?.type);
        if(!mark) return make.apply(this, arguments);
        return make.call(this, { ...options, type: "home", service: "twitter", metadata: { ...options.metadata, otdTimeline: mark } });
    };

    // the column's title and icon, in its header and the left bar
    let modules = {};
    try {
        window.webpackJsonp.push([["otd-for-you"], { "otd-for-you": (module, exports, require) => { modules = require.c; } }, [["otd-for-you"]]]);
    } catch(e) {
        console.warn("[otd] no webpack runtime", e);
    }
    const columns = Object.values(modules).map(m => m.exports?.default?.getColumnTitleArgs ? m.exports.default : m.exports).find(e => e?.getColumnTitleArgs && e.getColumnIconClassByColumn);
    if(columns) {
        const titleArgs = columns.getColumnTitleArgs;
        columns.getColumnTitleArgs = function(column) {
            const args = titleArgs.apply(this, arguments);
            const kind = kindOf(column);
            if(args && kind) args.title = kind.title;
            return args;
        };
        const iconClass = columns.getColumnIconClassByColumn;
        columns.getColumnIconClassByColumn = function(column) {
            return kindOf(column)?.icon ?? iconClass.apply(this, arguments);
        };
    }

    // their requests: a client asks for a feed's tweets with refreshFeed, which for a home feed asks for
    // statuses/home_timeline.json with getTimeline there and then; TweetDeck makes refreshFeed each client's own
    let asking = null;
    const getTimeline = TD.services.TwitterClient.prototype.getTimeline;
    TD.services.TwitterClient.prototype.getTimeline = function(url, since, max, count, ok, fail, params, type) {
        if(asking && url === "statuses/home_timeline.json") params = { ...params, otd_timeline: asking };
        return getTimeline.call(this, url, since, max, count, ok, fail, params, type);
    };
    function markRequests(client) {
        if(!client || client.otdTimelines || typeof client.refreshFeed !== "function") return client;
        const refresh = client.refreshFeed;
        client.refreshFeed = function(cursor, ok, fail, options) {
            const mark = options?.metadata?.otdTimeline;
            if(!KINDS[mark]) return refresh.apply(this, arguments);
            asking = mark;
            try {
                return refresh.apply(this, arguments);
            } finally {
                asking = null;
            }
        };
        client.otdTimelines = true;
        return client;
    }
    const clients = TD.controller.clients;
    if(clients?.getClient) {
        const getClient = clients.getClient;
        clients.getClient = function() {
            return markRequests(getClient.apply(this, arguments));
        };
    }

    // what For you's refreshes bring, older or not
    function keepAll(poller) {
        if(poller && !poller.otdKeepAll && KINDS[markOf(poller.feed)]?.keepAll) {
            poller.otdKeepAll = true;
            // the span of time it asks about, which an answer with few tweets narrows
            poller.otdWhole = poller.intervalOfPossibility;
            poller.processRestResult = (known, request, chirps) => ({ chirps, isGappy: false });
        }
        return poller;
    }
    const feeds = TD.controller.feedManager;
    if(feeds?.getPoller) {
        const getPoller = feeds.getPoller, addFeed = feeds.addFeed;
        feeds.getPoller = function() {
            return keepAll(getPoller.apply(this, arguments));
        };
        if(addFeed) feeds.addFeed = function() {
            return keepAll(addFeed.apply(this, arguments));
        };
    }

    // For you's refresh button, in its column's header: a new selection from X in place of the one shown. TweetDeck's
    // own reload only shows again what the poller keeps, and new picks put in by their time would hide among the old
    // ones, so the poller forgets its tweets and the column loads from the start. interception.js is told what was
    // there, to ask X for others, as x.com does
    const LABEL = OTD.label({ ru: { refresh: "Обновить подборку" }, en: { refresh: "Refresh For you" } });
    const columnOf = section => {
        try {
            return manager.get(section.dataset.column);
        } catch(e) {
            return null;
        }
    };
    function refresh(section, button) {
        const column = columnOf(section);
        if(!column || button.classList.contains("is-loading") || column.state === "backfill_loading") return;
        button.classList.add("is-loading");
        const pollers = column.getFeeds().map(feed => feeds.getPoller(feed.getKey())).filter(Boolean);
        const until = Date.now() + 30000;
        const done = () => button.classList.remove("is-loading");
        const wait = (ready, then) => ready() || Date.now() > until ? then() : setTimeout(wait, 100, ready, then);
        // an answer on its way would be all the column got
        wait(() => !pollers.some(poller => poller.requestsInFlight > 0), () => {
            try {
                const user = column.getFeeds()[0].getAccountKey().split(":")[1];
                const seen = column.updateArray.slice(0, 40).map(chirp => chirp.getMainTweet?.().id ?? chirp.id);
                document.dispatchEvent(new CustomEvent("otd-foryou-refresh", { detail: JSON.stringify({ user, seen }) }));
                for(const poller of pollers) {
                    poller.forgetAll();
                    poller.intervalOfPossibility = poller.otdWhole ?? poller.intervalOfPossibility;
                }
                // a column cleared before would hide the picks older than that
                if(column.model.getClearedTimestamp()) column.model.setClearedTimestamp(0);
                const scroller = section.querySelector(".js-column-scroller");
                scroller?.classList.remove("otd-held");
                column.truncate(0);
                if(scroller) scroller.scrollTop = 0;
                // TweetDeck's own placeholder, which loading.js turns into shapes, and into a retry if X doesn't answer
                column.ui.showIsUpdatingMessage();
                column.backfill();
                wait(() => column.state !== "backfill_loading", done);
            } catch(e) {
                console.error("[otd] For you refresh", e);
                done();
            }
        });
    }
    function addButtons() {
        for(const section of document.querySelectorAll(".js-app-columns > .js-column[data-column]")) {
            const links = section.querySelector(".column-header .column-header-links");
            if(!links || links.querySelector(".otd-refresh-btn") || kindOf(columnOf(section)) !== KINDS.foryou) continue;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "column-header-link otd-refresh-btn";
            button.title = LABEL.refresh;
            button.setAttribute("aria-label", LABEL.refresh);
            button.addEventListener("click", e => {
                // TweetDeck's header scrolls its column to the top
                e.preventDefault();
                e.stopPropagation();
                refresh(section, button);
            });
            links.prepend(button);
        }
    }
    OTD.watch(addButtons);

    const ICON = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4"/></svg>')}")`;
    OTD.addStyle(`
        .column-header .otd-refresh-btn { display: inline-block; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--otd-text-2, #8899a6); vertical-align: middle; position: relative; top: -4px; cursor: pointer; }
        html.otd-modern .column-header .otd-refresh-btn { top: -6px; }
        .column-header .otd-refresh-btn::before { content: ""; display: block; width: 18px; height: 18px; margin: auto; background: currentColor; -webkit-mask: ${ICON} center / contain no-repeat; mask: ${ICON} center / contain no-repeat; }
        .column-header .otd-refresh-btn:hover { background: var(--otd-ghost-hover, rgba(127, 127, 127, .2)); color: var(--otd-text, inherit); }
        .column-header .otd-refresh-btn.is-loading { cursor: default; }
        .column-header .otd-refresh-btn.is-loading::before { animation: otd-refresh-spin .8s linear infinite; }
        @keyframes otd-refresh-spin { to { transform: rotate(1turn); } }
        @media (prefers-reduced-motion: reduce) { .column-header .otd-refresh-btn.is-loading::before { animation: none; opacity: .5; } }
    `);
})();
