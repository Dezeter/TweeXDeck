// A 24-hour clock instead of TweetDeck's AM and PM: the times of tweets it writes itself (an opened tweet, the
// time's tooltip, "Tweet at …"), scheduled posts, and the picker of a post's time, which then has no AM/PM button.
// This extension's own times take OTD.clock. Loaded by injection.js after otd-common.js. Switch "hour24".
(() => {
    if(!OTD.isOn("hour24")) return;
    const util = window.TD?.util;
    if(!util?.prettyTime) return;
    const two = n => String(n).padStart(2, "0");

    // what TweetDeck's own formats are filled with: "{{hours12}}:{{minutes}}{{amPm}}"
    const prettyTime = util.prettyTime;
    util.prettyTime = function() {
        const parts = prettyTime.apply(this, arguments);
        return { ...parts, hours12: two(parts.hours24), amPm: "" };
    };

    // "2:05 PM · Fri 2 Jan 2026" of a scheduled post and of the compose button, written by moment
    let modules = {};
    try {
        window.webpackJsonp.push([["otd-clock"], { "otd-clock": (module, exports, require) => { modules = require.c; } }, [["otd-clock"]]]);
    } catch(e) {
        console.warn("[otd-clock] no webpack runtime", e);
    }
    const dates = Object.values(modules).map(m => m.exports).find(x => typeof x?.getFormattedDateTime === "function");
    if(dates) {
        const format = dates.getFormattedDateTime;
        dates.getFormattedDateTime = function(options) {
            const text = format.apply(this, arguments);
            const time = new Date(options?.time);
            return isNaN(time) ? text : text.replace(/^\d{1,2}:\d{2} [AP]M/i, `${two(time.getHours())}:${two(time.getMinutes())}`);
        };
    } else console.warn("[otd-clock] TweetDeck's dates have changed");

    // the picker: its hour box holds 0 to 23, and says which half of the day it is by itself
    const picker = window.TD?.components?.ScheduledDatePicker?.prototype;
    if(!picker?.setDate || !picker._refreshDate) return console.warn("[otd-clock] TweetDeck's time picker has changed");
    const setDate = picker.setDate;
    picker.setDate = function(date) {
        setDate.apply(this, arguments);
        if(date) this.$hours.val(two(date.getHours()));
    };
    picker._refreshDate = function() {
        const typed = Number(this.$hours.val()), minutes = Number(this.$minutes.val());
        if(isNaN(typed) || isNaN(minutes)) return;
        const hours = typed % 24;
        const date = new Date(this.datePickerData.getValue().getTime());
        date.setHours(hours);
        date.setMinutes(minutes);
        this.date = date;
        this.$amToggle.data("value", hours > 11);
        if(typed > 23) this.$hours.val(two(hours));
    };
    OTD.addStyle(`#amPm { display: none !important; }`);
})();
