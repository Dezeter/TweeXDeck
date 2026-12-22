// A click on a name opens TweetDeck's window for it, which asks users/show: where X refuses it, interception.js asks
// as x.com does, with UserByScreenName. And names' links lead to x.com (clean-links.js)
const { test, expect } = require("@playwright/test");
const { openPage, addScripts, addTweetDeck, addAccount } = require("./helpers");

const CORS = { "access-control-allow-origin": "http://otd.test", "access-control-allow-credentials": "true", "access-control-allow-headers": "authorization,content-type,x-client-transaction-id,x-client-uuid,x-twitter-active-user,x-twitter-client-language,x-csrf-token,x-twitter-auth-type,x-act-as-user-id" };
const HOME = '<html><head><script src="https://abs.twimg.com/responsive-web/client-web/main.abc.js"></script></head><body></body></html>';
const MAIN = 'e.exports={queryId:"UserQ_1",operationName:"UserByScreenName",operationType:"query",metadata:{featureSwitches:[],fieldToggles:[]}}';
// a user as x.com's GraphQL has one now: names and the picture outside `legacy`
const RESULT = { __typename: "User", rest_id: "77", is_blue_verified: true,
    core: { screen_name: "maxleiter", name: "Max Leiter", created_at: "Wed May 03 18:30:51 +0000 2017" },
    avatar: { image_url: "https://pbs.twimg.com/profile_images/1/a_normal.jpg" },
    location: { location: "Berlin" }, privacy: { protected: false }, relationship_perspectives: { following: true },
    legacy: { description: "builds things", followers_count: 12, friends_count: 3, statuses_count: 40, entities: { description: { urls: [] } } } };

// `v11`: users/show's status and body; `graphql`: x.com's answer to UserByScreenName
async function open(page, { v11 = [404, ""], graphql = { data: { user: { result: RESULT } } } } = {}) {
    const asked = [];
    await openPage(page, { routes: {
        "https://api.otd.test/1.1/": route => {
            if(route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
            const url = new URL(route.request().url());
            if(url.pathname !== "/1.1/users/show.json") return route.fulfill({ contentType: "application/json", headers: CORS, body: "{}" });
            asked.push(`users/show ${url.searchParams.get("screen_name")}`);
            return route.fulfill({ status: v11[0], contentType: "application/json", headers: CORS, body: v11[1] });
        },
        "https://otd.test/": route => {
            const url = new URL(route.request().url());
            if(!url.pathname.startsWith("/i/api/graphql/")) return route.fulfill({ contentType: "text/html", headers: CORS, body: HOME });
            asked.push(`${url.pathname.split("/").slice(-2).join("/")} ${JSON.parse(url.searchParams.get("variables")).screen_name}`);
            return route.fulfill({ contentType: "application/json", headers: CORS, body: JSON.stringify(graphql) });
        },
        "https://abs.twimg.com/": route => route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: MAIN }),
    } });
    await addTweetDeck(page);
    await page.evaluate(() => { window.solveChallenge = async () => "tid"; });
    await addScripts(page, "src/interception.js");
    await addAccount(page);
    // what TweetDeck reads of an account to send its request
    await page.evaluate(() => { window.__account.isContributor = () => false; window.__account.isCookieUser = () => true; window.__account.getPrivate = () => false; TD.storage.accountController.getPreferredAccount = () => window.__account; });
    return asked;
}

// what TweetDeck's own lookup makes of it, asked as its profile window asks
const lookUp = page => page.evaluate(() => new Promise(resolve => {
    TD.cache.twitterUsers.getByScreenName("maxleiter").addCallbacks(
        ({ id, screenName, name, description, location, followersCount, following, isVerified, profileImageURL }) =>
            resolve({ id, screenName, name, bio: description, location, followers: followersCount, following, verified: isVerified, avatar: /pbs\.twimg\.com\/profile_images\/1\//.test(profileImageURL) }),
        error => resolve({ errors: (error.req?.errors || []).map(e => e.twitterErrorCode || String(e.message)) }));
}));
const FOUND = { id: "77", screenName: "maxleiter", name: "Max Leiter", bio: "builds things", location: "Berlin", followers: 12, following: true, verified: true, avatar: true };

test("users/show refused: the user is asked for as x.com asks, and TweetDeck gets them", async ({ page }) => {
    const asked = await open(page);
    expect(await lookUp(page)).toEqual(FOUND);
    expect(asked).toEqual(["users/show maxleiter", "UserQ_1/UserByScreenName maxleiter"]);
});

test("users/show answers: nothing else is asked", async ({ page }) => {
    const asked = await open(page, { v11: [200, JSON.stringify({ id_str: "5", screen_name: "maxleiter", name: "Old", profile_image_url_https: "https://pbs.twimg.com/profile_images/1/a_normal.jpg", entities: { description: { urls: [] } }, created_at: "Wed May 03 18:30:51 +0000 2017" })] });
    expect(await lookUp(page)).toMatchObject({ id: "5", name: "Old" });
    expect(asked).toEqual(["users/show maxleiter"]);
});

test("X's \"no such user\" is an answer: x.com isn't asked", async ({ page }) => {
    const asked = await open(page, { v11: [404, '{"errors":[{"code":50,"message":"User not found."}]}'] });
    expect((await lookUp(page)).errors).toHaveLength(1);
    expect(asked).toEqual(["users/show maxleiter"]);
});

test("suspended, or no such user, as x.com's answer says", async ({ page }) => {
    await open(page, { graphql: { data: { user: { result: { __typename: "UserUnavailable", reason: "Suspended" } } } } });
    expect(await lookUp(page)).toEqual({ errors: [63] });
    await page.unrouteAll();
    await open(page, { graphql: { data: {} , errors: [{ message: "boom" }] } });
    // x.com couldn't say: users/show's own refusal stands
    expect((await lookUp(page)).screenName).toBeUndefined();
    await page.unrouteAll();
    await open(page, { graphql: { data: {} } });
    expect(await lookUp(page)).toEqual({ errors: ["That user does not exist"] });
});

test("names, @mentions and times lead to x.com", async ({ page }) => {
    await openPage(page);
    await addTweetDeck(page);
    await addScripts(page, "src/otd-common.js", "src/clean-links.js");
    await page.evaluate(() => {
        document.body.insertAdjacentHTML("beforeend", TD.ui.template.render("text/profile_link", { user: { screenName: "maxleiter" } }) +
            '<a id="name" href="https://twitter.com/Dezeter" rel="user">Dezeter</a><a id="time" href="https://twitter.com/Dezeter/status/1">1h</a><a id="other" href="https://example.com/twitter.com/">x</a>');
    });
    await expect(page.locator(".link-complex")).toHaveAttribute("href", "https://x.com/maxleiter");
    await expect(page.locator(".link-complex")).toHaveAttribute("data-user-name", "maxleiter");
    await expect(page.locator("#name")).toHaveAttribute("href", "https://x.com/Dezeter");
    await expect(page.locator("#time")).toHaveAttribute("href", "https://x.com/Dezeter/status/1");
    await expect(page.locator("#other")).toHaveAttribute("href", "https://example.com/twitter.com/");
});
