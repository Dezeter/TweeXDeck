// Posts with more than four photos and videos (X takes up to 20). TweetDeck has a grid for two, three and four only:
// from five up its grid has no rules, the pictures no size, and the post showed as an empty strip. Here they're a row
// to scroll through, as X has them, with arrows over it on hover; a click on one opens TweetDeck's media window on it,
// as before. The small square of media-layout.js keeps the first with "+N". Also a post of photos and videos together,
// of which TweetDeck kept the one kind and dropped the other: all of them here. Loaded by injection.js after
// media-layout.js. No switch: without it the pictures aren't seen at all.
(() => {
    // TweetDeck's grid of five or more, unless it's the square
    const GRID = "[class^='media-grid-']:has(> .media-image-container:nth-child(5))";
    const MANY = `${GRID}:not(:is(.otd-has-thumb, .otd-quote-thumb) > .js-media > *)`;
    const LABEL = OTD.label({
        ru: { prev: "Предыдущее", next: "Следующее" },
        en: { prev: "Previous", next: "Next" },
    });

    // TweetDeck's media of a tweet: of several of X's own it kept the photos where there's more than one, the videos or
    // GIFs otherwise, and the rest of the post wasn't there
    const TwitterMedia = window.TD?.services?.TwitterMedia;
    if(TwitterMedia?.getMediaFromEntities) {
        const fromEntities = TwitterMedia.getMediaFromEntities;
        TwitterMedia.getMediaFromEntities = function(entities, extra) {
            const kept = fromEntities.apply(this, arguments);
            const all = entities?.media || [];
            if(all.length < 2 || kept.length >= all.length) return kept;
            return all.map(entity => Object.assign(new TwitterMedia().fromMediaEntity(entity), extra));
        };
    }

    // an arrow only where there's something that way
    function ends(grid) {
        const [prev, next] = [".is-prev", ".is-next"].map(at => grid.parentElement?.querySelector(`:scope > .otd-carousel-arrow${at}`));
        if(prev) prev.hidden = grid.scrollLeft < 2;
        if(next) next.hidden = grid.scrollLeft + grid.clientWidth > grid.scrollWidth - 2;
        // how many are past the right edge, said over the corner: six looked like two
        const edge = grid.getBoundingClientRect().right;
        const past = [...grid.children].filter(item => (({ left, width }) => width && left + width / 2 > edge)(item.getBoundingClientRect())).length;
        if(!past) delete grid.parentElement.dataset.otdPast;
        else if(grid.parentElement.dataset.otdPast !== `+${past}`) grid.parentElement.dataset.otdPast = `+${past}`;
    }

    function arrow(grid, way) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `otd-carousel-arrow ${way < 0 ? "is-prev" : "is-next"}`;
        button.title = way < 0 ? LABEL.prev : LABEL.next;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", e => {
            // a click on a tweet opens it
            e.preventDefault();
            e.stopPropagation();
            grid.scrollBy({ left: way * grid.clientWidth * .8, behavior: "smooth" });
        });
        return button;
    }

    // scroll doesn't bubble
    document.addEventListener("scroll", e => {
        if(e.target.matches?.(MANY)) ends(e.target);
    }, true);

    OTD.watch(() => {
        for(const grid of document.querySelectorAll(MANY)) {
            if(!grid.parentElement.querySelector(":scope > .otd-carousel-arrow")) grid.parentElement.append(arrow(grid, -1), arrow(grid, 1));
            // again each time: the column's width changes what's past the edge
            ends(grid);
        }
    });

    OTD.addStyle(`
        /* the square's first photo too: without a height its grid is nothing */
        ${GRID} { height: 100%; }
        ${MANY} { display: flex; gap: 4px; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; scroll-snap-type: x mandatory; scrollbar-width: none; }
        ${MANY} > .media-image-container { flex: none; float: none; width: auto; height: 100%; aspect-ratio: 1; max-width: 85%; scroll-snap-align: start; }
        ${MANY} > .media-image-container > .media-image { top: 0; right: 0; bottom: 0; left: 0; }
        /* a video or a GIF among them: the picture's address says so */
        ${MANY} > .media-image-container > .media-image:is([style*="video_thumb"])::after {
            content: "▶"; position: absolute; left: 50%; top: 50%; width: 36px; height: 36px; margin: -18px 0 0 -18px; border-radius: 50%;
            background: rgba(15, 20, 25, .75); color: #fff; font-size: 14px; line-height: 36px; text-align: center; text-indent: 2px;
        }

        .js-media:has(> [class^='media-grid-'] > .media-image-container:nth-child(5)) { position: relative; }
        /* the class with its box's: TweetDeck's dark theme styles every button (html.dark button), which took the
           arrow's place and look */
        .js-media > .otd-carousel-arrow, .js-media > .otd-carousel-arrow:is(:hover, :focus, :active) { position: absolute; top: 50%; z-index: 2; width: 32px; height: 32px; margin-top: -16px; padding: 0; border: 0; border-radius: 50%; background: rgba(15, 20, 25, .75); box-shadow: none; color: #fff; font-size: 20px; line-height: 30px; text-align: center; cursor: pointer; }
        .js-media > .otd-carousel-arrow { opacity: 0; transition: opacity .12s; }
        .js-media > .otd-carousel-arrow:is(:hover, :focus-visible) { background: rgba(15, 20, 25, .92); }
        .js-media > .otd-carousel-arrow:focus-visible { outline: 2px solid var(--otd-accent, #1d9bf0); outline-offset: 2px; }
        .otd-carousel-arrow.is-prev { left: 8px; }
        .otd-carousel-arrow.is-next { right: 8px; }
        .otd-carousel-arrow.is-prev::before { content: "‹"; }
        .otd-carousel-arrow.is-next::before { content: "›"; }
        .js-media:hover > .otd-carousel-arrow, .js-media > .otd-carousel-arrow:focus-visible { opacity: 1; }
        .js-media[data-otd-past]:not(:is(.otd-has-thumb, .otd-quote-thumb) > .js-media)::after { content: attr(data-otd-past); position: absolute; right: 8px; bottom: 8px; z-index: 2; padding: 1px 8px; border-radius: 999px; background: rgba(15, 20, 25, .75); color: #fff; font-size: 12px; font-weight: 700; line-height: 18px; pointer-events: none; }
        .js-media > .otd-carousel-arrow[hidden], :is(.otd-has-thumb, .otd-quote-thumb) > .js-media > .otd-carousel-arrow { display: none; }
    `);
})();
