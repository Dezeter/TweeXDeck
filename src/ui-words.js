// TweetDeck's English words that stand beside this extension's Russian: the left panel's buttons and the notices
// "liked", "Retweeted" and "followed you" over tweets, naming nobody's gender; the rest of TweetDeck stays English.
// And the tweet box says what it's for: a reply or a direct message, not "What's happening?" in all three.
// Loaded by injection.js after otd-common.js.
(() => {
    const russian = OTD.UI_LANG === "ru";

    const PLACEHOLDER = OTD.label({
        ru: { post: "Что происходит?", reply: "Ваш ответ", message: "Новое сообщение" },
        en: { post: "What's happening?", reply: "Post your reply", message: "Start a new message" },
    });
    // TweetDeck's and modern-composer.js's placeholders, and ours
    const OURS = new Set(["What's happening?", "Tweet your reply", "Post your reply", "Start a new message", "Что происходит?", "Ваш ответ", "Новое сообщение"]);

    const PANEL = {
        "Tweet": "Новый пост", "Post": "Новый пост", "New Tweet": "Новый пост", "New post": "Новый пост", "Add column": "Добавить колонку",
        "Expand": "Развернуть", "Collapse": "Свернуть", "Accounts": "Аккаунты", "Settings": "Настройки", "Search": "Поиск",
    };
    const NOTICES = {
        "liked": "— лайк", "Retweeted": "— репост", "followed you": "— подписка на вас", "followed": "— новая подписка",
        "mentioned you": "— упоминание о вас", "liked your Retweet": "— лайк вашего репоста",
        "liked a Tweet you were tagged in": "— лайк поста, где вы отмечены", "liked a Tweet you were mentioned in": "— лайк поста с вашим упоминанием",
        "Retweeted your Retweet": "— репост вашего репоста", "Retweeted a Tweet you were tagged in": "— репост поста, где вы отмечены",
        "Retweeted a Tweet you were mentioned in": "— репост поста с вашим упоминанием",
    };

    // a text node's words, the spaces around them as they were
    const translate = (node, words) => {
        const text = node.data.trim();
        if(Object.hasOwn(words, text)) node.data = node.data.replace(text, words[text]);
    };

    function panel() {
        for(const node of document.querySelectorAll(".app-header :is(.tweet-button .label, .app-nav-link-text, .app-nav-tab-text)")) {
            const name = PANEL[node.textContent.trim()];
            if(name) node.textContent = name;
        }
        // the collapsed panel's tooltips; data-title is TweetDeck's name of the button too, so left as it is
        for(const node of document.querySelectorAll(".app-header [data-original-title]")) {
            const name = PANEL[node.getAttribute("data-original-title")];
            if(name) node.setAttribute("data-original-title", name);
        }
    }

    function notices() {
        for(const box of document.querySelectorAll(":is(.activity-header, .tweet-context) .nbfc")) {
            for(const node of box.childNodes) if(node.nodeType === Node.TEXT_NODE) translate(node, NOTICES);
        }
    }

    function placeholders() {
        for(const box of document.querySelectorAll("textarea.js-compose-text")) {
            if(!OURS.has(box.placeholder)) continue;
            const composer = box.closest(".js-docked-compose, .js-inline-reply");
            if(!composer) continue;
            const kind = composer.querySelector(".js-compose-message-recipient-container:not(.is-hidden)") ? "message"
                : composer.matches(".js-inline-reply") || composer.querySelector(".js-in-reply-to:not(.is-hidden)") ? "reply" : "post";
            if(box.placeholder !== PLACEHOLDER[kind]) box.placeholder = PLACEHOLDER[kind];
        }
    }

    OTD.watch(() => {
        placeholders();
        if(!russian) return;
        panel();
        notices();
    });
})();
