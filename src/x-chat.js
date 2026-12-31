// X's Chat, its private messages, in TweeXDeck: a panel on the right with x.com's own chat page in a frame. X's page
// does the passcode and the encryption itself, TweeXDeck only lets x.com frame it (ruleset.json in Chrome,
// background.js in Firefox), keeps X's menu in it out of sight and reads no messages. "Chat" in the left menu. Where X
// refuses the frame, the panel says what X sent and opens the chat in a window of its own. Switch "xChat". Loaded by
// injection.js after otd-common.js.
(() => {
    if(!OTD.isOn("xChat")) return;

    const LABEL = OTD.label({
        ru: {
            title: "Чат", home: "К списку чатов", window: "Открыть в отдельном окне", close: "Закрыть",
            resize: "Ширина панели: тяните край, двойной клик вернёт прежнюю", loading: "Открываю чат X…",
            blocked: "X не дал открыть чат внутри TweeXDeck", sent: "Что прислал X", retry: "Попробовать ещё раз",
        },
        en: {
            title: "Chat", home: "Back to the chats", window: "Open in a window", close: "Close",
            resize: "Panel width: drag the edge, double-click for the usual one", loading: "Opening X's chat…",
            blocked: "X didn't let the chat open inside TweeXDeck", sent: "What X sent", retry: "Try again",
        },
    });

    const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
    // this extension's own drawings
    const ICON = svg("M3.500 4.500h11a1.500 1.500 0 0 1 1.500 1.500v6a1.500 1.500 0 0 1-1.500 1.500H9l-4 3.500v-3.500H3.500A1.500 1.500 0 0 1 2 12V6a1.500 1.500 0 0 1 1.500-1.500zM19 9h1.500A1.500 1.500 0 0 1 22 10.500v5a1.500 1.500 0 0 1-1.500 1.500H19v3l-3.500-3H12");
    const ICONS = {
        home: svg("M15 5l-7 7 7 7"),
        window: svg("M14 4h6v6M20 4l-8.500 8.500M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"),
        close: svg("M6 6l12 12M18 6L6 18"),
    };
    const ADDRESS = `${location.origin}/i/chat`;

    const report = text => document.dispatchEvent(new CustomEvent("otd-diagnostic", { detail: JSON.stringify({ kind: "xchat", text }) }));
    // a chat's number is nobody's business
    const masked = path => String(path).replace(/\d{2,}/g, "{id}");

    let panel = null;
    let timer = 0;
    const ui = {};

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if(className) node.className = className;
        if(text) node.textContent = text;
        return node;
    };
    const iconButton = (className, icon, label) => {
        const button = el("button", `otd-chat-btn ${className}`);
        button.type = "button";
        button.innerHTML = icon;
        button.title = label;
        button.setAttribute("aria-label", label);
        return button;
    };

    // why the frame stayed empty: X's own headers about framing, asked for as the frame asked for the page
    async function refusal() {
        try {
            const res = await fetch(ADDRESS, { credentials: "include" });
            const path = new URL(res.url).pathname;
            const options = res.headers.get("x-frame-options");
            const ancestors = (res.headers.get("content-security-policy") || "").match(/frame-ancestors[^;,]*/gi);
            return [
                `HTTP ${res.status}${path === "/i/chat" ? "" : ` at ${masked(path)}`}`,
                `X-Frame-Options: ${options || "none"}`,
                ancestors ? ancestors.join(", ") : "no frame-ancestors",
                ...(navigator.serviceWorker?.controller ? ["service worker"] : []),
            ].join("; ").slice(0, 280);
        } catch(e) {
            return String(e?.message || e).slice(0, 120);
        }
    }

    function note(...content) {
        ui.note.replaceChildren(...content);
        ui.note.hidden = !content.length;
    }

    async function refused(frame) {
        frame.hidden = true;
        const retry = el("button", "otd-chat-action otd-chat-retry", LABEL.retry);
        const open = el("button", "otd-chat-action otd-chat-popout", LABEL.window);
        retry.type = open.type = "button";
        retry.addEventListener("click", load);
        open.addEventListener("click", popOut);
        const why = el("div", "otd-chat-why");
        note(el("strong", "", LABEL.blocked), open, retry, why);
        const said = await refusal();
        why.textContent = `${LABEL.sent}: ${said}`;
        report(`refused the frame: ${said}`);
    }

    // X's menu at the left of its page takes room the panel hasn't got. It's found by its link home, as a column of
    // links down the side, whatever X calls its parts: hiding it by name didn't work on X's chat page
    function menuWidth(doc) {
        const view = doc.documentElement.clientWidth;
        const tall = doc.documentElement.clientHeight * 0.6;
        let column = doc.querySelector('a[href="/home"]');
        if(!column) return 0;
        let down = false;
        while(column.parentElement && column.parentElement.getBoundingClientRect().width < view * 0.6) {
            column = column.parentElement;
            down ||= column.getBoundingClientRect().height >= tall;
        }
        const { right } = column.getBoundingClientRect();
        return down && right <= view / 2 && column.querySelectorAll("a[href]").length >= 3 ? Math.round(right) : 0;
    }

    // The frame is wider than the panel by X's menu and starts as much to the left, so the menu is cut off and the chat
    // has the whole panel. X's page draws itself anew as it goes, so it's looked at again while the panel is open.
    // A narrow page of X's has the menu as a bar at the bottom instead, hidden. Styles set this way pass X's policy
    function fit() {
        let doc = null;
        try {
            doc = ui.frame?.contentDocument;
        } catch(e) {}
        if(!doc || !panel || panel.hidden || ui.frame.hidden) return;
        doc.querySelector('[data-testid="BottomBar"]')?.style.setProperty("display", "none", "important");
        const cut = menuWidth(doc);
        if(cut === ui.cut) return;
        ui.cut = cut;
        ui.body.style.setProperty("--otd-chat-cut", `${cut}px`);
    }

    // a page of x.com's in the frame can be looked at; the browser's own "blocked" page can't
    function loaded(frame) {
        if(frame !== ui.frame) return;
        let doc = null;
        try {
            doc = frame.contentDocument;
        } catch(e) {}
        if(!doc) return refused(frame);
        if(doc.URL === "about:blank") return;
        note();
        fit();
        // whether X's page drew anything in there, for the diagnostics
        setTimeout(() => {
            if(frame !== ui.frame || !frame.contentDocument) return;
            const page = frame.contentDocument;
            report(`opened ${masked(page.location.pathname)}, ${page.querySelectorAll("[data-testid]").length} parts of X's page drawn, ${ui.cut || 0} px of its menu cut off`);
        }, 8000);
    }

    // a new frame each time, or "back to the chats" would add to the tab's history
    function load() {
        const frame = el("iframe", "otd-chat-frame");
        frame.title = LABEL.title;
        frame.addEventListener("load", () => loaded(frame));
        frame.src = ADDRESS;
        ui.frame?.remove();
        ui.frame = frame;
        note(el("span", "", LABEL.loading));
        ui.body.prepend(frame);
    }

    function popOut() {
        window.open(ADDRESS, "otd-x-chat", "popup=yes,width=480,height=760");
        hide();
    }

    function build() {
        panel = el("div", "otd-chat-panel");
        panel.setAttribute("role", "complementary");
        panel.setAttribute("aria-label", LABEL.title);
        const head = el("div", "otd-chat-head");
        const title = el("span", "otd-chat-title");
        title.innerHTML = `<span class="otd-chat-logo">${ICON}</span>`;
        title.append(LABEL.title);
        const home = iconButton("otd-chat-home", ICONS.home, LABEL.home);
        const open = iconButton("otd-chat-window", ICONS.window, LABEL.window);
        const close = iconButton("otd-chat-close", ICONS.close, LABEL.close);
        home.addEventListener("click", load);
        open.addEventListener("click", popOut);
        close.addEventListener("click", hide);
        head.append(home, title, open, close);
        ui.body = el("div", "otd-chat-body");
        ui.note = el("div", "otd-chat-note");
        ui.note.setAttribute("role", "status");
        ui.body.append(ui.note);
        panel.append(OTD.panelEdge(panel, { name: "chat", storage: "OTDchatWidth", title: LABEL.resize }), head, ui.body);
        // TweetDeck's keyboard shortcuts stay out of the panel
        for(const type of ["keydown", "keypress", "keyup"]) {
            panel.addEventListener(type, e => {
                if(type === "keydown" && e.key === "Escape") hide();
                e.stopPropagation();
            });
        }
        document.body.append(panel);
        load();
    }

    function show() {
        if(!panel) build();
        panel.hidden = false;
        document.documentElement.classList.add("otd-chat-open");
        // Grok's panel goes, and the notifications' one where the two would overlap
        document.dispatchEvent(new CustomEvent("otd-panel-shown", { detail: "chat" }));
        clearInterval(timer);
        timer = setInterval(fit, 400);
    }
    // hidden, not taken down: the chat stays where it was, its passcode entered
    function hide() {
        if(!panel) return;
        panel.hidden = true;
        clearInterval(timer);
        document.documentElement.classList.remove("otd-chat-open");
    }
    document.addEventListener("otd-panel-shown", e => {
        if(e.detail === "grok") return hide();
        if(e.detail !== "side" || !panel || panel.hidden) return;
        const left = panel.getBoundingClientRect().left;
        if([...document.querySelectorAll(".js-column.otd-docked")].some(column => column.getBoundingClientRect().right + 24 > left + 1)) hide();
    });

    // In the left menu, over "Grok" and "Settings"
    OTD.watch(() => {
        const settings = document.querySelector(".app-header .app-navigator .js-app-settings");
        if(!settings || settings.parentElement.querySelector(".otd-chat-nav")) return;
        const nav = el("a", "link-clean cf app-nav-link padding-h--16 padding-v--2 otd-chat-nav");
        nav.href = "#";
        nav.title = LABEL.title;
        nav.setAttribute("data-title", LABEL.title);
        nav.innerHTML = `<div class="obj-left margin-l--2"><i class="icon icon-medium otd-chat-nav-icon">${ICON}</i></div>` +
            `<div class="nbfc padding-ts hide-condensed txt-size--14 txt-bold app-nav-link-text"></div>`;
        nav.lastElementChild.textContent = LABEL.title;
        nav.addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            panel && !panel.hidden ? hide() : show();
        });
        (settings.parentElement.querySelector(".otd-grok-nav") || settings).before(nav);
    });

    OTD.addStyle(`
        .otd-chat-nav-icon svg { display: block; width: 100%; height: 100%; }
        :root { --otd-chat-size: min(var(--otd-chat-width, 420px), max(420px, 100vw - 400px), 100vw); }
        .otd-chat-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 250; display: flex; flex-direction: column; width: var(--otd-chat-size); box-sizing: border-box; border-left: 1px solid var(--otd-line, rgba(136, 153, 166, .3)); background: var(--otd-panel, #fff); color: var(--otd-text, #14171a); font-size: 14px; line-height: 1.4; box-shadow: 0 0 24px rgba(0, 0, 0, .18); }
        html.dark .otd-chat-panel { background: var(--otd-panel, #15202b); color: var(--otd-text, #fff); }
        .otd-chat-panel[hidden], .otd-chat-panel [hidden] { display: none !important; }
        /* the columns make room for it where the window is wide enough */
        @media (min-width: 1000px) { html.otd-chat-open .app-content { right: var(--otd-chat-size); } }
        /* over the panel's left border, lit while it's pointed at or dragged */
        .otd-chat-panel .otd-chat-edge { position: absolute; top: 0; bottom: 0; left: -1px; z-index: 2; width: 7px; cursor: ew-resize; touch-action: none; outline: 0; }
        .otd-chat-panel .otd-chat-edge:is(:hover, :focus-visible), html.otd-chat-resizing .otd-chat-panel .otd-chat-edge { background: linear-gradient(to right, var(--otd-accent, #1da1f2) 3px, transparent 3px); }
        html.otd-chat-resizing, html.otd-chat-resizing * { cursor: ew-resize !important; user-select: none !important; }
        /* or the frame takes the pointer while the edge is dragged over it */
        html.otd-chat-resizing .otd-chat-frame { pointer-events: none; }
        .otd-chat-panel svg { display: block; width: 100%; height: 100%; }

        .otd-chat-panel .otd-chat-head { display: flex; flex: none; align-items: center; gap: 2px; height: 52px; padding: 0 10px; border-bottom: 1px solid var(--otd-line, rgba(136, 153, 166, .3)); }
        .otd-chat-panel .otd-chat-title { display: flex; flex: 1; align-items: center; gap: 8px; padding-left: 4px; font-size: 16px; font-weight: 700; }
        .otd-chat-panel .otd-chat-logo { width: 20px; height: 20px; color: var(--otd-accent, #1da1f2); }
        :root .otd-chat-panel .otd-chat-btn { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; margin: 0; padding: 8px; box-sizing: border-box; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--otd-text-3, #6c7a89); cursor: pointer; }
        :root .otd-chat-panel .otd-chat-btn:hover { background: var(--otd-ghost, rgba(136, 153, 166, .15)); color: inherit; }
        /* TweetDeck's dark theme left a clicked button white (html.dark button:focus) */
        :root .otd-chat-panel .otd-chat-btn:focus:not(:hover) { background: none; box-shadow: none; }
        :root .otd-chat-panel .otd-chat-btn:focus-visible { outline: 2px solid var(--otd-accent, #1d9bf0); }

        .otd-chat-panel .otd-chat-body { position: relative; flex: 1; min-height: 0; overflow: hidden; }
        .otd-chat-panel .otd-chat-frame { display: block; width: calc(100% + var(--otd-chat-cut, 0px)); max-width: none; height: 100%; margin-left: calc(0px - var(--otd-chat-cut, 0px)); border: 0; }
        .otd-chat-panel .otd-chat-note { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; box-sizing: border-box; background: inherit; text-align: center; }
        .otd-chat-panel .otd-chat-note:has(> span:only-child) { pointer-events: none; }
        :root .otd-chat-panel .otd-chat-action { margin: 0; padding: 8px 18px; border: 1px solid var(--otd-line, rgba(136, 153, 166, .5)); border-radius: 999px; background: none; box-shadow: none; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
        :root .otd-chat-panel .otd-chat-popout { border-color: transparent; background: var(--otd-accent-fill, #1da1f2); color: #fff; }
        .otd-chat-panel .otd-chat-why { max-width: 340px; color: var(--otd-text-3, #6c7a89); font-size: 12px; overflow-wrap: anywhere; user-select: text; }
    `);
})();
