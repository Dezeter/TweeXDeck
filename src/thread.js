// Threads in the new post box, as x.com has them: "+" under the text adds posts after the first, and "Post all"
// publishes them one by one, each a reply to the one before, from the account picked. Each goes the way TweetDeck
// sends a post: its uiSendTweet, answered by dataTweetSent or dataTweetError, so interception.js makes the same
// CreateTweet (or CreateNoteTweet) of it. The first post is prepared by TweetDeck's composer itself, so a reply, a
// quote and media go with it; the added ones are text. When a post doesn't go, the ones after it aren't sent, their
// texts stay, and nothing is sent again by itself. With no post added TweetDeck's own sending isn't touched.
// Loaded by injection.js after otd-common.js. Switch "threads".
(() => {
    if(!OTD.isOn("threads")) return;
    const $ = OTD.jQuery();
    if(!$) return;

    // how long X may take to answer a post, and TweetDeck to upload the first post's media before that
    const TIMEOUT = 90000;
    const UPLOAD_TIMEOUT = 600000;

    const L = OTD.label({
        ru: {
            add: "Добавить пост в тред", post: n => `Пост ${n}`, remove: "Убрать пост", placeholder: "Что дальше?",
            posted: "опубликован", going: "отправляется…", sending: (n, all) => `Публикуется пост ${n} из ${all}…`, sent: all => `Тред опубликован, постов: ${all}`,
            empty: n => `Пост ${n} пустой: напишите что-нибудь или уберите его`, long: n => `Пост ${n} слишком длинный`,
            first: "Первый пост отправить нельзя: проверьте текст, аккаунт и отметку подтверждения",
            schedule: "Тред нельзя отложить по расписанию", account: "Тред публикуется только от одного аккаунта",
            media: "Картинки и видео прикрепляются только к первому посту", filesLost: "Вложения первого поста не сохранились: добавьте их заново",
            none: "Ничего не опубликовано, тексты остались.", partly: (done, all) => `Опубликовано ${done} из ${all}, дальше отправка остановлена.`,
            refused: (n, why) => `X не принял пост ${n}: ${why}`, unknown: n => `Неизвестно, опубликован ли пост ${n}: X его не подтвердил. Проверьте профиль, прежде чем отправлять снова.`,
            goesOn: "Неотправленный пост — в верхнем поле, он пойдёт ответом на последний опубликованный.", profile: "Открыть профиль",
            draft: n => `Остался черновик треда, постов: ${n}`, restore: "Вернуть", discard: "Удалить",
        },
        en: {
            add: "Add a post to the thread", post: n => `Post ${n}`, remove: "Remove post", placeholder: "What's next?",
            posted: "posted", going: "sending…", sending: (n, all) => `Posting ${n} of ${all}…`, sent: all => `Thread posted: ${all} posts`,
            empty: n => `Post ${n} is empty: write something or remove it`, long: n => `Post ${n} is too long`,
            first: "The first post can't be sent: check its text, the account and the confirmation box",
            schedule: "A thread can't be scheduled", account: "A thread is posted from one account only",
            media: "Images and video go with the first post only", filesLost: "The first post's attachments weren't kept: add them again",
            none: "Nothing was posted, your texts are still here.", partly: (done, all) => `${done} of ${all} posted, then it stopped.`,
            refused: (n, why) => `X refused post ${n}: ${why}`, unknown: n => `Post ${n} may or may not be out: X didn't confirm it. Check your profile before sending again.`,
            goesOn: "The post that didn't go is in the box above: it will reply to the last one out.", profile: "Open profile",
            draft: n => `An unsent thread is kept: ${n} posts`, restore: "Bring back", discard: "Delete",
        },
    });

    // TweetDeck's composer is a Flight component, whose state says what the box holds
    let modules = {};
    try {
        window.webpackJsonp.push([["otd-thread"], { "otd-thread": (module, exports, require) => { modules = require.c; } }, [["otd-thread"]]]);
    } catch(e) {
        console.warn("[otd] no webpack runtime", e);
    }
    let registry = null;
    function composerOf(box) {
        registry ||= Object.values(modules).map(m => m.exports).find(x => x?.registry?.findInstanceInfoByNode)?.registry;
        return registry?.findInstanceInfoByNode(box.parentElement).map(info => info.instance).find(i => typeof i.prepareSendTweet === "function" && i.state);
    }

    let parts = [];     // the texts of the posts after the first, as they are in the box
    let job = null;     // the thread being sent
    let draft = null;   // an unsent thread whose box was closed, or changed under it
    let note = null;    // said under the posts: { text, profile, goesOn, problem, passing }
    let bound = null;   // the box on the page and its composer
    let version = 0;    // of the list of posts, to draw it again when it's another

    // one post on its way, TweetDeck's events for it: heard from the start, before TweetDeck's own listeners
    let waiting = null;
    const awaited = data => waiting && data?.request?.requestId === waiting.id && data.request.accountKey === waiting.accountKey;
    // X's words for refusing it. "" when X may have taken it all the same: no answer, its server's failure,
    // "over capacity" (130) or "internal error" (131)
    function reasonOf(response) {
        let errors = response?.errors;
        try {
            errors = JSON.parse(response.responseText).errors || errors;
        } catch(e) {}
        const error = errors?.[0];
        return response?.status >= 500 || [0, 130, 131].includes(error?.code) ? "" : error?.message || "";
    }
    $(document).on("dataTweetSent", (e, data) => {
        if(awaited(data)) waiting.done(data.response?.id_str ? { posted: data.response } : { reason: waiting.refused });
    });
    $(document).on("dataTweetError", (e, data) => {
        if(awaited(data)) waiting.done({ reason: reasonOf(data.response) });
    });
    // the post itself on its way, its media up
    $(document).on("uiSendTweet", (e, data) => {
        if(waiting && data?.requestId === waiting.id && !data.files?.length) waiting.wait(TIMEOUT);
    });
    // X refusing with HTTP 200, which TweetDeck gets as sent without a post (interception.js)
    document.addEventListener("otd-tweet-refused", e => {
        if(waiting) waiting.refused = reasonOf({ errors: [e.detail] });
    });

    function post(data) {
        return new Promise(resolve => {
            let timer = 0;
            const wait = ms => {
                clearTimeout(timer);
                timer = setTimeout(() => done({ reason: "" }), ms);
            };
            const done = result => {
                clearTimeout(timer);
                waiting = null;
                resolve(result);
            };
            waiting = { id: data.requestId, accountKey: data.accountKey, refused: "", wait, done };
            wait(UPLOAD_TIMEOUT);
            try {
                $(document).trigger("uiSendTweet", data);
            } catch(e) {
                console.error("[otd-thread]", e);
                done({ reason: "" });
            }
        });
    }

    // the data of the thread's post i, as TweetDeck's composer makes it for one account
    let serial = 0;
    function dataFor(thread, i) {
        let data = thread.first;
        if(i) {
            data = {
                requestId: `otdThread${Date.now()}-${++serial}`, type: "reply", text: thread.texts[i], files: [], from: [thread.accountKey],
                inReplyToStatusId: thread.posted.id_str, autoPopulateReplyMetadata: true, excludeReplyUserIds: thread.first.excludeReplyUserIds,
            };
        }
        const media = !i && data.accountsMediaIds ? { mediaIds: data.accountsMediaIds[thread.accountKey] } : {};
        return { ...data, ...media, accountKey: thread.accountKey, tweetData: data };
    }

    const length = text => window.twttr?.txt ? window.twttr.txt.parseTweet(text).weightedLength : [...text].length;
    const maxLength = () => window.twttr?.txt?.configs.defaults.maxWeightedTweetLength || 280;

    // why a thread can't be had with what the box holds now
    function unfit(state) {
        if(state.scheduledDate || state.metadata?.originalUpdates?.length) return L.schedule;
        if(state.selectedAccountKeys.length > 1) return L.account;
        return "";
    }
    function problem(box, state) {
        if(unfit(state)) return unfit(state);
        // TweetDeck's own word on the first post: its length, account and the safeguard's check box
        if(box.querySelector(".js-send-button.is-disabled")) return L.first;
        for(const [i, text] of parts.entries()) {
            if(!text.trim()) return L.empty(i + 2);
            if(length(text) > maxLength()) return L.long(i + 2);
        }
        return "";
    }

    // "Post" (and Ctrl+Enter), heard on the box before TweetDeck's composer around it
    function onSend(e) {
        if(bound?.box !== e.currentTarget) return;
        const { box, composer } = bound;
        // already on its way: once is enough
        if(job?.box === box) return e.stopPropagation();
        const state = composer.state;
        // one post, or a direct message: TweetDeck's own
        if(!parts.length || state.tweetType === "message") {
            note = null;
            return;
        }
        e.stopPropagation();
        if(job || state.sendingStatus !== "ready") return;
        const wrong = problem(box, state);
        if(wrong) {
            note = { text: wrong, problem: true };
            return draw();
        }
        start(box, composer, state);
    }

    function start(box, composer, state) {
        const url = state.quotedTweet ? ` ${state.quotedTweet.getChirpURL()}` : "";
        const first = composer.prepareSendTweet({ ...state, hasQuotedTweet: !!state.quotedTweet, rawTweetText: state.tweetText + url });
        job = {
            box, composer, first, accountKey: first.from[0], done: 0, posted: null,
            texts: [state.tweetText, ...parts], inReplyTo: state.inReplyTo, quotedTweet: state.quotedTweet,
        };
        parts = [];
        note = null;
        version++;
        // as TweetDeck's own send: the box locked, the button spinning
        composer.mergeState({ sendingStatus: "sending" });
        draw();
        run(job);
    }

    async function run(thread) {
        while(thread.done < thread.texts.length) {
            const result = await post(dataFor(thread, thread.done));
            if(!result.posted) return stop(thread, result.reason);
            thread.posted = result.posted;
            thread.done++;
            version++;
            draw();
        }
        finish(thread);
    }

    // the box still has what the thread was sent from
    const untouched = thread => bound?.composer === thread.composer && thread.box.isConnected
        && thread.composer.state.tweetText === thread.texts[0] && thread.composer.state.inReplyTo === thread.inReplyTo;

    function finish(thread) {
        const { composer } = thread;
        const mine = untouched(thread);
        job = null;
        note = null;
        version++;
        if(mine) {
            composer.removeFiles();
            composer.mergeState({ tweetText: "", quotedTweet: null });
            // TweetDeck's own end of a send: the panel closes, or starts over with "Stay open"
            composer.enterSuccessState({ stopPropagation() {} });
        } else if(bound?.composer === composer) {
            composer.mergeState({ sendingStatus: "ready" });
        }
        draw();
        OTD.notify(L.sent(thread.texts.length));
    }

    function screenName(accountKey) {
        try {
            return TD.controller.clients.getClient(accountKey).oauth.account.getUsername();
        } catch(e) {
            return "";
        }
    }

    // the last post that went out, for the composer to reply to
    function chirpOf(thread) {
        const name = thread.posted.user?.screen_name || "";
        try {
            const client = TD.controller.clients.getClient(thread.accountKey) || TD.controller.clients.getPreferredClient();
            const chirp = client.processTweet(structuredClone(thread.posted));
            if(chirp) return chirp;
        } catch(e) {
            console.error("[otd-thread]", e);
        }
        return { id: thread.posted.id_str, htmlText: "", user: { screenName: name, name, profileImageURL: "" } };
    }

    function stop(thread, reason) {
        const { composer, texts, done } = thread;
        const mine = untouched(thread);
        job = null;
        version++;
        const held = {
            first: texts[done], parts: texts.slice(done + 1), accountKey: thread.accountKey,
            inReplyTo: done ? chirpOf(thread) : thread.inReplyTo, quotedTweet: done ? null : thread.quotedTweet,
            hadFiles: !done && !!thread.first.files?.length,
        };
        const text = [done ? L.partly(done, texts.length) : reason ? L.none : "", reason ? L.refused(done + 1, reason) : L.unknown(done + 1)].filter(Boolean).join(" ");
        note = { text, profile: screenName(thread.accountKey), goesOn: done > 0 };
        if(bound?.composer === composer) composer.mergeState({ sendingStatus: "ready" });
        if(mine) {
            parts = held.parts;
            // the first post is out: the box goes on from it, TweetDeck's reply to it
            if(done) put(held);
        } else {
            draft = held;
        }
        draw();
        OTD.notify(text, true);
    }

    // the box filled with a thread's next post, as TweetDeck opens a new post or a reply in it
    function put(held) {
        const { composer } = bound;
        composer.removeFiles();
        composer.mergeState({ inReplyTo: null, quotedTweet: null, tweetText: "" });
        const compose = { type: "tweet", text: held.first, from: [held.accountKey], quotedTweet: held.quotedTweet || undefined };
        if(held.inReplyTo) Object.assign(compose, { type: "reply", popFromInline: true, inReplyTo: held.inReplyTo, mentions: [], autoPopulateReplyMetadata: true });
        $(document).trigger("uiDockedComposeTweet", compose);
        if(held.inReplyTo && held.quotedTweet) bound?.composer.mergeState({ quotedTweet: held.quotedTweet });
    }

    // the box is gone (the panel closed): what was in it is kept
    function leave() {
        const { composer, held } = bound;
        bound = null;
        // a thread on its way has its own texts
        if(job) return;
        const state = composer.state;
        const now = state.tweetType === "message" ? held : { first: state.tweetText, inReplyTo: state.inReplyTo, quotedTweet: state.quotedTweet, accountKey: state.selectedAccountKeys[0] };
        if(parts.length && now && [now.first, ...parts].some(text => text.trim())) draft = { ...now, parts, hadFiles: held?.hadFiles };
        if(!draft) note = null;
        parts = [];
        version++;
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if(className) node.className = className;
        if(text !== undefined) node.textContent = text;
        return node;
    }
    function button(className, text, label, click) {
        const node = el("button", className, text);
        node.type = "button";
        if(label) node.setAttribute("aria-label", node.title = label);
        node.addEventListener("click", e => {
            e.preventDefault();
            click();
        });
        return node;
    }
    // the page is watched: written only when it's another
    function set(node, key, value) {
        if(node[key] !== value) node[key] = value;
    }
    const fit = area => {
        area.style.height = "auto";
        area.style.height = `${area.scrollHeight + 2}px`;
    };

    function count(node, text) {
        const left = maxLength() - length(text);
        set(node, "textContent", String(left));
        node.classList.toggle("is-over", left < 0);
    }

    function partNode(text, i, thread) {
        const node = el("div", "otd-thread-part");
        const head = el("div", "otd-thread-head");
        const counter = el("span", "otd-thread-count");
        const area = el("textarea", "otd-thread-text");
        head.append(el("span", "", L.post(i + 2)));
        if(thread) head.append(el("span", "otd-thread-state", i + 1 < thread.done ? `✓ ${L.posted}` : i + 1 === thread.done ? L.going : ""));
        head.append(counter);
        if(!thread) {
            head.append(button("otd-thread-remove", "×", L.remove, () => {
                parts.splice(i, 1);
                note = null;
                version++;
                draw();
                const areas = bound.box.querySelectorAll(".otd-thread-text");
                (areas[i - 1] || bound.box.querySelector("textarea.js-compose-text"))?.focus();
            }));
        }
        area.placeholder = L.placeholder;
        area.setAttribute("aria-label", L.post(i + 2));
        area.rows = 2;
        area.value = text;
        area.disabled = !!thread;
        count(counter, text);
        area.addEventListener("input", () => {
            parts[i] = area.value;
            fit(area);
            count(counter, area.value);
            if(note?.passing) note = null;
            draw();
        });
        area.addEventListener("keydown", e => {
            if(e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            e.stopPropagation();
            $(area).trigger("uiComposeSendTweet", {});
        });
        // TweetDeck's media go with the first post, whatever box they're pasted in
        area.addEventListener("paste", e => {
            if(![...e.clipboardData?.items || []].some(item => item.kind === "file")) return;
            note = { text: L.media, passing: true };
            draw();
        });
        node.append(head, area);
        return node;
    }

    function build() {
        const root = el("div", "otd-thread");
        const kept = el("div", "otd-thread-draft");
        kept.append(el("span", ""), button("otd-thread-restore", L.restore, "", () => {
            const held = draft;
            draft = null;
            if(held.hadFiles) note = { ...note, text: [note?.text, L.filesLost].filter(Boolean).join(" ") };
            put(held);
            parts = held.parts.slice();
            version++;
            draw();
        }), button("otd-thread-discard", L.discard, "", () => {
            draft = null;
            note = null;
            draw();
        }));
        const said = el("div", "otd-thread-note");
        said.setAttribute("role", "status");
        const link = el("a", "", L.profile);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        said.append(el("span", ""), link);
        const add = button("otd-thread-add", "", "", () => {
            parts.push("");
            note = null;
            version++;
            draw();
            [...bound.box.querySelectorAll(".otd-thread-text")].at(-1)?.focus();
        });
        add.append(el("span", "otd-thread-plus", "+"), el("span", "", L.add));
        root.append(el("div", "otd-thread-parts"), said, kept, add);
        return root;
    }

    function draw() {
        if(!bound) return;
        const { box, composer } = bound;
        const state = composer.state;
        const inner = box.querySelector(".antiscroll-inner");
        if(!inner) return;
        let root = inner.querySelector(":scope > .otd-thread");
        if(!root) {
            root = build();
            inner.insertBefore(root, inner.querySelector(":scope > .js-compose-hint"));
        }
        const message = state.tweetType === "message";
        set(root, "hidden", message);
        const mine = job?.box === box ? job : null;
        const shown = mine ? mine.texts.slice(1) : parts;
        const list = root.querySelector(".otd-thread-parts");
        if(list.dataset.version !== String(version)) {
            list.dataset.version = version;
            list.replaceChildren(...shown.map((text, i) => partNode(text, i, mine)));
            list.querySelectorAll("textarea").forEach(fit);
        }
        const files = !!state.files?.length;
        if(!message) bound.held = { first: state.tweetText, inReplyTo: state.inReplyTo, quotedTweet: state.quotedTweet, accountKey: state.selectedAccountKeys[0], hadFiles: files };

        const why = unfit(state);
        // what stood in the way of sending is said only while it does
        if(note?.problem && problem(box, state) !== note.text) note = null;
        const add = root.querySelector(".otd-thread-add");
        set(add, "hidden", !!job || !!draft);
        set(add, "disabled", !!why);
        set(add, "title", why);

        const said = root.querySelector(".otd-thread-note");
        const goesOn = note?.goesOn && state.inReplyTo && !draft ? ` ${L.goesOn}` : "";
        const text = job ? L.sending(job.done + 1, job.texts.length) : note ? note.text + goesOn : parts.length ? why || (files ? L.media : "") : "";
        set(said, "hidden", !text);
        set(said.firstChild, "textContent", text);
        said.classList.toggle("is-error", !job && !!note);
        const profile = !job && note?.profile;
        set(said.lastChild, "hidden", !profile);
        if(profile) set(said.lastChild, "href", `https://x.com/${encodeURIComponent(profile)}`);

        const kept = root.querySelector(".otd-thread-draft");
        set(kept, "hidden", !draft || !!job);
        if(draft) set(kept.firstChild, "textContent", L.draft(draft.parts.length + 1));

        // "Post all", as x.com's button says it
        const all = !message && !state.scheduledDate && (mine ? true : parts.length > 0);
        const send = box.querySelector(".js-send-button");
        const label = send?.textContent.trim();
        if(all && /^(Post|Tweet)$/.test(label)) send.textContent = `${label} all`;
        else if(!all && /^(Post|Tweet) all$/.test(label)) send.textContent = label.slice(0, -4);

        // a thread can't be scheduled, nor turn into a direct message
        const locked = !message && (!!mine || parts.length > 0);
        for(const other of box.querySelectorAll(".js-schedule-button, .js-dm-button")) {
            const off = locked && !(state.scheduledDate && other.classList.contains("js-schedule-button"));
            if(off && !other.disabled) {
                other.disabled = true;
                other.dataset.otdThread = "";
            } else if(!off && "otdThread" in other.dataset) {
                other.disabled = false;
                delete other.dataset.otdThread;
            }
        }
    }

    OTD.watch(() => {
        const box = document.querySelector(".js-docked-compose");
        if(bound && bound.box !== box) leave();
        if(!box) return;
        if(!bound) {
            const composer = composerOf(box);
            if(!composer) return;
            bound = { box, composer };
            version++;
            $(box).on("uiComposeSendTweet", onSend);
            // the part last typed in takes the emoji picker's emoji
            box.addEventListener("focusin", e => {
                if(!e.target.matches("textarea")) return;
                box.querySelectorAll("[data-otd-target]").forEach(area => delete area.dataset.otdTarget);
                if(e.target.matches(".otd-thread-text")) e.target.dataset.otdTarget = "";
            });
        }
        draw();
    });

    window.addEventListener("beforeunload", e => {
        if(!job && !draft && !parts.some(text => text.trim())) return;
        e.preventDefault();
        e.returnValue = "";
    });

    const ROOT = ".js-docked-compose .otd-thread";
    OTD.addStyle(`
        .otd-thread { --otd-t-bg: #fff; --otd-t-text: #14171a; --otd-t-muted: #66757f; --otd-t-line: var(--otd-line, rgba(127, 127, 127, .3)); margin: 8px 0 !important; }
        html.dark .otd-thread { --otd-t-bg: var(--otd-panel, #15202b); --otd-t-text: var(--otd-text, #fff); --otd-t-muted: var(--otd-text-3, #8899a6); }
        html.otd-composer .otd-thread { --otd-t-bg: var(--otd-panel, #fff); --otd-t-text: var(--otd-text, #0f1419); --otd-t-muted: var(--otd-text-3, #66757f); }
        .js-docked-compose .antiscroll-inner > .otd-thread { order: 7; }
        /* with posts under it, the first box is no taller than its text, over TweetDeck's own inline height */
        html.otd-composer .js-docked-compose .antiscroll-inner:has(> .otd-thread:not([hidden]) .otd-thread-part) textarea.compose-text { min-height: 72px; height: 72px !important; }
        @supports (field-sizing: content) { html.otd-composer .js-docked-compose .antiscroll-inner:has(> .otd-thread:not([hidden]) .otd-thread-part) textarea.compose-text { height: auto !important; } }
        ${ROOT}[hidden], ${ROOT} [hidden] { display: none !important; }
        ${ROOT} .otd-thread-part, ${ROOT} .otd-thread-note, ${ROOT} .otd-thread-draft { box-sizing: border-box; margin: 0 0 8px; padding: 8px 12px; border: 1px solid var(--otd-t-line); border-radius: 12px; background: var(--otd-t-bg); color: var(--otd-t-text); }
        ${ROOT} .otd-thread-head { display: flex; align-items: center; gap: 8px; min-height: 22px; color: var(--otd-t-muted); font-size: 12px; font-weight: 700; }
        ${ROOT} .otd-thread-state, ${ROOT} .otd-thread-count { font-weight: 400; }
        ${ROOT} .otd-thread-count { margin-left: auto; }
        ${ROOT} .otd-thread-count.is-over { color: #e0245e; font-weight: 700; }
        ${ROOT} textarea.otd-thread-text { display: block; box-sizing: border-box; width: 100%; min-height: 44px; max-height: 40vh; margin: 2px 0 0; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; color: var(--otd-t-text); font-family: inherit; font-size: 15px; line-height: 20px; resize: none; }
        ${ROOT} .otd-thread-part:focus-within { border-color: var(--otd-accent, #1d9bf0); }
        ${ROOT} textarea.otd-thread-text:focus { border: 0; box-shadow: none; }
        ${ROOT} textarea.otd-thread-text:disabled { opacity: .6; }
        ${ROOT} button.otd-thread-remove { flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--otd-t-muted); font-size: 18px; line-height: 20px; }
        ${ROOT} button.otd-thread-remove:hover, ${ROOT} button.otd-thread-remove:focus-visible { background: var(--otd-accent-tint, rgba(29, 155, 240, .15)); color: var(--otd-t-text); }
        ${ROOT} .otd-thread-note { font-size: 13px; line-height: 18px; overflow-wrap: anywhere; }
        ${ROOT} .otd-thread-note.is-error { border-color: #e0245e; }
        ${ROOT} .otd-thread-note a { display: block; margin-top: 4px; color: var(--otd-accent, #1d9bf0); }
        ${ROOT} .otd-thread-draft { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 13px; }
        ${ROOT} .otd-thread-draft span { flex: 1 0 100%; }
        ${ROOT} .otd-thread-draft button, ${ROOT} button.otd-thread-add { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border: 1px solid var(--otd-t-line); border-radius: 16px; background: var(--otd-t-bg); color: var(--otd-accent, #1d9bf0); font-size: 13px; font-weight: 700; line-height: 30px; cursor: pointer; }
        ${ROOT} .otd-thread-draft button:hover, ${ROOT} .otd-thread-draft button:focus-visible, ${ROOT} button.otd-thread-add:hover, ${ROOT} button.otd-thread-add:focus-visible { background: var(--otd-t-bg); border-color: var(--otd-accent, #1d9bf0); color: var(--otd-accent, #1d9bf0); }
        ${ROOT} button.otd-thread-add[disabled] { border-color: var(--otd-t-line); color: var(--otd-t-muted); opacity: .7; cursor: default; }
        ${ROOT} .otd-thread-plus { font-size: 20px; font-weight: 400; line-height: 28px; }
        .js-docked-compose button[data-otd-thread]:disabled { opacity: .4; cursor: default; }
    `);
})();
