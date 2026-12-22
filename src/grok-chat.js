// Grok in TweeXDeck: "Ask Grok" under a tweet and "Grok" in the left menu open a panel on the right with a chat, as
// x.com's own Grok: a tweet asked about goes with the first question (its text, author, date, link, pictures'
// descriptions and the tweet it quotes), the answer comes as it's written, and further questions go on in the same
// chat. It's X's Grok with the user's X session, so it's limited as Grok on x.com is. X's web app asks it: a chat made
// by CreateGrokConversation, its answers from 2/grok/add_response.json, one JSON object after another.
// Switch "grokChat". Loaded by injection.js after otd-common.js.
(() => {
    if(!OTD.isOn("grokChat")) return;

    const LABEL = OTD.label({
        ru: {
            ask: "Спросить Grok", title: "Grok", fresh: "Новый чат", site: "Открыть на x.com", close: "Закрыть", send: "Отправить",
            stop: "Остановить", placeholder: "Спросите Grok…", thinking: "Grok думает…", about: "Пост", drop: "Убрать пост",
            explain: "Объясни этот пост", check: "Проверь, правда ли это", context: "Какой тут контекст?",
            trending: "Что сейчас обсуждают в X?", write: "Помоги написать пост", stopped: "Остановлено",
            limit: "Лимит Grok на этом аккаунте исчерпан, попробуйте позже", until: time => `Лимит Grok на этом аккаунте исчерпан до ${time}`,
            refused: status => `X не пускает к Grok (HTTP ${status})`, failed: status => `Grok не ответил (HTTP ${status})`,
            noChat: status => `X не начал чат с Grok (${status ? `HTTP ${status}` : "нет номера чата"})`, offline: "Нет связи с Grok",
            empty: "Grok ничего не ответил", picture: "Grok сделал картинку, она в этом чате на x.com",
        },
        en: {
            ask: "Ask Grok", title: "Grok", fresh: "New chat", site: "Open on x.com", close: "Close", send: "Send",
            stop: "Stop", placeholder: "Ask Grok…", thinking: "Grok is thinking…", about: "Post", drop: "Remove the post",
            explain: "Explain this post", check: "Is this true?", context: "What's the context here?",
            trending: "What's being talked about on X?", write: "Help me write a post", stopped: "Stopped",
            limit: "This account's Grok limit is used up, try again later", until: time => `This account's Grok limit is used up till ${time}`,
            refused: status => `X doesn't let you to Grok (HTTP ${status})`, failed: status => `Grok didn't answer (HTTP ${status})`,
            noChat: status => `X didn't start a Grok chat (${status ? `HTTP ${status}` : "no chat number"})`, offline: "Couldn't reach Grok",
            empty: "Grok answered nothing", picture: "Grok made a picture, it's in this chat on x.com",
        },
    });

    // a sparkle, this extension's own
    const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7zm7 11c.3 2.1 1.1 2.9 3 3.2-1.9.3-2.7 1.1-3 3.3-.3-2.2-1.1-3-3-3.3 1.9-.3 2.7-1.1 3-3.2z"/></svg>';
    const SITE = "https://x.com/i/grok";

    const report = text => document.dispatchEvent(new CustomEvent("otd-diagnostic", { detail: JSON.stringify({ kind: "grok", text }) }));
    const failure = (status, message, extra) => Object.assign(new Error(message || `HTTP ${status}`), { status, ...extra });

    // --- X --------------------------------------------------------------------
    // The id of CreateGrokConversation from x.com's main.js (interception.js finds it and keeps it a day), then the one
    // x.com had (twikit_grok); main.js not having it is asked again an hour later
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
    // own, and one is named only if X says the request is wrong without it
    const ENDPOINTS = [
        { host: `grok.${location.hostname}`, path: "/2/grok/add_response.json" },
        { host: `api.${location.hostname}`, path: "/2/grok/add_response.json" },
        { host: location.hostname, path: "/i/api/2/grok/add_response.json" },
    ];
    const MODEL = "grok-3";
    let endpoint = 0, model = "";

    async function addResponse(conversationId, responses, signal) {
        let last = failure(0, "no answer");
        for(let tries = 0; tries < ENDPOINTS.length + 1; tries++) {
            const at = ENDPOINTS[endpoint];
            const body = {
                responses, systemPromptName: "", conversationId,
                ...(model ? { grokModelOptionId: model } : {}),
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
            report(`HTTP ${res.status} from ${at.host}${model ? ` with ${model}` : ""}${said ? `: ${said}` : ""}`);
            last = failure(res.status, said, { reset: Number(res.headers.get("x-rate-limit-reset")) || 0 });
            // gone, or turned away before X's own code could say why
            if(res.status === 404 || res.status === 410 || (res.status === 403 && !said)) endpoint = (endpoint + 1) % ENDPOINTS.length;
            else if(res.status === 400 && !model) model = MODEL;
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
    function heard(object, turn) {
        const error = object.errors?.[0] || object.error;
        if(error) turn.problem = String(error.message || error).slice(0, 300);
        const result = object.result;
        if(!result) return;
        for(const key of Object.keys(result)) turn.keys.add(key);
        if(result.imageAttachment) turn.picture = true;
        if(typeof result.message !== "string") return;
        if(result.responseType === "limiter") turn.problem = result.message;
        else if(result.isThinking || result.messageTag === "header") {
            if(result.messageTag === "header") turn.doing = result.message.trim();
        } else if(!result.messageTag || result.messageTag === "final") turn.text += result.message;
        else turn.tags.add(result.messageTag);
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
    function postBlock(tweet, lead) {
        const user = tweet.user || {};
        const when = tweet.created instanceof Date && !isNaN(tweet.created) ? `, ${tweet.created.toISOString().slice(0, 16).replace("T", " ")} UTC` : "";
        const url = tweet.getChirpURL?.() || `https://x.com/${user.screenName}/status/${tweet.id}`;
        return `${lead} @${user.screenName} (${user.name})${when}: ${url}\n"""\n${postText(tweet)}\n"""${postPictures(tweet)}`;
    }
    function describe(post) {
        const quoted = post.quoted ? `\n\nThe post quotes:\n${postBlock(post.quoted, "A post on X by")}` : "";
        return `${postBlock(post.tweet, "A post on X by")}${quoted}`;
    }
    function postOf(chirp) {
        const tweet = chirp?.getMainTweet?.() || chirp;
        if(!tweet?.user?.screenName) return null;
        return { id: String(tweet.id), tweet, quoted: tweet.quotedTweet && !tweet.quotedTweetMissing ? tweet.quotedTweet : null };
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
    const link = (href, text) => {
        const a = el("a", text);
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
    // paragraphs, lists, headings, code; everything Grok writes goes in as text
    function markdown(box, text) {
        box.textContent = "";
        let list = null, paragraph = null, code = null;
        for(const line of tidy(text).split("\n")) {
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
    // history: the turns as X takes them (sender 1 the user, 2 Grok); post: the tweet asked about, sent with the first
    // question
    const newChat = (post = null) => ({ id: "", history: [], post, turns: 0 });
    let chat = newChat();
    let running = null;
    let panel = null, ui = {};

    function build() {
        panel = el("div", "", "otd-grok-panel");
        panel.setAttribute("role", "complementary");
        panel.setAttribute("aria-label", "Grok");
        panel.hidden = true;

        const head = el("div", "", "otd-grok-head");
        const title = el("span", "", "otd-grok-title");
        title.innerHTML = `<i class="otd-grok-ask-icon">${ICON}</i>`;
        title.append(LABEL.title);
        ui.fresh = el("button", LABEL.fresh, "otd-grok-btn otd-grok-new");
        ui.fresh.type = "button";
        const site = link(SITE, LABEL.site);
        site.className = "otd-grok-site";
        const close = el("button", "×", "otd-grok-btn otd-grok-close");
        close.type = "button";
        close.setAttribute("aria-label", LABEL.close);
        close.title = LABEL.close;
        head.append(title, ui.fresh, site, close);

        ui.messages = el("div", "", "otd-grok-messages");
        ui.messages.setAttribute("role", "log");
        ui.messages.setAttribute("aria-live", "polite");
        ui.chips = el("div", "", "otd-grok-chips");
        ui.post = el("div", "", "otd-grok-post");

        ui.form = el("form", "", "otd-grok-form");
        ui.input = el("textarea", "", "otd-grok-input");
        ui.input.rows = 2;
        ui.input.placeholder = LABEL.placeholder;
        ui.input.setAttribute("aria-label", LABEL.placeholder);
        ui.send = el("button", LABEL.send, "otd-grok-send");
        ui.send.type = "submit";
        ui.form.append(ui.input, ui.send);
        panel.append(head, ui.messages, ui.chips, ui.post, ui.form);
        document.body.append(panel);

        ui.fresh.addEventListener("click", () => {
            reset();
            ui.input.focus();
        });
        close.addEventListener("click", hide);
        ui.form.addEventListener("submit", e => {
            e.preventDefault();
            if(running) return running.abort();
            const question = ui.input.value.trim();
            if(!question) return;
            ui.input.value = "";
            send(question);
        });
        ui.input.addEventListener("keydown", e => {
            if(e.key !== "Enter" || e.shiftKey || e.isComposing) return;
            e.preventDefault();
            if(!running) ui.form.requestSubmit();
        });
        // TweetDeck's keyboard shortcuts stay out of the panel
        for(const type of ["keydown", "keypress", "keyup"]) {
            panel.addEventListener(type, e => {
                if(type === "keydown" && e.key === "Escape") hide();
                e.stopPropagation();
            });
        }
        paint();
    }

    function show() {
        if(!panel) build();
        panel.hidden = false;
        document.documentElement.classList.add("otd-grok-open");
        ui.input.focus({ preventScroll: true });
    }
    function hide() {
        if(!panel) return;
        panel.hidden = true;
        document.documentElement.classList.remove("otd-grok-open");
    }

    function reset(post = null) {
        running?.abort();
        running = null;
        chat = newChat(post);
        if(panel) paint();
    }

    // the empty chat's suggestions, the post asked about, the button
    function paint() {
        if(!chat.turns) ui.messages.textContent = "";
        ui.chips.textContent = "";
        const questions = chat.turns ? [] : chat.post ? [LABEL.explain, LABEL.check, LABEL.context] : [LABEL.trending, LABEL.write];
        for(const question of questions) {
            const chip = el("button", question, "otd-grok-chip");
            chip.type = "button";
            chip.addEventListener("click", () => send(question));
            ui.chips.append(chip);
        }
        ui.post.textContent = "";
        ui.post.hidden = !chat.post;
        if(chat.post) {
            const text = postText(chat.post.tweet).replace(/\s+/g, " ");
            ui.post.append(el("span", `${LABEL.about} @${chat.post.tweet.user.screenName}: ${text.length > 90 ? `${text.slice(0, 90)}…` : text}`));
            if(!chat.turns) {
                const drop = el("button", "×", "otd-grok-btn");
                drop.type = "button";
                drop.setAttribute("aria-label", LABEL.drop);
                drop.addEventListener("click", () => {
                    chat.post = null;
                    paint();
                });
                ui.post.append(drop);
            }
        }
        ui.send.textContent = running ? LABEL.stop : LABEL.send;
    }

    const toBottom = () => ui.messages.scrollTop = ui.messages.scrollHeight;
    const atBottom = () => ui.messages.scrollHeight - ui.messages.scrollTop - ui.messages.clientHeight < 40;

    async function send(question) {
        if(running) return;
        const mine = chat;
        const message = !mine.history.length && mine.post ? `${question}\n\n${describe(mine.post)}` : question;
        const ours = { message, sender: 1, promptSource: "", fileAttachments: [] };
        const turn = { text: "", doing: "", problem: "", picture: false, keys: new Set(), tags: new Set() };

        const asked = el("div", question, "otd-grok-question");
        const answer = el("div", "", "otd-grok-answer");
        const words = el("div");
        const note = el("div", LABEL.thinking, "otd-grok-note");
        answer.append(words, note);
        ui.messages.append(asked, answer);
        mine.turns++;
        const controller = running = new AbortController();
        paint();
        toBottom();

        let frame = 0;
        const draw = () => {
            frame = 0;
            const stick = atBottom();
            markdown(words, turn.text);
            note.textContent = turn.text ? "" : turn.doing || LABEL.thinking;
            if(stick) toBottom();
        };
        const error = text => {
            const box = el("div", text, "otd-grok-error");
            box.append(" · ", link(SITE, LABEL.site));
            answer.append(box);
        };
        try {
            mine.id ||= await createConversation(controller.signal);
            const { res, host } = await addResponse(mine.id, [...mine.history, ours], controller.signal);
            const split = jsonObjects(object => {
                heard(object, turn);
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
            report(turn.text
                ? `answered by ${host}, ${turn.text.length} characters`
                : `no words from ${host}${turn.problem ? `: ${turn.problem.slice(0, 120)}` : `, the answer's fields: ${[...turn.keys].join(", ") || "none"}; tags: ${[...turn.tags].join(", ") || "none"}`}`);
        } catch(e) {
            if(controller.signal.aborted) turn.stopped = true;
            else {
                turn.error = e;
                // X's refusals have their status and are in the report already, what broke without one isn't
                if(e?.status === undefined) report(`failed after ${turn.text.length} characters: ${String(e?.message || e).slice(0, 120)}`);
            }
        }
        cancelAnimationFrame(frame);
        if(mine !== chat) return;
        running = null;
        draw();
        note.textContent = "";
        if(turn.picture) note.textContent = LABEL.picture;
        if(turn.stopped) note.textContent = LABEL.stopped;
        const e = turn.error;
        if(e) {
            if(e.noChat) error(LABEL.noChat(e.status));
            else if(e.status === 429) error(e.reset ? LABEL.until(new Date(e.reset * 1000).toLocaleTimeString(OTD.LOCALE, { hour: "2-digit", minute: "2-digit" })) : LABEL.limit);
            else if(e.status === 401 || e.status === 403) error(LABEL.refused(e.status));
            else if(e.status) error(LABEL.failed(e.status));
            else error(LABEL.offline);
        } else if(turn.problem) error(turn.problem);
        else if(!turn.text && !turn.stopped && !turn.picture) error(LABEL.empty);
        // what was answered goes on with the next question, a question without an answer doesn't
        if(turn.text) mine.history.push(ours, { message: turn.text, sender: 2, fileAttachments: [] });
        paint();
    }

    // "Ask Grok" under a tweet: the panel with a chat about it, explaining it at once as x.com's button does
    function askAbout(post) {
        show();
        // asked about it already: the chat as it was, unless nothing came of it, then asked again
        if(chat.post?.id === post.id && (running || chat.history.length)) return;
        reset(post);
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
        `<a class="js-show-tip ${detail ? "tweet-detail-action" : "tweet-action"} position-rel" href="#" data-otd-grok title="${LABEL.ask}">` +
        `<i class="icon txt-center otd-grok-ask-icon">${ICON}</i><span class="is-vishidden">${LABEL.ask}</span></a></li>`;
    if(typeof window.TD?.mustaches?.["status/tweet_single_actions.mustache"] === "string") {
        addToTemplate("status/tweet_single_actions.mustache", '<li class="tweet-action-item position-rel pull-left margin-r--10"> <a class="tweet-action" href="#" rel="actionsMenu"', button(false));
        addToTemplate("status/tweet_detail_actions.mustache", '<li class="tweet-detail-action-item position-rel"> <a class="js-tweet-detail-action tweet-detail-action" href="#" rel="actionsMenu"', button(true));
        // the tweet view gives each button an equal share of the row, room is made for one more
        addToTemplate("status/tweet_detail_actions.mustache", '<ul class="tweet-detail-actions', "otd-grok-ask-row", true);
    }
    document.addEventListener("click", e => {
        const ask = e.target.closest?.("[data-otd-grok]");
        if(!ask) return;
        e.preventDefault();
        e.stopPropagation();
        const post = postOf(OTD.actionsChirp(ask));
        if(post) askAbout(post);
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
        .otd-grok-ask > a:hover .otd-grok-ask-icon { color: var(--otd-accent, #1da1f2); }
        .tweet-detail-actions.otd-grok-ask-row { display: flex !important; }
        .tweet-detail-actions.otd-grok-ask-row > .tweet-detail-action-item { flex: 1 1 0; width: auto !important; }

        .otd-grok-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 250; display: flex; flex-direction: column; width: min(400px, 100vw); box-sizing: border-box; border-left: 1px solid rgba(136, 153, 166, .35); background: #fff; color: #14171a; font-size: 14px; line-height: 1.45; }
        html.dark .otd-grok-panel { background: var(--otd-panel, #15202b); color: var(--otd-text, #fff); }
        .otd-grok-panel[hidden] { display: none; }
        /* the columns make room for it where the window is wide enough */
        @media (min-width: 1000px) { html.otd-grok-open .app-content { right: 400px; } }
        .otd-grok-panel .otd-grok-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 1px solid rgba(136, 153, 166, .35); }
        .otd-grok-panel .otd-grok-title { display: flex; flex: 1; align-items: center; gap: 6px; font-size: 16px; font-weight: bold; }
        .otd-grok-panel .otd-grok-btn { padding: 2px 4px; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
        .otd-grok-panel .otd-grok-close { font-size: 22px; line-height: 20px; }
        .otd-grok-panel .otd-grok-new:hover, .otd-grok-panel .otd-grok-close:hover { color: var(--otd-accent, #1da1f2); }
        .otd-grok-panel .otd-grok-head .otd-grok-site, .otd-grok-panel .otd-grok-answer a { color: var(--otd-accent, #1da1f2); }
        .otd-grok-panel .otd-grok-messages { flex: 1; min-height: 0; overflow-y: auto; padding: 12px; overflow-wrap: anywhere; }
        .otd-grok-panel .otd-grok-question { width: fit-content; max-width: 85%; margin: 0 0 12px auto; padding: 8px 12px; border-radius: 14px 14px 4px 14px; background: rgba(29, 161, 242, .15); white-space: pre-wrap; }
        .otd-grok-panel .otd-grok-answer { margin-bottom: 16px; user-select: text; }
        .otd-grok-panel .otd-grok-answer p, .otd-grok-panel .otd-grok-answer ul, .otd-grok-panel .otd-grok-answer ol, .otd-grok-panel .otd-grok-answer pre { margin: 0 0 8px; }
        .otd-grok-panel .otd-grok-answer ul { padding-left: 1.4em; list-style: disc; }
        .otd-grok-panel .otd-grok-answer ol { padding-left: 1.6em; list-style: decimal; }
        .otd-grok-panel .otd-grok-answer li { margin: 2px 0; }
        .otd-grok-panel .otd-grok-answer strong, .otd-grok-panel .otd-grok-answer .otd-grok-h { font-weight: bold; }
        .otd-grok-panel .otd-grok-answer code { padding: 0 3px; border-radius: 4px; background: rgba(136, 153, 166, .2); color: inherit; font-size: 13px; }
        .otd-grok-panel .otd-grok-answer pre { padding: 8px 10px; border-radius: 8px; background: rgba(136, 153, 166, .15); white-space: pre-wrap; }
        .otd-grok-panel .otd-grok-answer pre code { padding: 0; background: none; }
        .otd-grok-panel .otd-grok-note { color: #8899a6; font-size: 13px; }
        .otd-grok-panel .otd-grok-error { color: #e0245e; }
        .otd-grok-panel .otd-grok-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 12px 8px; }
        .otd-grok-panel .otd-grok-chips:empty { display: none; }
        .otd-grok-panel .otd-grok-chip { padding: 6px 12px; border: 1px solid rgba(136, 153, 166, .5); border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
        .otd-grok-panel .otd-grok-chip:hover { border-color: var(--otd-accent, #1da1f2); }
        .otd-grok-panel .otd-grok-post { display: flex; align-items: center; gap: 8px; margin: 0 12px 8px; padding: 6px 10px; border-left: 3px solid var(--otd-accent, #1da1f2); background: rgba(136, 153, 166, .12); font-size: 12px; }
        .otd-grok-panel .otd-grok-post[hidden] { display: none; }
        .otd-grok-panel .otd-grok-post span { flex: 1; min-width: 0; }
        .otd-grok-panel .otd-grok-form { display: flex; align-items: flex-end; gap: 8px; margin: 0; padding: 10px 12px; border-top: 1px solid rgba(136, 153, 166, .35); }
        .otd-grok-panel .otd-grok-form .otd-grok-input { flex: 1; box-sizing: border-box; min-height: 40px; max-height: 160px; margin: 0; padding: 8px 10px; border: 1px solid rgba(136, 153, 166, .5); border-radius: 10px; background: transparent; box-shadow: none; color: inherit; font: inherit; resize: vertical; }
        .otd-grok-panel .otd-grok-form .otd-grok-input:focus { border-color: var(--otd-accent, #1da1f2); outline: none; }
        .otd-grok-panel .otd-grok-send { padding: 8px 14px; border: 0; border-radius: 999px; background: var(--otd-accent-fill, #1da1f2); color: #fff; font: inherit; font-weight: bold; cursor: pointer; }
    `);
})();
