// TweetDeck's picture window puts the tweet under the picture, and a long one grows up over it. A tweet that would
// cover the picture goes to a column of its own beside it; in a window too narrow for that it scrolls under the
// picture, which gets the room above. One that fits under the picture stays there. TweetDeck fits the picture to its
// box by itself (every 300 ms), so only the boxes are moved. Loaded by injection.js after otd-common.js.
(() => {
    const BAND = 140; // TweetDeck leaves this under the picture's box: a tweet no taller never covers it
    const BESIDE_FROM = 1000; // the window's width with room for a column beside the picture
    const BESIDE = "otd-med-beside";
    const SCROLL = "otd-med-scroll";
    const seen = new WeakSet();

    function arrange() {
        for(const panel of document.querySelectorAll(".js-mediatable .med-fullpanel")) {
            const tweet = panel.querySelector(":scope > .med-tweet");
            const picture = panel.querySelector(":scope > .med-embeditem");
            const content = tweet?.firstElementChild;
            const tray = picture?.querySelector(".med-tray");
            if(!content || !tray) continue;
            // the picture loads and is fitted, a translation comes: no nodes added for OTD.watch to see
            for(const element of [content, tray]) {
                if(!seen.has(element)) {
                    seen.add(element);
                    sizes.observe(element);
                }
            }
            // moved for good while the window keeps its size: beside, the tweet covers nothing and would go back
            const size = `${window.innerWidth}x${window.innerHeight}`;
            if(panel.otdWindow !== size) {
                panel.otdWindow = size;
                panel.classList.remove(BESIDE, SCROLL);
                picture.style.removeProperty("bottom");
            }
            const moved = panel.classList.contains(BESIDE) || panel.classList.contains(SCROLL);
            // the picture itself: the links under it are at its sides, past a tweet in the middle
            const media = tray.querySelector("img.media-img, video, iframe") || tray;
            if(!moved && content.offsetHeight > BAND && tweet.getBoundingClientRect().top < media.getBoundingClientRect().bottom) {
                panel.classList.add(window.innerWidth >= BESIDE_FROM ? BESIDE : SCROLL);
            }
            // a scrolling box cuts off the tweet's "…" menu, so only a tweet longer than its box scrolls
            tweet.classList.toggle("otd-med-over", content.offsetHeight > tweet.clientHeight);
            const bottom = panel.classList.contains(SCROLL) ? `${tweet.offsetHeight + 20}px` : "";
            if(picture.style.bottom !== bottom) picture.style.bottom = bottom;
        }
    }

    // heavier than TweetDeck's dark copies of its rules, "html.dark .mdl.s-full"
    const OVER = "html:root:root";
    OTD.addStyle(`
        ${OVER} .med-fullpanel.${BESIDE} { max-width: 1480px; --otd-med-column: clamp(320px, 30vw, 420px); }
        ${OVER} .${BESIDE} > .med-embeditem { left: 0; right: var(--otd-med-column); bottom: 10px; width: auto; }
        ${OVER} .${BESIDE} > .med-tweet { left: auto; right: 0; top: 50px; bottom: 10px; width: var(--otd-med-column);
            box-sizing: border-box; padding: 0 14px; }
        ${OVER} .${BESIDE} .med-tray video { max-width: 100%; max-height: calc(100vh - 140px); height: auto; }
        ${OVER} .${BESIDE} .med-tray iframe { max-width: 100%; }
        ${OVER} .${SCROLL} > .med-tweet { max-height: 40%; }
        ${OVER} :is(.${BESIDE}, .${SCROLL}) > .med-tweet.otd-med-over { overflow-y: auto; }
        /* a long tweet as on x.com: the author over it, the name over the @name, the text at the column's whole width,
           not under the room TweetDeck keeps for the picture of the author */
        ${OVER} :is(.${BESIDE}, .${SCROLL}) > .med-tweet .js-tweet { padding-left: 0; }
        ${OVER} :is(.${BESIDE}, .${SCROLL}) > .med-tweet .tweet-header { min-height: 36px; margin-bottom: 10px; align-items: flex-start; }
        ${OVER} :is(.${BESIDE}, .${SCROLL}) > .med-tweet .tweet-header .tweet-timestamp { margin-top: 2px; }
        ${OVER} :is(.${BESIDE}, .${SCROLL}) > .med-tweet .tweet-header .tweet-img { height: 36px; margin: 0 10px 0 0; }
        ${OVER} :is(.${BESIDE}, .${SCROLL}) > .med-tweet .tweet-header .username { display: block; overflow: hidden; text-overflow: ellipsis; }
    `);

    const again = OTD.watch(arrange);
    const sizes = new ResizeObserver(again);
    window.addEventListener("resize", again);
})();
