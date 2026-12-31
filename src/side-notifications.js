// The notifications column out of the row and at hand on the side: "Notifications" in the left menu, with the count of
// what's new, slides it out over the columns, and back. It stays TweetDeck's own column, filled and updated as before,
// only drawn beside the left menu instead of among the others, until "back to the columns" in its header; a column's
// header has the button to send it to the side too. Closed by the button again, Esc or a click on another column.
// While the column stands in the row its icon is in the left menu already, and "Notifications" isn't there twice.
// Loaded by injection.js after otd-common.js. Switch "sideNotifications".
(() => {
    if(!OTD.isOn("sideNotifications")) return;

    const LABELS = {
        ru: { name: "Уведомления", dock: "Убрать в боковую панель", undock: "Вернуть в колонки", close: "Закрыть" },
        en: { name: "Notifications", dock: "Move to the side panel", undock: "Back to the columns", close: "Close" },
    };
    const LABEL = OTD.label(LABELS);
    // "1" while the notifications are on the side; the tweets already seen there, by column
    const DOCK = "OTDnotifDock";
    const SEEN = "OTDnotifSeen";
    // TweetDeck gives its notifications column no class of its own: it makes it as an "other" column, whose class
    // is empty, and only the header's icon, read from the column's feed, says what it is
    const ICON = ".column-header .column-type-icon.icon-notifications";
    const KEPT = 60;

    const docked = () => localStorage[DOCK] === "1";
    const columns = () => [...document.querySelectorAll(".js-app-columns > .js-column")].filter(column => column.querySelector(ICON));
    let open = false;
    // when one was asked to be made: opened as TweetDeck has drawn it, and not made twice meanwhile
    let wanted = 0;

    let seen = {};
    try {
        seen = JSON.parse(localStorage[SEEN]) || {};
    } catch(e) {}

    function setOpen(value) {
        open = value && docked() && columns().length > 0;
        document.documentElement.classList.toggle("otd-side-open", open);
        const nav = document.querySelector(".otd-notif-nav");
        nav?.classList.toggle("is-selected", open);
        nav?.setAttribute("aria-expanded", String(open));
        count();
        // a panel on the right closes where the two would overlap (grok-chat.js, x-chat.js)
        if(open) document.dispatchEvent(new CustomEvent("otd-panel-shown", { detail: "side" }));
    }
    document.addEventListener("otd-panel-shown", e => {
        const right = document.querySelector(".otd-grok-panel:not([hidden]), .otd-chat-panel:not([hidden])");
        if((e.detail !== "grok" && e.detail !== "chat") || !open || !right) return;
        if(columns().some(column => column.getBoundingClientRect().right + 24 > right.getBoundingClientRect().left + 1)) setOpen(false);
    });

    function setDocked(value) {
        if(value) localStorage[DOCK] = "1";
        else localStorage.removeItem(DOCK);
        sync();
        if(!value) setOpen(false);
    }

    // none yet: TweetDeck's own "Notifications" column, of the account it prefers
    function add() {
        try {
            const account = TD.storage.accountController.getPreferredAccount("twitter");
            const column = TD.controller.columnManager.makeColumnFor({ type: "interactions", service: "twitter", accountKey: account.getKey() });
            TD.controller.columnManager.addColumnToUI(column);
            return true;
        } catch(e) {
            console.error("[otd] no notifications column:", e);
            return false;
        }
    }

    function toggle() {
        if(!columns().length) {
            if(Date.now() - wanted < 5000) return;
            localStorage[DOCK] = "1";
            if(!add()) return;
            wanted = Date.now();
            return sync();
        }
        if(!docked()) setDocked(true);
        else sync();
        setOpen(!open);
    }

    // what came since the panel was last open: the tweets above the first one seen then
    function count() {
        const badge = document.querySelector(".otd-notif-badge");
        let fresh = 0;
        let changed = false;
        for(const column of columns()) {
            const keys = [...column.querySelectorAll(".js-chirp-container > [data-key]")].map(item => item.dataset.key);
            if(!keys.length) continue;
            const key = column.dataset.column;
            // seen now, or for the first time
            if(open || !docked() || !seen[key]) {
                const latest = keys.slice(0, KEPT);
                if(String(latest) !== String(seen[key])) {
                    seen[key] = latest;
                    changed = true;
                }
                continue;
            }
            const known = new Set(seen[key]);
            const at = keys.findIndex(k => known.has(k));
            fresh += at < 0 ? keys.length : at;
        }
        if(changed) localStorage[SEEN] = JSON.stringify(seen);
        if(!badge) return;
        const text = fresh > 99 ? "99+" : String(fresh);
        if(badge.textContent !== text) badge.textContent = text;
        badge.hidden = !fresh;
    }

    function button(className, title, onClick) {
        const node = document.createElement("button");
        node.type = "button";
        node.className = `column-header-link otd-side-btn ${className}`;
        node.title = title;
        node.setAttribute("aria-label", title);
        node.addEventListener("click", e => {
            // TweetDeck's header scrolls its column to the top
            e.preventDefault();
            e.stopPropagation();
            onClick();
        });
        return node;
    }

    function headerButtons(column) {
        const links = column.querySelector(".column-header .column-header-links");
        if(!links || links.querySelector(".otd-side-btn")) return;
        links.prepend(
            button("otd-side-dock", LABEL.dock, () => setDocked(true)),
            button("otd-side-undock", LABEL.undock, () => setDocked(false)),
            button("otd-side-close", LABEL.close, () => setOpen(false)),
        );
    }

    function addNav() {
        const menu = document.querySelector(".app-header .app-navigator");
        if(!menu || menu.querySelector(".otd-notif-nav")) return;
        const nav = document.createElement("a");
        nav.href = "#";
        nav.className = "link-clean cf app-nav-link padding-h--16 padding-v--2 otd-notif-nav";
        nav.title = LABEL.name;
        nav.setAttribute("data-title", LABEL.name);
        nav.setAttribute("aria-expanded", "false");
        nav.innerHTML = '<div class="obj-left margin-l--2"><i class="icon icon-notifications icon-medium"></i><span class="otd-notif-badge" hidden></span></div>' +
            '<div class="nbfc padding-ts hide-condensed txt-size--14 txt-bold app-nav-link-text"></div>';
        nav.querySelector(".app-nav-link-text").textContent = LABEL.name;
        nav.addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            toggle();
        });
        menu.prepend(nav);
    }

    function sync() {
        const list = columns();
        const on = docked();
        document.documentElement.classList.toggle("otd-side", on && list.length > 0);
        // more columns on the side are narrower, all of them in the window
        document.documentElement.style.setProperty("--otd-side-count", list.length || 1);
        list.forEach((column, i) => {
            column.classList.toggle("otd-docked", on);
            column.style.setProperty("--otd-slot", i);
            headerButtons(column);
        });
        // its icon among the columns' in the left menu: the button does its work
        const hidden = new Set(on ? list.map(column => column.dataset.column) : []);
        for(const item of document.querySelectorAll(".js-column-nav-list li[data-column]")) item.classList.toggle("otd-docked-nav", hidden.has(item.dataset.column));
        addNav();
        const nav = document.querySelector(".otd-notif-nav");
        const inRow = list.length > 0 && !on;
        if(nav && nav.hidden !== inRow) nav.hidden = inRow;
        if(wanted && on && list.length) {
            wanted = 0;
            setOpen(true);
        }
        count();
    }

    // TweetDeck going to a column, by its number or from its list: the side panel opens for its own, closes for another
    const $ = OTD.jQuery();
    const container = () => document.querySelector(".js-app-columns-container");
    // where the columns were scrolled to before TweetDeck goes to one: it must not move for the one that isn't there
    let scrolled = 0;
    document.addEventListener("scroll", e => {
        if(e.target === container()) scrolled = e.target.scrollLeft;
    }, true);
    function columnOf(data = {}) {
        const all = [...document.querySelectorAll(".js-app-columns > .js-column")];
        if(data.index !== undefined) return all[data.index];
        if(data.last) return all[all.length - 1];
        return all.find(column => column.dataset.column === data.columnKey);
    }
    $?.(document).on("uiColumnFocus uiColumnsScrollColumnToCenter", (e, data) => {
        // one just made may not have been moved to the side yet
        if(docked()) sync();
        const column = columnOf(data);
        if(!column) return;
        if(!column.classList.contains("otd-docked")) return setOpen(false);
        $(container()).stop();
        if(container()) container().scrollLeft = scrolled;
        setOpen(true);
    });

    document.addEventListener("mousedown", e => {
        if(open && e.target.closest?.(".js-app-columns-container") && !e.target.closest(".otd-docked")) setOpen(false);
    }, true);
    document.addEventListener("keydown", e => {
        if(e.key !== "Escape" || !open || e.defaultPrevented) return;
        if(/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
        // a window over the columns, or a tweet opened in the panel: TweetDeck's to close
        if([...document.querySelectorAll(".js-modal")].some(modal => getComputedStyle(modal).display !== "none")) return;
        if(document.querySelector(".otd-docked.is-shifted-1, .otd-docked.is-shifted-2")) return;
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
    }, true);

    const icon = shape => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${shape}</svg>`)}")`;
    // Lucide's panel-left-close, columns-3 and x
    const DOCK_ICON = icon("<rect width='18' height='18' x='3' y='3' rx='2'/><path d='M9 3v18'/><path d='m16 15-3-3 3-3'/>");
    const UNDOCK_ICON = icon("<rect width='18' height='18' x='3' y='3' rx='2'/><path d='M9 3v18'/><path d='M15 3v18'/>");
    const CLOSE_ICON = icon("<path d='M18 6 6 18'/><path d='m6 6 12 12'/>");

    OTD.addStyle(`
        html { --otd-side-width: min(380px, calc((100vw - 80px) / var(--otd-side-count, 1))); }
        /* the panel is fixed to the columns' part of the window, which TweetDeck moves for its drawers */
        html.otd-side .app-content { will-change: transform; }
        html.otd-side .app-columns { transform: none !important; }
        html.otd-side .app-columns > .js-column.otd-docked {
            position: fixed !important; top: 0; bottom: 0; left: calc(var(--otd-slot, 0) * var(--otd-side-width)); z-index: 100;
            width: var(--otd-side-width) !important; max-width: none !important; min-width: 0; height: auto !important; margin: 0 !important;
            border-radius: 0 12px 12px 0; visibility: hidden; opacity: 0; transform: translateX(-24px);
            transition: opacity .16s, transform .16s, visibility 0s .16s;
        }
        html.otd-side.otd-side-open .app-columns > .js-column.otd-docked {
            visibility: visible; opacity: 1; transform: none; box-shadow: 14px 0 40px rgba(0, 0, 0, .3); transition: opacity .16s, transform .16s;
        }
        html.otd-side .otd-docked .column-drag-handle { display: none; }
        .js-column-nav-list li.otd-docked-nav { display: none !important; }

        /* TweetDeck draws the line over "Add column" 10px above it */
        .otd-notif-nav { margin-bottom: 14px; }
        .otd-notif-nav .obj-left { position: relative; }
        .otd-notif-nav.is-selected { background-color: var(--otd-nav-hover, rgba(127, 127, 127, .15)); }
        .otd-notif-badge { position: absolute; top: -5px; left: 11px; min-width: 16px; box-sizing: border-box; padding: 0 4px; border-radius: 8px; background: var(--otd-accent-fill, #1d9bf0); color: #fff; font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; pointer-events: none; }
        .otd-notif-badge[hidden] { display: none; }

        .column-header .otd-side-btn { display: inline-block; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; background: none; color: var(--otd-text-2, #8899a6); vertical-align: middle; position: relative; top: -4px; cursor: pointer; }
        html.otd-modern .column-header .otd-side-btn { top: -6px; }
        .column-header .otd-side-btn::before { content: ""; display: block; width: 18px; height: 18px; margin: auto; background: currentColor; -webkit-mask: var(--otd-side-icon) center / contain no-repeat; mask: var(--otd-side-icon) center / contain no-repeat; }
        .column-header .otd-side-btn:hover { background: var(--otd-ghost-hover, rgba(127, 127, 127, .2)); color: var(--otd-text, #fff); }
        .column-header .otd-side-dock { --otd-side-icon: ${DOCK_ICON}; }
        .column-header .otd-side-undock { --otd-side-icon: ${UNDOCK_ICON}; }
        .column-header .otd-side-close { --otd-side-icon: ${CLOSE_ICON}; }
        /* in its column the button that sends it to the side, on the side the ones that bring it back and close */
        .column-header .otd-side-btn.otd-side-undock, .column-header .otd-side-btn.otd-side-close, .otd-docked .column-header .otd-side-btn.otd-side-dock { display: none; }
        .otd-docked .column-header .otd-side-btn.otd-side-undock, .otd-docked .column-header .otd-side-btn.otd-side-close { display: inline-block; }
        /* on the dark theme the panel is the columns' color: an edge and a deeper shade set it apart */
        html.dark.otd-side.otd-side-open .app-columns > .js-column.otd-docked { box-shadow: 1px 0 0 rgba(255, 255, 255, .16), 24px 0 48px 8px rgba(0, 0, 0, .7); }
    `);

    OTD.watch(sync);
})();
