// grok.com for grok-chat.js, reached as x.com's app reaches it: with a key for the X account, which X gives by
// grokAccountJwtQuery. The key opens the chat's connection and goes with what's asked about the past chats; it stays
// in this file, and neither it nor the account's Grok number is reported. The past chats: the ones started here, kept
// in localStorage with the tweets asked about, and grok.com's list with their messages. Switch "grokChat". Loaded by
// injection.js after otd-common.js.
(() => {
    if(!OTD.isOn("grokChat")) return;

    const report = (kind, text) => document.dispatchEvent(new CustomEvent("otd-diagnostic", { detail: JSON.stringify({ kind, text }) }));
    // `reported`: the report has it already
    const failure = (status, message, extra) => Object.assign(new Error(message || `HTTP ${status}`), { status, reported: true, ...extra });

    // --- the key --------------------------------------------------------------
    // the id x.com's web app had in January 2027
    const ACCOUNT_QUERY = "DIW0leeI6-dvMzdOMJki4w";
    const signedIn = () => document.cookie.match(/(?:^|; )twid="?u(?:=|%3D)(\d+)/)?.[1] || "";
    // when the key says it ends, as a JWT does
    function ends(token) {
        try {
            return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000 || Infinity;
        } catch(e) {
            return Infinity;
        }
    }
    async function askAccount(user) {
        const path = `/graphql/${ACCOUNT_QUERY}/grokAccountJwtQuery`;
        let res, data = null;
        try {
            res = await fetch(`https://api.${location.hostname}${path}?variables=%7B%7D`, {
                credentials: "include", headers: await OTD.xHeaders(path, "GET", { "content-type": "application/json" }),
            });
        } catch(e) {
            report("grok", `no key: ${String(e?.message || e).slice(0, 120)}`);
            throw failure(0, "offline");
        }
        try {
            data = await res.json();
        } catch(e) {}
        const got = data?.data?.grok_account_jwt;
        // an account Grok wasn't opened with yet
        if(got?.status && got.status !== "OK") {
            report("grok", `no key: ${String(got.status).slice(0, 40)}`);
            throw failure(0, "not linked", { notLinked: true });
        }
        if(!res.ok || !got?.token) {
            const said = String(data?.errors?.[0]?.message || "").slice(0, 120);
            report("grok", `no key: HTTP ${res.status}${said ? `, ${said}` : ""}`);
            throw failure(res.status, said, { noKey: true });
        }
        return { user, token: got.token, uid: String(got.grok_user_id), until: Math.min(Date.now() + 30 * 60 * 1000, ends(got.token) - 60 * 1000) };
    }
    // kept for half an hour at most, as x.com keeps it, and asked for once by all who want it
    let kept = null, asking = null;
    function account() {
        const user = signedIn();
        if(kept?.user === user && Date.now() < kept.until) return Promise.resolve(kept);
        if(asking?.user !== user) {
            const mine = asking = { user };
            mine.answer = askAccount(user).then(got => kept = got).finally(() => {
                if(asking === mine) asking = null;
            });
        }
        return asking.answer;
    }

    // --- grok.com -------------------------------------------------------------
    // a random number for a request or a message, as their own are written
    const uuid = () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
    // the chat's connection, the key being its protocol's name
    async function socket() {
        const { token, uid } = await account();
        try {
            return new WebSocket(`wss://grok.com/ws/mgw/?uid=${encodeURIComponent(uid)}`, [`xai-x-user.${token}`]);
        } catch(e) {
            // the browser's words for it have the protocol, so the key, in them
            report("grok", "the connection couldn't be opened");
            throw failure(0, "no connection");
        }
    }
    async function rest(path, { body, signal, method = body ? "POST" : "GET" } = {}) {
        for(let again = false; ; again = true) {
            const { token } = await account();
            const res = await fetch(`https://grok.com${path}`, {
                method, credentials: "omit", signal, body: body && JSON.stringify(body),
                headers: { authorization: `Bearer ${token}`, "x-xai-token-auth": "x-user", "x-xai-request-id": uuid(), ...(body && { "content-type": "application/json" }) },
            });
            let data = null;
            try {
                data = await res.json();
            } catch(e) {}
            // a deletion has nothing to say
            if(res.ok && (data || method === "DELETE")) return data;
            // a key ended early: a new one, once
            if(!again && (res.status === 401 || res.status === 403)) {
                kept = null;
                continue;
            }
            const said = String(data?.message || data?.error?.message || "").slice(0, 120);
            report("grok-history", `HTTP ${res.status} from ${path.split("?")[0].replace(/[0-9a-f-]{16,}/gi, "{id}")}${said ? `: ${said}` : ""}`);
            throw failure(res.status, said);
        }
    }
    OTD.grok = { socket, rest, uuid, forget: () => { kept = null; } };

    // --- the pictures ---------------------------------------------------------
    const ASSETS = "https://assets.grok.com/";
    const PICTURE = /^(?:https:\/\/assets\.grok\.com\/)?(users\/[\w-]+\/(?:[\w-]+\/)+[\w.-]+\.(?:jpe?g|png|webp))$/i;
    // the pictures of an answer, wherever grok.com puts them: the image_chunk of a card (in a saved answer, a piece
    // of JSON as text), by its uuid, written again as it's drawn, so the last one stays
    function scan(value, found, depth = 0) {
        if(depth > 8 || !value) return found;
        if(typeof value === "string") {
            if(value[0] === "{" && /imageUrl|image_url/.test(value)) {
                try {
                    scan(JSON.parse(value), found, depth + 1);
                } catch(e) {}
            }
            return found;
        }
        if(typeof value !== "object") return found;
        const path = String(value.imageUrl || value.image_url || "").match(PICTURE)?.[1];
        if(path) found.set(value.imageUuid || value.image_uuid || path, { path, hidden: !!value.moderated, title: String(value.imageTitle || "") });
        for(const child of Object.values(value)) scan(child, found, depth + 1);
        return found;
    }
    // those to show: not the ones Grok hid
    const visible = found => [...found.values()].filter(p => !p.hidden).map(({ path, title }) => ({ path, title }));
    function picturesOf(response) {
        const found = scan(response.cardAttachmentsJson, new Map());
        for(const url of response.generatedImageUrls || []) {
            const path = String(url).match(PICTURE)?.[1];
            if(path && ![...found.values()].some(p => p.path === path)) found.set(path, { path, title: "" });
        }
        return visible(found);
    }
    // a picture as an address the page can show: assets.grok.com gives it with the key, which an <img> doesn't send.
    // Each is fetched once
    const fetched = new Map();
    async function fetchPicture(path) {
        if(!PICTURE.test(path)) throw new Error("not a picture of grok.com's");
        for(let again = false; ; again = true) {
            const { token } = await account();
            const res = await fetch(ASSETS + path, { credentials: "omit", headers: { authorization: `Bearer ${token}`, "x-xai-token-auth": "x-user" } });
            if(res.ok) return URL.createObjectURL(await res.blob());
            if(!again && (res.status === 401 || res.status === 403)) {
                kept = null;
                continue;
            }
            report("grok", `picture: HTTP ${res.status}`);
            throw failure(res.status);
        }
    }
    function picture(path) {
        if(!fetched.has(path)) fetched.set(path, fetchPicture(path).catch(e => {
            fetched.delete(path);
            throw e;
        }));
        return fetched.get(path);
    }

    // --- the ones started here ------------------------------------------------
    // a list for each account x.com is logged into, as its chats are that account's
    function storageKey() {
        const user = document.cookie.match(/(?:^|; )twid="?u(?:=|%3D)(\d+)/)?.[1];
        return user ? `OTDgrokChats:${user}` : "OTDgrokChats";
    }
    function saved() {
        try {
            return JSON.parse(localStorage[storageKey()] || "[]").filter(chat => chat?.id && Array.isArray(chat.turns));
        } catch(e) {
            return [];
        }
    }
    // the latest 30, the oldest going first when the storage is full. was: the id it had before, no longer kept
    function save(chat, was) {
        const turns = chat.turns.filter(t => t.answer || t.pictures?.length)
            .map(({ question, message, post, answer, pictures = [] }) => ({ question, message, post, answer, pictures }));
        const list = [{ id: chat.id, at: chat.at, turns }, ...saved().filter(c => c.id !== chat.id && c.id !== was)].slice(0, 30);
        while(list.length) {
            try {
                localStorage[storageKey()] = JSON.stringify(list);
                return;
            } catch(e) {
                list.pop();
            }
        }
    }

    // gone from what's kept here, and no longer the one pinned
    function drop(id) {
        localStorage[storageKey()] = JSON.stringify(saved().filter(chat => chat.id !== id));
        if(pinned()?.id === id) pin(null);
    }

    // the chat G sends tweets to, when one is pinned for it: this account's, {id, title}
    const pinKey = () => storageKey().replace("OTDgrokChats", "OTDgrokPin");
    function pinned() {
        try {
            const chat = JSON.parse(localStorage[pinKey()] || "null");
            return chat?.id ? chat : null;
        } catch(e) {
            return null;
        }
    }
    function pin(chat) {
        if(chat) localStorage[pinKey()] = JSON.stringify({ id: chat.id, title: chat.title });
        else delete localStorage[pinKey()];
    }

    // --- grok.com's -----------------------------------------------------------
    const unknown = (what, data) => {
        report("grok-history", `${what}: the answer's fields: ${Object.keys(data || {}).join(", ") || "none"}`);
        return new Error("unknown answer");
    };

    // grok.com's list, up to three pages of it
    async function remote(signal) {
        const chats = new Map();
        let page = "";
        for(let n = 0; n < 3; n++) {
            const data = await rest(`/rest/app-chat/conversations?pageSize=60${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, { signal });
            const list = data.conversations || (Object.keys(data).length ? null : []);
            if(!Array.isArray(list)) throw unknown("no list of chats", data);
            const before = chats.size;
            for(const item of list) {
                const id = item?.conversationId;
                if(id && !item.temporary) chats.set(id, { id, title: String(item.title || ""), at: Date.parse(item.modifyTime || item.createTime) || 0 });
            }
            page = data.nextPageToken;
            if(!page || chats.size === before) break;
        }
        report("grok-history", `${chats.size} chats from grok.com`);
        return [...chats.values()];
    }

    // deleted as grok.com's own page deletes a chat (its soft delete: restorable there for a while)
    async function trash(id) {
        try {
            await rest(`/rest/app-chat/conversations/soft/${encodeURIComponent(id)}`, { method: "DELETE" });
        } catch(e) {
            if(!e.status && !e.reported) report("grok-history", `couldn't delete a chat: ${String(e?.message || e).slice(0, 120)}`);
            throw e;
        }
    }

    // what was said before, sent along with a question to a chat grok.com hasn't: how it began (that's where a
    // chat is told how to go about things) and the latest of the rest
    function continued(before, message) {
        const [first, ...said] = before.filter(turn => turn.answer)
            .map((turn, i) => `Me: ${turn.message.slice(0, i ? 1200 : 12000)}\nGrok: ${turn.answer.slice(0, 1200)}`);
        while(said.length > 1 && said.join("\n").length > 6000) said.shift();
        if(first) said.unshift(first);
        return said.length ? `Earlier in this chat:\n${said.join("\n")}\n\nNow: ${message}` : message;
    }

    // what grok-chat.js sent about a tweet, back into the question and the tweet's card
    const POSTED = /^(?:([\s\S]*?)\n\n)?A post on X by @(\w+) \((.*)\)(?:, [\d: -]+ UTC)?: (https?:\/\/\S+)\n"""\n([\s\S]*?)\n?"""/;
    function asked(sent) {
        const message = sent.replace(/^Earlier in this chat:\n[\s\S]*\n\nNow: /, "");
        const [, question = "", screenName, name, url, text] = message.match(POSTED) || [];
        return screenName
            ? { question, message, post: { screenName, name, url, text, avatar: "", image: "" }, answer: "" }
            : { question: message, message, post: null, answer: "" };
    }

    // a chat's messages as grok.com has them
    async function responses(id, signal) {
        const at = `/rest/app-chat/conversations/${encodeURIComponent(id)}`;
        const tree = await rest(`${at}/response-node?includeThreads=true`, { signal });
        if(!Array.isArray(tree.responseNodes)) throw unknown("no messages of a chat", tree);
        const ids = tree.responseNodes.map(node => node.responseId).filter(Boolean);
        if(!ids.length) return [];
        const data = await rest(`${at}/load-responses`, { body: { responseIds: ids }, signal });
        if(!data.responses?.length) throw unknown("no messages of a chat", data);
        return data.responses;
    }

    // the pictures of the answer to a message just sent
    async function answered(id, sent, signal) {
        const all = await responses(id, signal);
        const question = all.filter(r => /^(human|user)$/i.test(r.sender) && String(r.message || "").trim() === sent.trim()).at(-1);
        return question ? all.filter(r => r.parentResponseId === question.responseId).flatMap(picturesOf) : [];
    }

    // one chat's turns, the oldest first: of a chat with its questions asked again, the branch of its latest message
    async function load(id, signal) {
        const all = await responses(id, signal);
        if(!all.length) return [];
        const byId = new Map(all.map(response => [response.responseId, response]));
        let last = all.reduce((a, b) => Date.parse(b.createTime) >= Date.parse(a.createTime) ? b : a);
        const thread = [];
        for(; last && !thread.includes(last); last = byId.get(last.parentResponseId)) thread.unshift(last);
        const turns = [];
        for(const response of thread) {
            const message = String(response.message || "");
            if(/^(human|user)$/i.test(response.sender)) turns.push(asked(message));
            else {
                const pictures = picturesOf(response);
                // one Grok hid, or in a shape not known: said to be on x.com
                const picture = !!(pictures.length || response.generatedImageUrls?.length || String(response.cardAttachmentsJson || "").includes("image_chunk"));
                if(!message && !picture) continue;
                if(!turns.length || turns.at(-1).answer || turns.at(-1).picture) turns.push({ question: "", message: "", post: null, answer: "" });
                Object.assign(turns.at(-1), { answer: message, picture, pictures });
            }
        }
        return turns;
    }

    // both lists as one, the newest first; `chat`: what's kept here of it
    function merge(local, theirs) {
        const entries = new Map(local.map(chat => {
            const first = chat.turns[0] || {};
            const title = first.post ? `@${first.post.screenName}: ${first.post.text || first.question}` : first.question || "";
            const said = chat.turns.map(t => `${t.question} ${t.post?.text || ""} ${t.answer}`).join(" ");
            return [chat.id, { id: chat.id, title, at: chat.at || 0, chat, search: `${title} ${said}`.toLowerCase() }];
        }));
        for(const { id, title, at } of theirs) {
            const entry = entries.get(id);
            if(!entry) entries.set(id, { id, title, at, search: title.toLowerCase() });
            else {
                entry.title = title || entry.title;
                entry.search += ` ${title.toLowerCase()}`;
                entry.at = Math.max(entry.at, at);
            }
        }
        return [...entries.values()].sort((a, b) => b.at - a.at);
    }

    OTD.grokHistory = { saved, save, drop, trash, remote, load, merge, continued, pinned, pin, scan, visible, answered, picture };
})();
