// The past chats with Grok, for grok-chat.js: the ones started here, kept in localStorage with the tweets asked about,
// and x.com's own list (GrokHistory) with their messages (GrokConversationItemsByRestId), as x.com's web app asks them.
// Switch "grokChat". Loaded by injection.js after otd-common.js.
(() => {
    if(!OTD.isOn("grokChat")) return;

    const report = text => document.dispatchEvent(new CustomEvent("otd-diagnostic", { detail: JSON.stringify({ kind: "grok-history", text }) }));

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
    // the latest 30, the oldest going first when the storage is full
    function save(chat) {
        const turns = chat.turns.filter(t => t.answer).map(({ question, message, post, answer }) => ({ question, message, post, answer }));
        const list = [{ id: chat.id, at: chat.at, turns }, ...saved().filter(c => c.id !== chat.id)].slice(0, 30);
        while(list.length) {
            try {
                localStorage[storageKey()] = JSON.stringify(list);
                return;
            } catch(e) {
                list.pop();
            }
        }
    }

    // --- x.com's --------------------------------------------------------------
    // the ids x.com's web app had in December 2026, when its main.js doesn't have them
    const QUERIES = {
        GrokHistory: { id: "9Hyh5D4-WXLnExZkONSkZg", features: {} },
        GrokConversationItemsByRestId: { id: "LXb-pfaedDsQKHE_rCJhcQ", features: Object.fromEntries([
            "creator_subscriptions_tweet_preview_api_enabled", "communities_web_enable_tweet_community_results_fetch", "c9s_tweet_anatomy_moderator_badge_enabled",
            "rweb_cashtags_composer_attachment_enabled", "responsive_web_jetfuel_frame", "rweb_sports_post_context_enabled", "x_elections_post_context_enabled",
            "responsive_web_grok_share_attachment_enabled", "responsive_web_grok_annotations_enabled", "articles_preview_enabled", "responsive_web_edit_tweet_api_enabled",
            "graphql_is_translatable_rweb_tweet_is_translatable_enabled", "view_counts_everywhere_api_enabled", "longform_notetweets_consumption_enabled",
            "responsive_web_twitter_article_tweet_consumption_enabled", "content_disclosure_indicator_enabled", "content_disclosure_ai_generated_indicator_enabled",
            "responsive_web_grok_show_grok_translated_post", "responsive_web_grok_analysis_button_from_backend", "post_ctas_fetch_enabled", "rweb_cashtags_enabled",
            "freedom_of_speech_not_reach_fetch_enabled", "standardized_nudges_misinfo", "tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled",
            "longform_notetweets_rich_text_read_enabled", "profile_label_improvements_pcf_label_in_post_enabled", "responsive_web_profile_redirect_enabled",
            "responsive_web_nested_quote_preview_enabled", "responsive_web_grok_image_annotation_enabled", "responsive_web_grok_imagine_annotation_enabled",
            "responsive_web_grok_community_note_auto_translation_is_enabled", "responsive_web_graphql_timeline_navigation_enabled",
        ].map(name => [name, true])) },
    };
    async function get(name, variables, signal) {
        const query = QUERIES[name];
        const path = `/i/api/graphql/${query.id}/${name}`;
        const params = new URLSearchParams({ variables: JSON.stringify(variables) });
        if(Object.keys(query.features).length) params.set("features", JSON.stringify(query.features));
        const res = await fetch(`https://${location.hostname}${path}?${params}`, {
            credentials: "include", signal,
            headers: await OTD.xHeaders(path, "GET", { "content-type": "application/json" }),
        });
        let data = null;
        try {
            data = await res.json();
        } catch(e) {}
        if(!res.ok || !data?.data) {
            const said = String(data?.errors?.[0]?.message || "").slice(0, 120);
            report(`${name}: HTTP ${res.status}${said ? `, ${said}` : ""}`);
            throw new Error(said || `HTTP ${res.status}`);
        }
        return data.data;
    }
    // the field that should be there, else what's there instead goes to the report
    function field(data, name, operation) {
        if(Array.isArray(data?.[name]?.items)) return data[name];
        report(`${operation}: no ${name}.items, the answer's fields: ${Object.keys(data || {}).join(", ") || "none"}`);
        throw new Error("unknown answer");
    }

    // x.com's list, up to three pages of it
    async function remote(signal) {
        const chats = [];
        let cursor;
        for(let page = 0; page < 3; page++) {
            const history = field(await get("GrokHistory", cursor ? { cursor } : {}, signal), "grok_conversation_history", "GrokHistory");
            for(const item of history.items) {
                const id = item?.grokConversation?.rest_id;
                if(id) chats.push({ id: String(id), title: String(item.title || ""), at: Number(item.created_at_ms) || 0 });
            }
            cursor = history.cursor;
            if(!cursor || !history.items.length) break;
        }
        report(`${chats.length} chats from x.com`);
        return chats;
    }

    // what grok-chat.js sent about a tweet, back into the question and the tweet's card
    const POSTED = /^(?:([\s\S]*?)\n\n)?A post on X by @(\w+) \((.*)\)(?:, [\d: -]+ UTC)?: (https?:\/\/\S+)\n"""\n([\s\S]*?)\n?"""/;
    function asked(message) {
        const [, question = "", screenName, name, url, text] = message.match(POSTED) || [];
        return screenName
            ? { question, message, post: { screenName, name, url, text, avatar: "", image: "" }, answer: "" }
            : { question: message, message, post: null, answer: "" };
    }

    // one chat's turns, the oldest first; X gives its messages the newest first
    async function load(id, signal) {
        const items = field(await get("GrokConversationItemsByRestId", { restId: id }, signal), "grok_conversation_items_by_rest_id", "GrokConversationItemsByRestId").items;
        const turns = [];
        for(const item of [...items].reverse()) {
            const message = String(item?.message || "");
            if(item?.sender_type === "User") turns.push(asked(message));
            else if(item?.sender_type === "Agent" && message) {
                if(!turns.length || turns.at(-1).answer) turns.push({ question: "", message: "", post: null, answer: "" });
                turns.at(-1).answer = message;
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

    OTD.grokHistory = { saved, save, remote, load, merge };
})();
