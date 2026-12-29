// Grok in TweeXDeck: a panel on the right with a chat, as x.com's own Grok, its past chats and the tweets asked
// about. "Ask Grok" under a tweet, or G with the pointer over it (or on the selected one): with the panel closed, a new
// chat that explains it at once; with it open, the tweet goes into the box, to ask about in one's own words. The tweet
// goes with the question (text, author, date, link, pictures' descriptions, the tweet it quotes). It's X's Grok with
// the user's X session, so it's limited as Grok on x.com is. X's web app asks it: a chat made by
// CreateGrokConversation, its answers from 2/grok/add_response.json, one JSON object after another. The past chats are
// grok-history.js's. Switch "grokChat". Loaded by injection.js after otd-common.js and grok-history.js.
(() => {
    if(!OTD.isOn("grokChat")) return;

    const LABEL = OTD.label({
        ru: {
            ask: "Спросить Grok", askKey: "Спросить Grok (G)", title: "Grok", fresh: "Новый чат", past: "История чатов", site: "Открыть на x.com",
            close: "Закрыть", send: "Отправить", stop: "Остановить", placeholder: "Спросите что угодно…", withPost: "Вопрос (необязательно)…",
            thinking: "Grok думает…", drop: "Убрать пост", hello: "Чем помочь?", hint: "Наведите на твит и нажмите G, чтобы спросить про него",
            explain: "Объясни этот пост", check: "Проверь, правда ли это", context: "Какой тут контекст?", reply: "Предложи ответ на пост",
            trending: "Что сейчас обсуждают в X?", write: "Помоги написать пост", stopped: "Остановлено", copy: "Копировать", copied: "Скопировано",
            retry: "Повторить", search: "Поиск по чатам", today: "Сегодня", yesterday: "Вчера", earlier: "Раньше", untitled: "Чат без названия",
            noChats: "Здесь появятся ваши чаты с Grok", nothing: "Ничего не нашлось", loading: "Загружаю…",
            remoteFailed: "Чаты с x.com не загрузились, показаны только начатые в TweeXDeck", loadFailed: "Этот чат не загрузился, откройте его на x.com",
            limit: "Лимит Grok на этом аккаунте исчерпан, попробуйте позже", until: time => `Лимит Grok на этом аккаунте исчерпан до ${time}`,
            refused: status => `X не пускает к Grok (HTTP ${status})`, failed: status => `Grok не ответил (HTTP ${status})`,
            noChat: status => `X не начал чат с Grok (${status ? `HTTP ${status}` : "нет номера чата"})`, offline: "Нет связи с Grok",
            empty: "Grok ничего не ответил", emptyWith: name => `${name} ничего не ответил, выберите другую модель`,
            model: "Модель Grok", auto: "Авто", resize: "Ширина панели: тяните край, двойной клик вернёт прежнюю", picture: "Grok сделал картинку, она в этом чате на x.com",
        },
        en: {
            ask: "Ask Grok", askKey: "Ask Grok (G)", title: "Grok", fresh: "New chat", past: "Chat history", site: "Open on x.com",
            close: "Close", send: "Send", stop: "Stop", placeholder: "Ask anything…", withPost: "Question (optional)…",
            thinking: "Grok is thinking…", drop: "Remove the post", hello: "How can I help?", hint: "Point at a tweet and press G to ask about it",
            explain: "Explain this post", check: "Is this true?", context: "What's the context here?", reply: "Suggest a reply to it",
            trending: "What's being talked about on X?", write: "Help me write a post", stopped: "Stopped", copy: "Copy", copied: "Copied",
            retry: "Try again", search: "Search chats", today: "Today", yesterday: "Yesterday", earlier: "Earlier", untitled: "Untitled chat",
            noChats: "Your chats with Grok will be here", nothing: "Nothing found", loading: "Loading…",
            remoteFailed: "x.com's chats didn't load, only the ones started in TweeXDeck are shown", loadFailed: "This chat didn't load, open it on x.com",
            limit: "This account's Grok limit is used up, try again later", until: time => `This account's Grok limit is used up till ${time}`,
            refused: status => `X doesn't let you to Grok (HTTP ${status})`, failed: status => `Grok didn't answer (HTTP ${status})`,
            noChat: status => `X didn't start a Grok chat (${status ? `HTTP ${status}` : "no chat number"})`, offline: "Couldn't reach Grok",
            empty: "Grok answered nothing", emptyWith: name => `${name} answered nothing, pick another model`,
            model: "Grok model", auto: "Auto", resize: "Panel width: drag the edge, double-click for the usual one", picture: "Grok made a picture, it's in this chat on x.com",
        },
    });

    // this extension's own drawings
    const svg = body => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
    const line = d => svg(`<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`);
    const ICON = svg('<path fill="currentColor" d="M11 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7zm7 11c.3 2.1 1.1 2.9 3 3.2-1.9.3-2.7 1.1-3 3.3-.3-2.2-1.1-3-3-3.3 1.9-.3 2.7-1.1 3-3.2z"/>');
    const ICONS = {
        fresh: line("M12 5H7a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-5M17.5 3.8a1.9 1.9 0 0 1 2.7 2.7L12 14.7l-3.5.8.8-3.5z"),
        past: line("M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5v4h4M12 8v4.5l3 1.8"),
        site: line("M14 4h6v6M20 4l-8.5 8.5M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"),
        close: line("M6 6l12 12M18 6L6 18"),
        send: line("M12 19V5M6 11l6-6 6 6"),
        stop: svg('<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/>'),
        copy: line("M9 9h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM5 15H4.8a.8.8 0 0 1-.8-.8V5a1 1 0 0 1 1-1h9.2c.4 0 .8.4.8.8V5"),
        retry: line("M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4h-4"),
    };
    const SITE = "https://x.com/i/grok";

    const report = text => document.dispatchEvent(new CustomEvent("otd-diagnostic", { detail: JSON.stringify({ kind: "grok", text }) }));
    const failure = (status, message, extra) => Object.assign(new Error(message || `HTTP ${status}`), { status, ...extra });

    // --- X --------------------------------------------------------------------
    // The id of CreateGrokConversation from x.com's main.js (interception.js finds it and keeps it a day), then the one
    // x.com has; main.js not having it is asked again an hour later
    const CONVERSATION_ID = "vvC5uy7pWWHXS2aDi1FZeA";
    let mainFailedAt = -Infinity;
    async function conversationQuery() {
        if(typeof graphqlQuery === "function" && Date.now() - mainFailedAt > 60 * 60 * 1000) {
            try {
                return { ...(await graphqlQuery("CreateGrokConversation", "mutation", "OTDgrokConversationQuery")), from: "x.com's main.js" };
            } catch(e) {
                mainFailedAt = Date.now();
            }
        }
        return { id: CONVERSATION_ID, from: "the id it had" };
    }

    async function createConversation(signal) {
        const query = await conversationQuery();
        const path = `/i/api/graphql/${query.id}/CreateGrokConversation`;
        const res = await fetch(`https://${location.hostname}${path}`, {
            method: "POST", credentials: "include", signal,
            headers: await OTD.xHeaders(path, "POST", { "content-type": "application/json" }),
            body: JSON.stringify({ variables: {}, queryId: query.id }),
        });
        let data = null;
        try {
            data = await res.json();
        } catch(e) {}
        const id = data?.data?.create_grok_conversation?.conversation_id;
        if(res.ok && id) return id;
        // an id X has dropped: asked again next time
        if(res.status === 400 || res.status === 404) delete localStorage.OTDgrokConversationQuery;
        report(`no chat by ${query.from}: HTTP ${res.status}${data?.errors?.[0]?.message ? `, ${String(data.errors[0].message).slice(0, 120)}` : ""}`);
        throw failure(res.ok ? 0 : res.status, "no chat", { noChat: true });
    }

    // add_response.json at grok.x.com, as x.com's app asked it, then at api.x.com, where the translation is
    // (grok-translate.js), then on x.com itself: the next one when an address isn't there. Without a model X picks its
    // own, and one is named when picked in the panel, or if X says the request is wrong without it
    const ENDPOINTS = [
        { host: `grok.${location.hostname}`, path: "/2/grok/add_response.json" },
        { host: `api.${location.hostname}`, path: "/2/grok/add_response.json" },
        { host: location.hostname, path: "/i/api/2/grok/add_response.json" },
    ];
    const MODEL = "grok-3";
    let endpoint = 0, model = "";

    // The models the panel offers, by the names add_response took in December 2026 (to one it doesn't know it answers
    // with nothing); "" leaves the choice to X
    const MODELS = [["", LABEL.auto], ["grok-4", "Grok 4"], ["grok-3", "Grok 3"]];
    const picked = () => MODELS.some(([id]) => id === localStorage.OTDgrokModel) ? localStorage.OTDgrokModel : "";

    async function addResponse(conversationId, responses, chosen, signal) {
        let last = failure(0, "no answer");
        for(let tries = 0; tries < ENDPOINTS.length + 1; tries++) {
            const at = ENDPOINTS[endpoint];
            const option = chosen || model;
            const body = {
                responses, systemPromptName: "", conversationId,
                ...(option ? { grokModelOptionId: option } : {}),
                returnSearchResults: true, returnCitations: true,
                promptMetadata: { promptSource: "NATURAL", action: "INPUT" },
                imageGenerationCount: 4,
                requestFeatures: { eagerTweets: true, serverHistory: true },
            };
            let res;
            try {
                res = await fetch(`https://${at.host}${at.path}`, {
                    method: "POST", credentials: "include", signal,
                    headers: await OTD.xHeaders(at.path, "POST", { "content-type": "text/plain;charset=UTF-8" }),
                    body: JSON.stringify(body),
                });
            } catch(e) {
                if(signal.aborted) throw e;
                report(`no answer from ${at.host}: ${String(e?.message || e).slice(0, 120)}`);
                last = failure(0, String(e?.message || e));
                endpoint = (endpoint + 1) % ENDPOINTS.length;
                continue;
            }
            if(res.ok) return { res, host: at.host };
            let said = "";
            try {
                said = String((await res.json())?.errors?.[0]?.message || "").slice(0, 120);
            } catch(e) {}
            report(`HTTP ${res.status} from ${at.host}${option ? ` with ${option}` : ""}${said ? `: ${said}` : ""}`);
            last = failure(res.status, said, { reset: Number(res.headers.get("x-rate-limit-reset")) || 0 });
            // gone, or turned away before X's own code could say why
            if(res.status === 404 || res.status === 410 || (res.status === 403 && !said)) endpoint = (endpoint + 1) % ENDPOINTS.length;
            else if(res.status === 400 && !option) model = MODEL;
            else break;
        }
        throw last;
    }

    // The answer's JSON objects, one after another, as they arrive: split by their braces, not by lines, a chunk may
    // end anywhere
    function jsonObjects(found) {
        let buffer = "", depth = 0, start = -1, string = false, escaped = false, at = 0;
        return chunk => {
            buffer += chunk;
            for(; at < buffer.length; at++) {
                const c = buffer[at];
                if(string) {
                    if(escaped) escaped = false;
                    else if(c === "\\") escaped = true;
                    else if(c === '"') string = false;
                } else if(c === '"' && depth) string = true;
                else if(c === "{") {
                    if(depth++ === 0) start = at;
                } else if(c === "}" && depth > 0 && --depth === 0) {
                    let object = null;
                    try {
                        object = JSON.parse(buffer.slice(start, at + 1));
                    } catch(e) {}
                    if(object) found(object);
                    start = -1;
                }
            }
            // what's been read through goes
            const keep = depth ? start : buffer.length;
            buffer = buffer.slice(keep);
            at -= keep;
            start -= keep;
        };
    }

    // One object of the answer: its words (the "final" ones, or all without a tag), what Grok says it's doing
    // (thinking, a "header"), a picture it made, the limit, X's error
    function heard(object, turn, seen) {
        const error = object.errors?.[0] || object.error;
        if(error) turn.problem = String(error.message || error).slice(0, 300);
        const result = object.result;
        if(!result) return;
        for(const key of Object.keys(result)) seen.keys.add(key);
        if(result.imageAttachment) turn.picture = true;
        if(typeof result.message !== "string") return;
        if(result.responseType === "limiter") turn.problem = result.message;
        else if(result.isThinking || result.messageTag === "header") {
            if(result.messageTag === "header") turn.doing = result.message.trim();
        } else if(!result.messageTag || result.messageTag === "final") turn.answer += result.message;
        else seen.tags.add(result.messageTag);
    }

    // --- the tweet asked about ------------------------------------------------
    const plain = text => TD.util.removeHTMLCodes(String(text || ""));
    function postText(tweet) {
        let text = plain(tweet.text);
        for(const url of tweet.entities?.urls || []) if(url.url) text = text.split(url.url).join(url.expanded_url || url.url);
        for(const media of tweet.entities?.media || []) if(media.url) text = text.split(media.url).join("");
        return text.trim();
    }
    function postPictures(tweet) {
        const media = tweet.entities?.media || [];
        if(!media.length) return "";
        const kinds = media.map(m => m.type === "photo" ? "a photo" : m.type === "animated_gif" ? "a GIF" : "a video");
        const alts = media.map(m => m.ext_alt_text).filter(Boolean);
        return `\n[With ${kinds.join(", ")}${alts.length ? `; described as: ${alts.join(" | ")}` : ""}]`;
    }
    const linkOf = tweet => tweet.getChirpURL?.() || `https://x.com/${tweet.user?.screenName}/status/${tweet.id}`;
    function postBlock(tweet) {
        const user = tweet.user || {};
        const when = tweet.created instanceof Date && !isNaN(tweet.created) ? `, ${tweet.created.toISOString().slice(0, 16).replace("T", " ")} UTC` : "";
        return `A post on X by @${user.screenName} (${user.name})${when}: ${linkOf(tweet)}\n"""\n${postText(tweet)}\n"""${postPictures(tweet)}`;
    }
    function postOf(chirp) {
        const tweet = chirp?.getMainTweet?.() || chirp;
        if(!tweet?.user?.screenName) return null;
        return { id: String(tweet.id), tweet, quoted: tweet.quotedTweet && !tweet.quotedTweetMissing ? tweet.quotedTweet : null };
    }
    // what's shown of it, and the block of text that goes to Grok with the question
    function attachmentOf({ id, tweet, quoted }) {
        const media = tweet.entities?.media?.[0]?.media_url_https;
        return {
            card: {
                id, name: tweet.user.name || tweet.user.screenName, screenName: tweet.user.screenName, url: linkOf(tweet), text: postText(tweet),
                avatar: tweet.user.profileImageURL || "", image: media ? `${media}:small` : "",
            },
            block: `${postBlock(tweet)}${quoted ? `\n\nThe post quotes:\n${postBlock(quoted)}` : ""}`,
        };
    }

    // --- markdown -------------------------------------------------------------
    // Grok's marks of what it cites, which x.com draws as chips, go: they say nothing here
    const tidy = text => text.replace(/<grok:render\b[\s\S]*?<\/grok:render>/g, "").replace(/<\/?grok:[^>]*>/g, "").replace(/<\/?grok[^>]*$/, "")
        .replace(/\[(?:post|web|image):\d+\]/g, "");
    const el = (tag, text, className) => {
        const node = document.createElement(tag);
        if(text) node.textContent = text;
        if(className) node.className = className;
        return node;
    };
    const link = (href, text, className) => {
        const a = el("a", text, className);
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        return a;
    };
    const INLINE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'()\[\]]*[^\s<>"'()\[\].,:;!?])/g;
    function inline(parent, text) {
        let last = 0;
        for(const match of text.matchAll(INLINE)) {
            parent.append(text.slice(last, match.index));
            const [all, code, bold, name, href, bare] = match;
            parent.append(code ? el("code", code) : bold ? el("strong", bold) : href ? link(href, name) : link(bare, bare));
            last = match.index + all.length;
        }
        parent.append(text.slice(last));
    }
    // a table's row: its cells between "|"; the line under its head, of dashes
    const cells = row => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
    const RULE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?$/;
    function table(head, rows) {
        const row = (values, tag) => {
            const tr = el("tr");
            for(const value of values) {
                const cell = el(tag);
                inline(cell, value);
                tr.append(cell);
            }
            return tr;
        };
        const thead = el("thead"), tbody = el("tbody"), node = el("table"), box = el("div", "", "otd-grok-table");
        thead.append(row(head, "th"));
        tbody.append(...rows.map(values => row(values, "td")));
        node.append(thead, tbody);
        box.append(node);
        return box;
    }
    // paragraphs, lists, headings, code, tables; everything Grok writes goes in as text
    function markdown(box, text) {
        box.textContent = "";
        let list = null, paragraph = null, code = null;
        const lines = tidy(text).split("\n");
        for(let at = 0; at < lines.length; at++) {
            const line = lines[at];
            if(/^\s*```/.test(line)) {
                if(code) code = null;
                else {
                    code = el("code");
                    const pre = el("pre");
                    pre.append(code);
                    box.append(pre);
                }
                list = paragraph = null;
                continue;
            }
            if(code) {
                code.append(`${line}\n`);
                continue;
            }
            if(!line.trim()) {
                list = paragraph = null;
                continue;
            }
            if(line.includes("|") && RULE.test(lines[at + 1] || "")) {
                const rows = [];
                let next = at + 2;
                for(; next < lines.length && lines[next].includes("|"); next++) rows.push(cells(lines[next]));
                box.append(table(cells(line), rows));
                at = next - 1;
                list = paragraph = null;
                continue;
            }
            const heading = line.match(/^#{1,6}\s+(.*)/);
            const item = line.match(/^\s*(?:[-*•]|(\d{1,3})[.)])\s+(.*)/);
            if(heading) {
                const node = el("p", "", "otd-grok-h");
                inline(node, heading[1]);
                box.append(node);
                list = paragraph = null;
            } else if(item) {
                const tag = item[1] ? "ol" : "ul";
                if(list?.tagName.toLowerCase() !== tag) {
                    list = el(tag);
                    if(item[1]) list.start = Number(item[1]);
                    box.append(list);
                }
                const node = el("li");
                inline(node, item[2]);
                list.append(node);
                paragraph = null;
            } else {
                if(paragraph) paragraph.append(el("br"));
                else box.append(paragraph = el("p"));
                inline(paragraph, line.trim());
                list = null;
            }
        }
    }

    // --- the chat -------------------------------------------------------------
    // A turn: the question as typed, the message that went to Grok (with the tweet's block), the tweet's card, the
    // answer. attached: the tweet that goes with the next question
    const newChat = () => ({ id: "", at: Date.now(), turns: [] });
    let chat = newChat();
    let attached = null;
    let running = null;
    let view = "chat";
    let panel = null;
    const ui = {};
    const drawn = new WeakMap(); // turn -> its answer's elements

    // the turns as X takes them (sender 1 the user, 2 Grok): a question without an answer doesn't go on
    const fromUser = message => ({ message, sender: 1, promptSource: "", fileAttachments: [] });
    const asX = turns => turns.filter(t => t.answer).flatMap(t => [fromUser(t.message), { message: t.answer, sender: 2, fileAttachments: [] }]);

    const iconButton = (className, icon, label) => {
        const button = el("button", "", className);
        button.type = "button";
        button.innerHTML = icon;
        button.title = label;
        button.setAttribute("aria-label", label);
        return button;
    };

    // The panel's width, dragged by its left edge and kept; 0 is the usual one. The CSS holds it to what the window has
    // room for, so a width set in a wide window doesn't cover a smaller one
    const NARROWEST = 320;
    function setWidth(width) {
        if(!width) {
            delete localStorage.OTDgrokWidth;
            document.documentElement.style.removeProperty("--otd-grok-width");
            return;
        }
        // as far as the CSS lets it go, or dragging back would start from a width that isn't there
        width = Math.round(Math.max(NARROWEST, Math.min(width, innerWidth, Math.max(420, innerWidth - 400))));
        localStorage.OTDgrokWidth = width;
        document.documentElement.style.setProperty("--otd-grok-width", `${width}px`);
    }

    function edge() {
        const handle = el("div", "", "otd-grok-edge");
        handle.tabIndex = 0;
        handle.title = LABEL.resize;
        handle.setAttribute("role", "separator");
        handle.setAttribute("aria-orientation", "vertical");
        handle.setAttribute("aria-label", LABEL.resize);
        handle.addEventListener("pointerdown", e => {
            if(e.button !== 0) return;
            e.preventDefault();
            handle.setPointerCapture(e.pointerId);
            document.documentElement.classList.add("otd-grok-resizing");
        });
        handle.addEventListener("pointermove", e => {
            if(handle.hasPointerCapture(e.pointerId)) setWidth(innerWidth - e.clientX);
        });
        handle.addEventListener("lostpointercapture", () => document.documentElement.classList.remove("otd-grok-resizing"));
        handle.addEventListener("dblclick", () => setWidth(0));
        handle.addEventListener("keydown", e => {
            if(e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            setWidth(panel.offsetWidth + (e.key === "ArrowLeft" ? 20 : -20));
        });
        return handle;
    }

    function build() {
        panel = el("div", "", "otd-grok-panel");
        panel.setAttribute("role", "complementary");
        panel.setAttribute("aria-label", "Grok");
        panel.hidden = true;

        const head = el("div", "", "otd-grok-head");
        const title = el("span", "", "otd-grok-title");
        title.innerHTML = `<span class="otd-grok-logo">${ICON}</span>`;
        title.append(LABEL.title);
        ui.fresh = iconButton("otd-grok-btn otd-grok-new", ICONS.fresh, LABEL.fresh);
        ui.past = iconButton("otd-grok-btn otd-grok-past", ICONS.past, LABEL.past);
        const site = link(SITE, "", "otd-grok-btn otd-grok-site");
        site.innerHTML = ICONS.site;
        site.title = LABEL.site;
        site.setAttribute("aria-label", LABEL.site);
        const close = iconButton("otd-grok-btn otd-grok-close", ICONS.close, LABEL.close);
        head.append(title, ui.fresh, ui.past, site, close);

        ui.messages = el("div", "", "otd-grok-messages");
        ui.messages.setAttribute("role", "log");
        ui.messages.setAttribute("aria-live", "polite");

        ui.history = el("div", "", "otd-grok-history");
        ui.search = el("input", "", "otd-grok-search");
        ui.search.type = "search";
        ui.search.placeholder = LABEL.search;
        ui.search.setAttribute("aria-label", LABEL.search);
        ui.list = el("div", "", "otd-grok-list");
        ui.listNote = el("div", "", "otd-grok-list-note");
        ui.history.append(ui.search, ui.list, ui.listNote);

        ui.foot = el("div", "", "otd-grok-foot");
        ui.chips = el("div", "", "otd-grok-chips");
        ui.form = el("form", "", "otd-grok-form");
        ui.attached = el("div", "", "otd-grok-attached");
        const row = el("div", "", "otd-grok-compose");
        ui.input = el("textarea", "", "otd-grok-input");
        ui.input.rows = 1;
        ui.model = el("select", "", "otd-grok-model");
        ui.model.title = LABEL.model;
        ui.model.setAttribute("aria-label", LABEL.model);
        for(const [id, name] of MODELS) ui.model.add(new Option(name, id));
        ui.model.value = picked();
        ui.model.addEventListener("change", () => {
            localStorage.OTDgrokModel = ui.model.value;
            ui.input.focus();
        });
        ui.send = el("button", "", "otd-grok-send");
        ui.send.type = "submit";
        row.append(ui.input, ui.model, ui.send);
        ui.form.append(ui.attached, row);
        ui.foot.append(ui.chips, ui.form);
        panel.append(edge(), head, ui.messages, ui.history, ui.foot);
        if(+localStorage.OTDgrokWidth) document.documentElement.style.setProperty("--otd-grok-width", `${+localStorage.OTDgrokWidth}px`);
        document.body.append(panel);

        ui.fresh.addEventListener("click", () => {
            attached = null;
            openChat(newChat());
            ui.input.focus();
        });
        ui.past.addEventListener("click", () => view === "history" ? showChat() : showHistory());
        close.addEventListener("click", hide);
        ui.search.addEventListener("input", drawList);
        ui.form.addEventListener("submit", e => {
            e.preventDefault();
            if(running) return running.abort();
            // what's typed stays while the chat can't take it
            if(chat.loading || chat.failed) return;
            // a tweet goes by itself when nothing is typed, for a chat that knows what to do with one
            const question = ui.input.value.trim();
            if(!question && !attached) return;
            ui.input.value = "";
            send(question);
        });
        ui.input.addEventListener("input", paintBox);
        ui.input.addEventListener("keydown", e => {
            if(e.key !== "Enter" || e.shiftKey || e.isComposing) return;
            e.preventDefault();
            if(!running) ui.form.requestSubmit();
        });
        // TweetDeck's keyboard shortcuts stay out of the panel
        for(const type of ["keydown", "keypress", "keyup"]) {
            panel.addEventListener(type, e => {
                if(type === "keydown" && e.key === "Escape") view === "history" ? showChat() : hide();
                e.stopPropagation();
            });
        }
        drawChat();
    }

    function show() {
        if(!panel) build();
        panel.hidden = false;
        document.documentElement.classList.add("otd-grok-open");
        ui.input.focus({ preventScroll: true });
        // the notifications' side panel closes where the two would overlap (side-notifications.js)
        document.dispatchEvent(new CustomEvent("otd-panel-shown", { detail: "grok" }));
    }
    document.addEventListener("otd-panel-shown", e => {
        const side = e.detail === "side" && panel && !panel.hidden && document.querySelector(".js-column.otd-docked");
        if(!side) return;
        const right = Math.max(...[...document.querySelectorAll(".js-column.otd-docked")].map(column => column.getBoundingClientRect().right));
        // 24px: the side panel slides in from that far left of where it ends up
        if(right + 24 > panel.getBoundingClientRect().left + 1) hide();
    });
    function hide() {
        if(!panel) return;
        panel.hidden = true;
        document.documentElement.classList.remove("otd-grok-open");
    }

    // another chat in the panel: a new one or one from the history
    function openChat(next) {
        running?.abort();
        running = null;
        chat = next;
        if(panel) showChat();
    }

    function showChat() {
        view = "chat";
        drawChat();
    }

    // the card of a tweet, in the box before it goes and over the question it went with
    function postCard(card) {
        const node = link(card.url, "", "otd-grok-card");
        const who = el("span", "", "otd-grok-card-who");
        if(card.avatar) {
            const avatar = el("img", "", "otd-grok-card-avatar");
            avatar.src = card.avatar;
            avatar.alt = "";
            who.append(avatar);
        }
        who.append(el("strong", card.name), el("span", `@${card.screenName}`, "otd-grok-card-handle"));
        const body = el("span", "", "otd-grok-card-body");
        body.append(who, el("span", card.text, "otd-grok-card-text"));
        node.append(body);
        if(card.image) {
            const image = el("img", "", "otd-grok-card-image");
            image.src = card.image;
            image.alt = "";
            node.append(image);
        }
        return node;
    }

    function emptyChat() {
        const node = el("div", "", "otd-grok-empty");
        const mark = el("span", "", "otd-grok-empty-mark");
        mark.innerHTML = ICON;
        node.append(mark, el("strong", LABEL.hello), el("span", LABEL.hint, "otd-grok-hint"));
        return node;
    }

    function drawTurn(turn) {
        const node = el("div", "", "otd-grok-turn");
        const mine = el("div", "", "otd-grok-mine");
        if(turn.post) mine.append(postCard(turn.post));
        // an answer from x.com's history may have no question of its own
        if(turn.question) mine.append(el("div", turn.question, "otd-grok-question"));
        const reply = el("div", "", "otd-grok-reply");
        const mark = el("span", "", "otd-grok-mark");
        mark.innerHTML = ICON;
        const answer = el("div", "", "otd-grok-answer");
        const words = el("div", "", "otd-grok-words"), note = el("div", "", "otd-grok-note"), tail = el("div", "", "otd-grok-tail");
        answer.append(words, note, tail);
        reply.append(mark, answer);
        node.append(mine, reply);
        drawn.set(turn, { words, note, tail });
        paintTurn(turn);
        return node;
    }

    // an answer as it is now: coming, come, or what stopped it
    function paintTurn(turn) {
        const at = drawn.get(turn);
        if(!at) return;
        markdown(at.words, turn.answer);
        at.note.textContent = "";
        at.note.classList.toggle("otd-grok-typing", !!turn.live && !turn.answer);
        if(turn.live) {
            if(!turn.answer) {
                const dots = el("span", "", "otd-grok-dots");
                dots.append(el("i"), el("i"), el("i"));
                at.note.append(dots, el("span", turn.doing || LABEL.thinking));
            }
        } else if(turn.stopped) at.note.textContent = LABEL.stopped;
        else if(turn.picture) at.note.textContent = LABEL.picture;
        at.tail.textContent = "";
        if(turn.live) return;
        if(turn.error) {
            const box = el("div", turn.error, "otd-grok-error");
            box.append(" · ", link(SITE, LABEL.site));
            at.tail.append(box);
        }
        const actions = el("div", "", "otd-grok-actions");
        if(turn.answer) {
            const copy = iconButton("otd-grok-action-btn otd-grok-copy", ICONS.copy, LABEL.copy);
            copy.addEventListener("click", async () => {
                try {
                    await navigator.clipboard.writeText(tidy(turn.answer).trim());
                } catch(e) {
                    return;
                }
                copy.title = LABEL.copied;
                copy.classList.add("otd-grok-done");
                setTimeout(() => {
                    copy.title = LABEL.copy;
                    copy.classList.remove("otd-grok-done");
                }, 1500);
            });
            actions.append(copy);
        }
        // the last question can be asked again when nothing came of it
        if(!turn.answer && turn.error && chat.turns.at(-1) === turn) {
            const again = iconButton("otd-grok-action-btn otd-grok-retry", ICONS.retry, LABEL.retry);
            again.append(el("span", LABEL.retry));
            again.addEventListener("click", () => {
                if(running) return;
                Object.assign(turn, { error: "", problem: "", stopped: false });
                run(chat, turn);
            });
            actions.append(again);
        }
        if(actions.childElementCount) at.tail.append(actions);
    }

    function drawChat() {
        ui.messages.textContent = "";
        if(chat.loading) ui.messages.append(el("div", LABEL.loading, "otd-grok-loading"));
        else if(chat.failed) {
            const box = el("div", LABEL.loadFailed, "otd-grok-error otd-grok-loading");
            box.append(" · ", link(`${SITE}?conversation=${encodeURIComponent(chat.id)}`, LABEL.site));
            ui.messages.append(box);
        } else if(!chat.turns.length) ui.messages.append(emptyChat());
        else for(const turn of chat.turns) ui.messages.append(drawTurn(turn));
        paint();
        toBottom();
    }

    // the button and the box's size, as what's typed and attached makes them
    function paintBox() {
        const busy = !!running;
        ui.send.innerHTML = busy ? ICONS.stop : ICONS.send;
        ui.send.append(el("span", busy ? LABEL.stop : LABEL.send, "otd-grok-vh"));
        ui.send.title = busy ? LABEL.stop : LABEL.send;
        ui.send.disabled = !busy && (!!chat.loading || !!chat.failed || (!attached && !ui.input.value.trim()));
        ui.input.placeholder = attached ? LABEL.withPost : LABEL.placeholder;
        ui.input.setAttribute("aria-label", ui.input.placeholder);
        ui.input.style.height = "";
        if(ui.input.scrollHeight > ui.input.clientHeight) ui.input.style.height = `${Math.min(ui.input.scrollHeight, 160)}px`;
    }
    // which view shows, the suggestions, the tweet in the box
    function paint() {
        const history = view === "history";
        ui.messages.hidden = history;
        ui.foot.hidden = history;
        ui.history.hidden = !history;
        ui.past.setAttribute("aria-pressed", String(history));
        ui.chips.textContent = "";
        const questions = running || chat.loading || chat.failed ? [] : attached ? [LABEL.explain, LABEL.check, LABEL.context, LABEL.reply]
            : chat.turns.length ? [] : [LABEL.trending, LABEL.write];
        for(const question of questions) {
            const chip = el("button", question, "otd-grok-chip");
            chip.type = "button";
            chip.addEventListener("click", () => send(question));
            ui.chips.append(chip);
        }
        ui.attached.textContent = "";
        ui.attached.hidden = !attached;
        if(attached) {
            const drop = iconButton("otd-grok-drop", ICONS.close, LABEL.drop);
            drop.addEventListener("click", () => {
                attached = null;
                paint();
                ui.input.focus();
            });
            ui.attached.append(postCard(attached.card), drop);
        }
        paintBox();
    }

    const toBottom = () => ui.messages.scrollTop = ui.messages.scrollHeight;
    // follows an answer as it comes until its start is at the top, then stays: it's read from the start
    function follow(turn) {
        const words = drawn.get(turn)?.words;
        const bottom = ui.messages.scrollHeight - ui.messages.clientHeight;
        if(!words?.isConnected) return toBottom();
        const start = words.getBoundingClientRect().top - ui.messages.getBoundingClientRect().top + ui.messages.scrollTop - 12;
        ui.messages.scrollTop = Math.max(ui.messages.scrollTop, Math.min(bottom, start));
    }
    const atBottom = () => ui.messages.scrollHeight - ui.messages.scrollTop - ui.messages.clientHeight < 40;

    // a new question, with the tweet in the box
    function send(question) {
        if(running || chat.loading || chat.failed) return;
        const turn = { question, message: attached ? [question, attached.block].filter(Boolean).join("\n\n") : question, post: attached?.card || null, answer: "" };
        attached = null;
        // a question nothing came of goes when the next is asked
        chat.turns = chat.turns.filter(t => t.answer);
        chat.turns.push(turn);
        showChat();
        run(chat, turn);
    }

    async function run(mine, turn) {
        const controller = running = new AbortController();
        const seen = { keys: new Set(), tags: new Set() };
        Object.assign(turn, { live: true, doing: "", picture: false });
        paintTurn(turn);
        paint();
        toBottom();

        let frame = 0;
        const draw = () => {
            frame = 0;
            const stick = atBottom();
            paintTurn(turn);
            if(stick) follow(turn);
        };
        let error = null;
        const chosen = picked();
        try {
            mine.id ||= await createConversation(controller.signal);
            const before = mine.turns.slice(0, mine.turns.indexOf(turn));
            const { res, host } = await addResponse(mine.id, [...asX(before), fromUser(turn.message)], chosen, controller.signal);
            const split = jsonObjects(object => {
                heard(object, turn, seen);
                frame ||= requestAnimationFrame(draw);
            });
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            for(;;) {
                const { done, value } = await reader.read();
                if(done) break;
                split(decoder.decode(value, { stream: true }));
            }
            split(decoder.decode());
            report(turn.answer
                ? `answered by ${host}${chosen ? ` with ${chosen}` : ""}, ${turn.answer.length} characters`
                : `no words from ${host}${chosen ? ` with ${chosen}` : ""}${turn.problem ? `: ${turn.problem.slice(0, 120)}` : `, the answer's fields: ${[...seen.keys].join(", ") || "none"}; tags: ${[...seen.tags].join(", ") || "none"}`}`);
        } catch(e) {
            if(controller.signal.aborted) turn.stopped = true;
            else {
                error = e;
                // X's refusals have their status and are in the report already, what broke without one isn't
                if(e?.status === undefined) report(`failed after ${turn.answer.length} characters: ${String(e?.message || e).slice(0, 120)}`);
            }
        }
        cancelAnimationFrame(frame);
        turn.live = false;
        if(error) {
            if(error.noChat) turn.error = LABEL.noChat(error.status);
            else if(error.status === 429) turn.error = error.reset ? LABEL.until(new Date(error.reset * 1000).toLocaleTimeString(OTD.LOCALE, { hour: "2-digit", minute: "2-digit" })) : LABEL.limit;
            else if(error.status === 401 || error.status === 403) turn.error = LABEL.refused(error.status);
            else if(error.status) turn.error = LABEL.failed(error.status);
            else turn.error = LABEL.offline;
        } else if(turn.problem) turn.error = turn.problem;
        else if(!turn.answer && !turn.stopped && !turn.picture) turn.error = chosen ? LABEL.emptyWith(MODELS.find(([id]) => id === chosen)[1]) : LABEL.empty;
        if(turn.answer) {
            mine.at = Date.now();
            OTD.grokHistory?.save(mine);
        }
        // another chat is in the panel by now
        if(running !== controller) return;
        running = null;
        const stick = atBottom();
        paintTurn(turn);
        paint();
        if(stick) follow(turn);
    }

    // --- the past chats -------------------------------------------------------
    let listed = [], listState = "";
    const dayOf = at => {
        const today = new Date().setHours(0, 0, 0, 0);
        return at >= today ? LABEL.today : at >= today - 864e5 ? LABEL.yesterday : LABEL.earlier;
    };
    const timeOf = at => new Date(at).toLocaleString(OTD.LOCALE, new Date(at).toDateString() === new Date().toDateString()
        ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });

    function drawList() {
        const query = ui.search.value.trim().toLowerCase();
        const found = listed.filter(entry => !query || entry.search.includes(query));
        ui.list.textContent = "";
        let day = "";
        for(const entry of found) {
            const group = dayOf(entry.at);
            if(group !== day) ui.list.append(el("div", day = group, "otd-grok-day"));
            const item = el("button", "", "otd-grok-item");
            item.type = "button";
            if(entry.id === chat.id) item.setAttribute("aria-current", "true");
            item.append(el("span", entry.title || LABEL.untitled, "otd-grok-item-title"), el("span", entry.at ? timeOf(entry.at) : "", "otd-grok-item-time"));
            item.addEventListener("click", () => openEntry(entry));
            ui.list.append(item);
        }
        ui.listNote.textContent = listState === "loading" ? LABEL.loading : listState === "failed" ? LABEL.remoteFailed
            : found.length ? "" : query ? LABEL.nothing : LABEL.noChats;
    }

    // what's kept here, then x.com's own list added to it
    async function showHistory() {
        const store = OTD.grokHistory;
        if(!store) return;
        view = "history";
        ui.search.value = "";
        listed = store.merge(store.saved(), []);
        listState = "loading";
        paint();
        drawList();
        ui.search.focus({ preventScroll: true });
        try {
            listed = store.merge(store.saved(), await store.remote());
            listState = "";
        } catch(e) {
            listState = "failed";
        }
        if(view === "history") drawList();
    }

    async function openEntry(entry) {
        if(entry.id === chat.id && !chat.failed) return showChat();
        // one started here, not gone on with anywhere else since
        if(entry.chat && !(entry.at > entry.chat.at + 60000)) return openChat(entry.chat);
        const next = { id: entry.id, at: entry.at, turns: [], loading: true };
        openChat(next);
        try {
            next.turns = await OTD.grokHistory.load(entry.id);
        } catch(e) {
            if(entry.chat) next.turns = entry.chat.turns;
            else next.failed = true;
        }
        next.loading = false;
        if(chat === next && view === "chat") drawChat();
    }

    // "Ask Grok" under a tweet, and G: with the panel closed, a chat about it that explains it at once, as x.com's
    // button does; with it open, the tweet goes into the box
    function askAbout(post) {
        const attachment = attachmentOf(post);
        if(panel && !panel.hidden) {
            attached = attachment;
            if(view !== "chat") showChat();
            else paint();
            ui.input.focus({ preventScroll: true });
            return;
        }
        show();
        // asked about it in this chat already: the chat as it was
        if(chat.turns.some(t => t.post?.id === post.id && (t.answer || t.live))) return showChat();
        openChat(newChat());
        attached = attachment;
        send(LABEL.explain);
    }

    // --- buttons --------------------------------------------------------------
    // Under each tweet, before "…"
    function addToTemplate(name, piece, html, after = false) {
        const template = TD.mustaches[name];
        if(typeof template !== "string" || !template.includes(piece)) return console.warn(`[otd-grok] ${name} has changed`);
        TD.mustaches[name] = template.replace(piece, after ? `${piece} ${html}` : `${html} ${piece}`);
    }
    const button = detail => `<li class="${detail ? "tweet-detail-action-item" : "tweet-action-item pull-left margin-r--10"} otd-grok-ask">` +
        `<a class="js-show-tip ${detail ? "tweet-detail-action" : "tweet-action"} position-rel" href="#" data-otd-ask-grok title="${LABEL.askKey}">` +
        `<i class="icon txt-center otd-grok-ask-icon">${ICON}</i><span class="is-vishidden">${LABEL.ask}</span></a></li>`;
    if(typeof window.TD?.mustaches?.["status/tweet_single_actions.mustache"] === "string") {
        addToTemplate("status/tweet_single_actions.mustache", '<li class="tweet-action-item position-rel pull-left margin-r--10"> <a class="tweet-action" href="#" rel="actionsMenu"', button(false));
        addToTemplate("status/tweet_detail_actions.mustache", '<li class="tweet-detail-action-item position-rel"> <a class="js-tweet-detail-action tweet-detail-action" href="#" rel="actionsMenu"', button(true));
        // the tweet view gives each button an equal share of the row, room is made for one more
        addToTemplate("status/tweet_detail_actions.mustache", '<ul class="tweet-detail-actions', "otd-grok-ask-row", true);
    }
    document.addEventListener("click", e => {
        const ask = e.target.closest?.("[data-otd-ask-grok]");
        if(!ask) return;
        e.preventDefault();
        e.stopPropagation();
        const post = postOf(OTD.actionsChirp(ask));
        if(post) askAbout(post);
    }, true);

    // G, TweetDeck having no use of it: the tweet under the pointer, or the one selected with the arrows. By the key's
    // place, so any keyboard layout has it
    document.addEventListener("keydown", e => {
        if(e.code !== "KeyG" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return;
        if(e.target.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
        const ask = document.querySelector("article:hover [data-otd-ask-grok]") || document.querySelector(".is-selected-tweet [data-otd-ask-grok]");
        const post = ask && postOf(OTD.actionsChirp(ask));
        if(!post) return;
        // else the letter goes into the box that gets the focus
        e.preventDefault();
        e.stopPropagation();
        askAbout(post);
    }, true);

    // In the left menu, over "Settings"
    OTD.watch(() => {
        const settings = document.querySelector(".app-header .app-navigator .js-app-settings");
        if(!settings || settings.parentElement.querySelector(".otd-grok-nav")) return;
        const nav = el("a", "", "link-clean cf app-nav-link padding-h--16 padding-v--2 otd-grok-nav");
        nav.href = "#";
        nav.title = "Grok";
        nav.setAttribute("data-title", "Grok");
        nav.innerHTML = `<div class="obj-left margin-l--2"><i class="icon icon-medium otd-grok-ask-icon">${ICON}</i></div>` +
            '<div class="nbfc padding-ts hide-condensed txt-size--14 txt-bold app-nav-link-text">Grok</div>';
        nav.addEventListener("click", e => {
            e.preventDefault();
            e.stopPropagation();
            panel && !panel.hidden ? hide() : show();
        });
        settings.before(nav);
    });

    OTD.addStyle(`
        /* sized as TweetDeck's icon box is, as the translation's one */
        .otd-grok-ask-icon svg { display: block; width: 100%; height: 100%; }
        /* a narrow column has no room for one more button: G asks about the tweet under the pointer there */
        body.is-narrow-columns ul.js-tweet-actions > li.tweet-action-item.otd-grok-ask { display: none !important; }
        .otd-grok-ask > a:hover .otd-grok-ask-icon { color: var(--otd-accent, #1da1f2); }
        .tweet-detail-actions.otd-grok-ask-row { display: flex !important; }
        .tweet-detail-actions.otd-grok-ask-row > .tweet-detail-action-item { flex: 1 1 0; width: auto !important; }

        :root { --otd-grok-size: min(var(--otd-grok-width, 420px), max(420px, 100vw - 400px), 100vw); }
        .otd-grok-panel { --g-bg: var(--otd-panel, #fff); --g-text: var(--otd-text, #14171a); --g-dim: var(--otd-text-3, #6c7a89); --g-line: var(--otd-line, rgba(136, 153, 166, .3));
            --g-soft: var(--otd-ghost, rgba(0, 0, 0, .05)); --g-softer: var(--otd-ghost-hover, rgba(0, 0, 0, .09)); --g-accent: var(--otd-accent, #1da1f2); --g-fill: var(--otd-accent-fill, #1da1f2); --g-tint: var(--otd-accent-tint, rgba(29, 161, 242, .12));
            position: fixed; top: 0; right: 0; bottom: 0; z-index: 250; display: flex; flex-direction: column; width: var(--otd-grok-size); box-sizing: border-box; border-left: 1px solid var(--g-line); background: var(--g-bg); color: var(--g-text); font-size: 14px; line-height: 1.55; animation: otd-grok-in .18s ease-out; }
        html.dark .otd-grok-panel { --g-bg: var(--otd-panel, #15202b); --g-text: var(--otd-text, #fff); --g-soft: var(--otd-ghost, rgba(255, 255, 255, .07)); --g-softer: var(--otd-ghost-hover, rgba(255, 255, 255, .12)); }
        @keyframes otd-grok-in { from { transform: translateX(24px); opacity: 0; } }
        .otd-grok-panel[hidden], .otd-grok-panel [hidden] { display: none !important; }
        /* the columns make room for it where the window is wide enough */
        @media (min-width: 1000px) { html.otd-grok-open .app-content { right: var(--otd-grok-size); } }
        /* over the panel's left border, lit while it's pointed at or dragged */
        .otd-grok-panel .otd-grok-edge { position: absolute; top: 0; bottom: 0; left: -1px; z-index: 2; width: 7px; cursor: ew-resize; touch-action: none; outline: 0; }
        .otd-grok-panel .otd-grok-edge:is(:hover, :focus-visible), html.otd-grok-resizing .otd-grok-panel .otd-grok-edge { background: linear-gradient(to right, var(--g-accent) 3px, transparent 3px); }
        html.otd-grok-resizing, html.otd-grok-resizing * { cursor: ew-resize !important; user-select: none !important; }
        .otd-grok-panel svg { display: block; width: 100%; height: 100%; }
        .otd-grok-panel .otd-grok-vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

        .otd-grok-panel .otd-grok-head { display: flex; flex: none; align-items: center; gap: 2px; height: 52px; padding: 0 10px 0 16px; border-bottom: 1px solid var(--g-line); }
        .otd-grok-panel .otd-grok-title { display: flex; flex: 1; align-items: center; gap: 8px; font-size: 16px; font-weight: 700; }
        .otd-grok-panel .otd-grok-logo { width: 20px; height: 20px; color: var(--g-accent); }
        :root .otd-grok-panel .otd-grok-btn { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; margin: 0; padding: 8px; box-sizing: border-box; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--g-dim); cursor: pointer; }
        :root .otd-grok-panel .otd-grok-btn:hover, :root .otd-grok-panel .otd-grok-btn[aria-pressed=true] { background: var(--g-soft); color: var(--g-text); }
        /* TweetDeck's dark theme left a clicked button white (html.dark button:focus) */
        :root .otd-grok-panel .otd-grok-btn:focus:not(:hover):not([aria-pressed=true]) { background: none; box-shadow: none; }
        :root .otd-grok-panel .otd-grok-btn:focus-visible { outline: 2px solid var(--otd-accent, #1d9bf0); }

        .otd-grok-panel .otd-grok-messages { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; overflow-wrap: anywhere; }
        .otd-grok-panel .otd-grok-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; height: 100%; text-align: center; }
        .otd-grok-panel .otd-grok-empty-mark { width: 30px; height: 30px; padding: 15px; border-radius: 50%; background: var(--g-tint); color: var(--g-accent); }
        .otd-grok-panel .otd-grok-empty strong { font-size: 20px; font-weight: 700; }
        .otd-grok-panel .otd-grok-hint { max-width: 260px; color: var(--g-dim); font-size: 13px; }
        .otd-grok-panel .otd-grok-turn { margin-bottom: 20px; }
        .otd-grok-panel .otd-grok-mine { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; margin-bottom: 14px; }
        .otd-grok-panel .otd-grok-mine .otd-grok-card { width: 85%; }
        .otd-grok-panel .otd-grok-question { max-width: 85%; padding: 8px 14px; border-radius: 18px 18px 4px 18px; background: var(--g-tint); white-space: pre-wrap; }
        .otd-grok-panel .otd-grok-reply { display: flex; gap: 10px; }
        .otd-grok-panel .otd-grok-mark { flex: none; width: 16px; height: 16px; margin-top: 3px; color: var(--g-accent); }
        .otd-grok-panel .otd-grok-answer { flex: 1; min-width: 0; user-select: text; }
        .otd-grok-panel .otd-grok-answer p, .otd-grok-panel .otd-grok-answer ul, .otd-grok-panel .otd-grok-answer ol, .otd-grok-panel .otd-grok-answer pre { margin: 0 0 10px; }
        .otd-grok-panel .otd-grok-answer ul { padding-left: 1.3em; list-style: disc; }
        .otd-grok-panel .otd-grok-answer ol { padding-left: 1.5em; list-style: decimal; }
        .otd-grok-panel .otd-grok-answer li { margin: 4px 0; }
        .otd-grok-panel .otd-grok-answer strong, .otd-grok-panel .otd-grok-answer .otd-grok-h { font-weight: 700; }
        .otd-grok-panel .otd-grok-answer a, .otd-grok-panel .otd-grok-error a { color: var(--g-accent); }
        .otd-grok-panel .otd-grok-answer code { padding: 1px 5px; border: 0; border-radius: 5px; background: var(--g-soft); color: inherit; font-size: 13px; }
        .otd-grok-panel .otd-grok-answer pre { padding: 10px 12px; border: 0; border-radius: 12px; background: var(--g-soft); color: inherit; white-space: pre-wrap; }
        .otd-grok-panel .otd-grok-answer pre code { padding: 0; background: none; }
        .otd-grok-panel .otd-grok-table { margin: 0 0 10px; overflow-x: auto; }
        .otd-grok-panel .otd-grok-table table { border-collapse: collapse; font-size: 13px; line-height: 1.4; }
        .otd-grok-panel .otd-grok-table :is(th, td) { padding: 4px 8px; border: 1px solid var(--g-line); text-align: left; vertical-align: top; }
        .otd-grok-panel .otd-grok-note { color: var(--g-dim); font-size: 13px; }
        .otd-grok-panel .otd-grok-note:empty { display: none; }
        .otd-grok-panel .otd-grok-typing { display: flex; align-items: center; gap: 8px; }
        .otd-grok-panel .otd-grok-dots { display: inline-flex; gap: 3px; }
        .otd-grok-panel .otd-grok-dots i { width: 5px; height: 5px; border-radius: 50%; background: var(--g-accent); animation: otd-grok-dot 1s infinite ease-in-out; }
        .otd-grok-panel .otd-grok-dots i:nth-child(2) { animation-delay: .15s; }
        .otd-grok-panel .otd-grok-dots i:nth-child(3) { animation-delay: .3s; }
        @keyframes otd-grok-dot { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .otd-grok-panel, .otd-grok-panel .otd-grok-dots i { animation: none; } }
        .otd-grok-panel .otd-grok-error { margin-bottom: 8px; padding: 8px 12px; border-radius: 12px; background: rgba(224, 36, 94, .1); color: #e0245e; font-size: 13px; }
        .otd-grok-panel .otd-grok-loading { color: var(--g-dim); text-align: center; }
        .otd-grok-panel .otd-grok-actions { display: flex; gap: 4px; margin-left: -6px; }
        :root .otd-grok-panel .otd-grok-action-btn { display: flex; align-items: center; gap: 6px; height: 28px; margin: 0; padding: 0 6px; border: 0; border-radius: 8px; background: none; box-shadow: none; color: var(--g-dim); font: inherit; font-size: 13px; cursor: pointer; }
        :root .otd-grok-panel .otd-grok-action-btn svg { width: 16px; height: 16px; }
        :root .otd-grok-panel .otd-grok-action-btn:hover { background: var(--g-soft); color: var(--g-text); }
        :root .otd-grok-panel .otd-grok-action-btn.otd-grok-done { color: var(--g-accent); }

        .otd-grok-panel .otd-grok-card { display: flex; gap: 10px; box-sizing: border-box; min-width: 0; padding: 10px 12px; border: 1px solid var(--g-line); border-radius: 14px; color: var(--g-text); font-size: 13px; line-height: 1.4; text-align: left; text-decoration: none; }
        .otd-grok-panel .otd-grok-card:hover { border-color: var(--g-accent); color: var(--g-text); text-decoration: none; }
        .otd-grok-panel .otd-grok-card-body { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; }
        .otd-grok-panel .otd-grok-card-who { display: flex; align-items: center; gap: 6px; min-width: 0; white-space: nowrap; }
        .otd-grok-panel .otd-grok-card-who strong { overflow: hidden; font-weight: 700; text-overflow: ellipsis; }
        .otd-grok-panel .otd-grok-card-avatar { width: 18px; height: 18px; border-radius: 50%; }
        .otd-grok-panel .otd-grok-card-handle { overflow: hidden; color: var(--g-dim); text-overflow: ellipsis; }
        .otd-grok-panel .otd-grok-card-text { display: -webkit-box; overflow: hidden; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
        .otd-grok-panel .otd-grok-card-image { flex: none; width: 52px; height: 52px; border-radius: 10px; object-fit: cover; }

        .otd-grok-panel .otd-grok-foot { flex: none; padding: 0 12px 12px; }
        .otd-grok-panel .otd-grok-chips { display: flex; flex-wrap: wrap; gap: 6px; padding-bottom: 10px; }
        .otd-grok-panel .otd-grok-chips:empty { display: none; }
        :root .otd-grok-panel .otd-grok-chip { margin: 0; padding: 6px 12px; border: 1px solid var(--g-line); border-radius: 999px; background: none; box-shadow: none; color: var(--g-text); font: inherit; font-size: 13px; line-height: 1.3; cursor: pointer; }
        :root .otd-grok-panel .otd-grok-chip:hover { border-color: var(--g-accent); background: var(--g-tint); }
        .otd-grok-panel .otd-grok-form { margin: 0; border: 1px solid var(--g-line); border-radius: 22px; background: var(--g-soft); transition: border-color .15s; }
        .otd-grok-panel .otd-grok-form:focus-within { border-color: var(--g-accent); }
        .otd-grok-panel .otd-grok-attached { display: flex; align-items: flex-start; gap: 4px; padding: 8px 8px 0; }
        .otd-grok-panel .otd-grok-attached .otd-grok-card { flex: 1; background: var(--g-bg); }
        :root .otd-grok-panel .otd-grok-drop { flex: none; width: 24px; height: 24px; margin: 0; padding: 5px; box-sizing: border-box; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--g-dim); cursor: pointer; }
        :root .otd-grok-panel .otd-grok-drop:hover { background: var(--g-softer); color: var(--g-text); }
        .otd-grok-panel .otd-grok-compose { display: flex; align-items: flex-end; gap: 8px; padding: 6px 6px 6px 14px; }
        .otd-grok-panel .otd-grok-form .otd-grok-input { flex: 1; box-sizing: border-box; height: 32px; min-height: 32px; max-height: 160px; margin: 0; padding: 5px 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; color: inherit; font: inherit; line-height: 22px; outline: none; resize: none; }
        .otd-grok-panel .otd-grok-model { flex: none; width: auto; height: 32px; margin: 0; padding: 0 18px 0 6px; border: 0; border-radius: 8px; appearance: none; background: transparent url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6" width="10" height="6" fill="none" stroke="#8899a6" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1 1l4 4 4-4"/></svg>')}") right 4px center no-repeat; box-shadow: none; color: var(--g-dim); font: inherit; font-size: 13px; line-height: 32px; cursor: pointer; }
        .otd-grok-panel .otd-grok-model:hover, .otd-grok-panel .otd-grok-model:focus-visible { color: var(--g-text); }
        .otd-grok-panel .otd-grok-model option { background: var(--g-bg); color: var(--g-text); }
        :root .otd-grok-panel .otd-grok-send { position: relative; display: flex; flex: none; align-items: center; justify-content: center; width: 32px; height: 32px; margin: 0; padding: 7px; box-sizing: border-box; border: 0; border-radius: 50%; background: var(--g-fill); box-shadow: none; color: #fff; cursor: pointer; }
        :root .otd-grok-panel .otd-grok-send:not(:disabled):hover { filter: brightness(1.1); }
        :root .otd-grok-panel .otd-grok-send:disabled { background: var(--g-softer); color: var(--g-dim); cursor: default; }

        .otd-grok-panel .otd-grok-history { display: flex; flex: 1; flex-direction: column; min-height: 0; padding: 12px 12px 0; }
        .otd-grok-panel .otd-grok-history .otd-grok-search { flex: none; box-sizing: border-box; width: 100%; height: 36px; margin: 0 0 8px; padding: 0 14px; border: 1px solid var(--g-line); border-radius: 999px; background: var(--g-soft); box-shadow: none; color: inherit; font: inherit; outline: none; }
        .otd-grok-panel .otd-grok-history .otd-grok-search:focus { border-color: var(--g-accent); }
        .otd-grok-panel .otd-grok-list { min-height: 0; overflow-y: auto; }
        .otd-grok-panel .otd-grok-day { padding: 10px 10px 4px; color: var(--g-dim); font-size: 12px; font-weight: 700; }
        :root .otd-grok-panel .otd-grok-item { display: flex; align-items: baseline; gap: 10px; width: 100%; margin: 0; padding: 9px 10px; border: 0; border-radius: 10px; background: none; box-shadow: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        :root .otd-grok-panel .otd-grok-item:hover { background: var(--g-soft); }
        :root .otd-grok-panel .otd-grok-item[aria-current=true] { background: var(--g-tint); }
        .otd-grok-panel .otd-grok-item-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .otd-grok-panel .otd-grok-item-time { flex: none; color: var(--g-dim); font-size: 12px; }
        .otd-grok-panel .otd-grok-list-note { padding: 14px 10px; color: var(--g-dim); font-size: 13px; text-align: center; }
        .otd-grok-panel .otd-grok-list-note:empty { display: none; }
    `);
})();
