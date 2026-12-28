// X's check that a person uses the account. Where X locks the session till it's done, its answers say so (an error of
// code 326, or one that ends up at x.com/account/access; interception.js sees them and keeps the last on
// window.__otdAccountAccess), and the columns just stop. x.com/account/access is then opened in a new tab for the
// check, by the background script, as a page opened by a page itself would be stopped as a pop-up; once in 10
// minutes at most. A notice over the columns says why they stopped and opens it again; back from it, a reload.
// Switch "accountAccess". Loaded by injection.js after otd-common.js.
(() => {
    if(!OTD.isOn("accountAccess")) return;

    const CHECK = "https://x.com/account/access";
    const AGAIN_AFTER = 10 * 60 * 1000;
    const L = OTD.label({
        ru: { asked: "X просит подтвердить, что вы человек: пока проверка не пройдена, X не отдаёт колонкам ничего нового.", opened: "Проверка X открыта в новой вкладке: пройдите её там и вернитесь сюда.", open: "Пройти проверку", reload: "Готово, перезагрузить", close: "Закрыть" },
        en: { asked: "X asks you to confirm you're a person: until you do, X gives the columns nothing new.", opened: "X's check is open in a new tab: take it there and come back here.", open: "Take the check", reload: "Done, reload", close: "Close" },
    });

    let openedAt = -Infinity, last = null, notice = null, opened = false, back = false;
    function report() {
        if(!last) return;
        document.dispatchEvent(new CustomEvent("otd-diagnostic", { detail: JSON.stringify({ kind: "account-access",
            text: `${last.code ? `code ${last.code}, ` : ""}HTTP ${last.status}${last.there ? ", sent to /account/access" : ""}; the check ${opened ? "opened" : "not opened"}` }) }));
    }

    function asked(detail) {
        last = detail || last || { status: 0 };
        draw();
        // by itself, once in a while: the check in a new tab, the background script asked to open it
        if(Date.now() - openedAt > AGAIN_AFTER) {
            openedAt = Date.now();
            window.postMessage({ action: "otdOpenAccountAccess" }, "*");
        }
        report();
    }
    window.addEventListener("message", e => {
        if(e.source !== window || typeof e.data?.otdAccountAccessOpened !== "boolean") return;
        opened = opened || e.data.otdAccountAccessOpened;
        draw();
        report();
    });
    // back from the check: a reload to have the columns again
    document.addEventListener("visibilitychange", () => {
        if(document.visibilityState !== "visible" || !notice || !opened) return;
        back = true;
        draw();
    });

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if(className) node.className = className;
        if(text) node.textContent = text;
        return node;
    };
    function draw() {
        if(!notice) {
            notice = el("div", "otd-account-access");
            notice.setAttribute("role", "alert");
            const text = el("span", "otd-account-access-text");
            const open = el("button", "otd-account-access-open", L.open);
            open.type = "button";
            // a click's own new tab, which no browser stops
            open.addEventListener("click", () => {
                window.open(CHECK, "_blank", "noopener");
                opened = true;
                openedAt = Date.now();
                draw();
                report();
            });
            const reload = el("button", "otd-account-access-reload", L.reload);
            reload.type = "button";
            reload.addEventListener("click", () => location.reload());
            const close = el("button", "otd-account-access-close", "×");
            close.type = "button";
            close.title = L.close;
            close.setAttribute("aria-label", L.close);
            close.addEventListener("click", () => {
                notice.remove();
                notice = null;
            });
            notice.append(text, open, reload, close);
            document.body.append(notice);
        }
        notice.querySelector(".otd-account-access-text").textContent = opened ? L.opened : L.asked;
        notice.querySelector(".otd-account-access-reload").hidden = !back;
        notice.querySelector(".otd-account-access-open").classList.toggle("is-secondary", back);
    }

    document.addEventListener("otd-account-access", e => {
        try {
            asked(JSON.parse(e.detail));
        } catch(err) {
            asked(null);
        }
    });
    // asked before this script was there, as TweetDeck started
    if(window.__otdAccountAccess) asked(window.__otdAccountAccess);

    OTD.addStyle(`
        .otd-account-access { position: fixed; z-index: 10000; top: 12px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
            max-width: min(640px, calc(100vw - 32px)); padding: 10px 12px 10px 16px; border-radius: 12px; box-shadow: 0 6px 24px rgba(0, 0, 0, .25);
            background: var(--otd-panel, #fff); color: var(--otd-text, #14171a); border: 1px solid var(--otd-line, rgba(0, 0, 0, .1)); font-size: 14px; line-height: 1.35; }
        .otd-account-access-text { flex: 1; }
        :root .otd-account-access button { flex: none; height: 32px; padding: 0 14px; border: 0; border-radius: 16px; font: inherit; font-weight: 600; cursor: pointer; }
        :root .otd-account-access :is(.otd-account-access-open, .otd-account-access-reload) { background: var(--otd-accent, #1d9bf0); color: #fff; }
        :root .otd-account-access .otd-account-access-open.is-secondary { background: var(--otd-ghost, rgba(0, 0, 0, .06)); color: inherit; }
        :root .otd-account-access .otd-account-access-close { width: 32px; padding: 0; background: transparent; color: var(--otd-text-2, #657786); font-size: 20px; font-weight: 400; }
        :root .otd-account-access button:hover { filter: brightness(1.1); }
        :root .otd-account-access .otd-account-access-close:hover { background: var(--otd-ghost-hover, rgba(0, 0, 0, .08)); }
        .otd-account-access [hidden] { display: none; }
    `);
})();
