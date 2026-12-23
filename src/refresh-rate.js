// How often a column asks X for new tweets. TweetDeck works it out from X's rate limit and spends nearly all of it: a
// home column every 4 s, 900 requests an hour. After hours of that X may answer with its check that a person uses the
// account, again and again (the guess that fits the reports; X doesn't say what it counts). Here no column asks more
// often than every 30 s. What TweetDeck does less often stays as it is. Loaded by injection.js after otd-common.js.
// Switch "calmRefresh".
(() => {
    if(!OTD.isOn("calmRefresh")) return;
    const FLOOR = 30;
    const scheduler = window.TD?.controller?.feedScheduler;
    if(!scheduler?._calculatePeriod) return;
    // the period of every column's next request, seconds
    const calculate = scheduler._calculatePeriod;
    scheduler._calculatePeriod = function(task) {
        return Math.max(calculate.call(this, task), FLOOR);
    };
})();
