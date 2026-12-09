/* Presentation layer for Commander in Feed.

   feed-app.js is regenerated on every republish. It owns the data (POSTS), the
   filter state, date ranges and paging. This file decides how posts are drawn and
   wires the toolbar, so a republish does not undo the design.

   It relies on these names from feed-app.js:
     POSTS, state, mode, matching, activeRange, rangeInvalid, rangeText, prettyDay,
     dayLabel, shiftDays, num, esc, linkify, render, loadMore, syncRangeUI, syncClear, moreObserver
   and replaces these: paint, setMode, fillIfBottomVisible.

   Optional data hook for the daily write-up:
     globalThis.CIF_DAYS = { "2026-11-21": { summary: "One or two sentences." } }
   A day with a summary shows it under the date in Feed and Timeline. */
(function () {
  "use strict";

  const feedEl = document.getElementById("feed");
  const moreEl = document.getElementById("more");
  const moreBtn = document.getElementById("more-btn");
  const tallyEl = document.getElementById("tally");
  const toolbar = document.querySelector(".toolbar");
  const searchInput = document.getElementById("q");
  if (!feedEl || !toolbar || typeof POSTS === "undefined") return;

  const ACCOUNTS = {
    realDonaldTrump: { name: "Donald J. Trump", icon: "icons/truth.png", series: "s1" },
    WhiteHouse: { name: "The White House", icon: "icons/whitehouse.png", series: "s2" },
    RapidResponse47: { name: "Rapid Response 47", icon: "icons/rapid.png", series: "s3" }
  };
  const HANDLES = Object.keys(ACCOUNTS);
  const BURST_MIN = 4;
  const BURST_GAP_MS = 30 * 60 * 1000;
  const EARLY_HOURS = 24;
  const ZONE = "America/New_York";

  const ICON = {
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg>',
    truth: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h14v4.6h-4.7V20H7.7V8.6H3Z"/><path class="dot" d="M15.4 15.4H20V20h-4.6Z"/></svg>',
    heart: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
    reply: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
    repost: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/></svg>',
    image: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 15-4.5-4.5L7 20"/></svg>',
    chevron: '<svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>',
    out: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>'
  };

  /* ---------- small helpers ---------- */

  const stampCache = new Map();
  function parseStamp(value) {
    return Date.parse(String(value || "").replace(/(\.\d{3})\d+/, "$1"));
  }
  function postedAt(post) {
    let at = stampCache.get(post.id);
    if (at === undefined) {
      at = parseStamp(post.sort);
      stampCache.set(post.id, at);
    }
    return at;
  }
  function plural(n, one, many) {
    return Number(n).toLocaleString("en-US") + " " + (n === 1 ? one : many || one + "s");
  }
  function exact(n) {
    return (Number(n) || 0).toLocaleString("en-US");
  }
  function platformName(post) {
    return post.platform === "X" ? "X" : "Truth Social";
  }
  function isImageOnly(post) {
    return post.images.length > 0 && !post.text.trim();
  }
  function span(ms) {
    const minutes = Math.max(1, Math.round(ms / 60000));
    if (minutes < 90) return plural(minutes, "minute");
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return plural(hours, "hour") + (rest ? " " + rest + " min" : "");
  }
  /* X hands back &amp; &lt; &gt; already encoded; undo that before the text is escaped for display. */
  function plainText(text) {
    return String(text).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  }
  const stampFormat = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE, month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  });

  /* ---------- building blocks ---------- */

  function badge(platform) {
    const isX = platform === "X";
    return '<span class="plat ' + (isX ? "plat-x" : "plat-truth") + '" aria-hidden="true">' + (isX ? ICON.x : ICON.truth) + "</span>";
  }
  function avatarInner(handle, platform) {
    const account = ACCOUNTS[handle] || {};
    return '<img src="' + esc(account.icon || "") + '" alt="" width="40" height="40" decoding="async">' + badge(platform);
  }
  function avatar(post, size) {
    return '<span class="av' + (size ? " av-" + size : "") + '">' + avatarInner(post.handle, post.platform) + "</span>";
  }
  function stat(icon, value, label, showLabel) {
    return '<span class="stat">' + icon + "<span>" + value + "</span>"
      + '<span class="' + (showLabel ? "stat-word" : "sr") + '"> ' + esc(label) + "</span></span>";
  }
  function captureHours(post) {
    const pulled = parseStamp(post.collectedAt);
    const posted = postedAt(post);
    if (Number.isNaN(pulled) || Number.isNaN(posted)) return null;
    return (pulled - posted) / 3600000;
  }
  function captureAge(post) {
    const hours = captureHours(post);
    if (hours === null) return "";
    if (hours < 1) return plural(Math.max(1, Math.round(hours * 60)), "min", "min");
    if (hours < 48) return plural(Math.round(hours), "hr", "hr");
    return plural(Math.round(hours / 24), "day");
  }
  /* Counts recorded soon after posting undersell the post. Say so only then. */
  function earlyNote(post) {
    const hours = captureHours(post);
    if (hours === null || hours >= EARLY_HOURS) return "";
    return '<span class="early" title="These counts were recorded ' + captureAge(post) + ' after posting and have likely grown since.">first '
      + captureAge(post) + '<span class="sr"> after posting</span></span>';
  }
  function head(post, opts) {
    return '<span class="item-head">'
      + '<span class="name">' + esc(post.account) + "</span>"
      + '<span class="sr"> on ' + platformName(post) + ".</span>"
      + (opts.handle ? ' <span class="handle">@' + esc(post.handle) + "</span>" : "")
      + (post.repostOf ? ' <span class="ctx">' + ICON.repost + "reposted " + esc(post.repostOf) + "</span>" : "")
      + (opts.time === false ? "" : ' <time class="when" datetime="' + esc(post.sort) + '">' + esc(post.time) + "</time>")
      + "</span>";
  }
  function metaLine(post) {
    const bits = ['<span class="stats">' + stat(ICON.heart, num(post.likes), "likes") + stat(ICON.reply, num(post.replies), "replies") + "</span>"];
    const early = earlyNote(post);
    if (early) bits.push(early);
    if (isImageOnly(post)) bits.push('<span class="kind">Image, no text</span>');
    if (post.topics && post.topics.length) bits.push('<span class="topic">' + esc(post.topics.join(", ")) + "</span>");
    return '<span class="item-meta">' + bits.join('<span class="sep" aria-hidden="true">·</span>') + "</span>";
  }
  function thumb(post) {
    if (!post.images.length) return "";
    return '<span class="thumb"><img src="' + esc(post.images[0]) + '" alt="" width="56" height="56" loading="lazy" decoding="async">'
      + (post.images.length > 1 ? '<span class="thumb-n" aria-hidden="true">+' + (post.images.length - 1) + "</span>" : "")
      + "</span>";
  }
  function postContent(post) {
    const text = post.text.trim();
    const pics = post.images.map((src, i) => {
      const alt = text ? "Image " + (i + 1) + " attached to this post" : (post.summary || "Image posted with no text");
      return '<img src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async">';
    }).join("");
    const pulled = parseStamp(post.collectedAt);
    const asOf = Number.isNaN(pulled) ? "" : '<span class="asof">Counts as of ' + stampFormat.format(new Date(pulled)) + " ET, "
      + captureAge(post) + " after posting</span>";
    const topics = (post.topics || []).map((topic) => '<span class="tag">' + esc(topic) + "</span>").join("");
    return (text ? '<p class="post-text">' + linkify(plainText(post.text)) + "</p>" : '<p class="no-text">Posted with no text.</p>')
      + (pics ? '<div class="pics">' + pics + "</div>" : "")
      + '<p class="post-foot"><span class="stats">'
      + stat(ICON.heart, exact(post.likes), "likes", true)
      + stat(ICON.reply, exact(post.replies), "replies", true)
      + stat(ICON.repost, exact(post.boosts), post.boostLabel || "reposts", true)
      + "</span>" + asOf + "</p>"
      + '<p class="post-links">' + topics
      + '<a class="original" href="' + esc(post.url) + '" target="_blank" rel="noopener">'
      + (post.video ? "Watch video on " : "Open on ") + platformName(post)
      + '<span class="sr"> (opens in a new tab)</span>' + ICON.out + "</a></p>";
  }

  /* ---------- rows ---------- */

  function compactRow(post, opts) {
    opts = opts || {};
    return '<article class="item" id="p-' + esc(post.id) + '"><details data-pid="' + esc(post.id) + '"><summary>'
      + avatar(post)
      + '<span class="item-main">' + head(post, opts)
      + '<span class="item-text">' + esc(post.summary || "Untitled post") + "</span>"
      + metaLine(post) + "</span>"
      + thumb(post) + ICON.chevron
      + '</summary><div class="opened">' + postContent(post) + "</div></details></article>";
  }
  function titleRow(post) {
    return '<article class="item line" id="p-' + esc(post.id) + '"><details data-pid="' + esc(post.id) + '"><summary>'
      + avatar(post, "sm")
      + '<span class="name">' + esc(post.account) + '</span><span class="sr"> on ' + platformName(post) + ".</span>"
      + '<span class="item-text">' + (post.repostOf ? '<span class="ctx">' + ICON.repost + esc(post.repostOf) + "</span> " : "")
      + esc(post.summary || "Untitled post") + "</span>"
      + (post.images.length ? '<span class="has-img">' + ICON.image + '<span class="sr">Has an image.</span></span>' : "")
      + '<time class="when" datetime="' + esc(post.sort) + '">' + esc(post.time) + "</time>" + ICON.chevron
      + '</summary><div class="opened">' + postContent(post) + "</div></details></article>";
  }
  function fullPost(post) {
    return '<article class="item full" id="p-' + esc(post.id) + '">'
      + '<div class="full-head">' + avatar(post) + head(post, { handle: true }) + "</div>"
      + '<div class="opened">' + postContent(post) + "</div></article>";
  }
  function burstRow(burst, opts) {
    opts = opts || {};
    const posts = burst.posts;
    const newest = posts[0];
    const oldest = posts[posts.length - 1];
    const likes = posts.reduce((sum, post) => sum + (Number(post.likes) || 0), 0);
    const replies = posts.reduce((sum, post) => sum + (Number(post.replies) || 0), 0);
    const strip = posts.slice(0, 14).map((post) =>
      '<img src="' + esc(post.images[0]) + '" alt="" width="52" height="52" loading="lazy" decoding="async">').join("");
    const early = earlyNote(newest);
    return '<article class="item burst" id="p-' + esc(burst.id) + '"><details data-pid="' + esc(burst.id) + '"><summary>'
      + avatar(newest)
      + '<span class="item-main">'
      + '<span class="item-head"><span class="name">' + esc(newest.account) + '</span><span class="sr"> on ' + platformName(newest) + ".</span>"
      + (opts.time === false ? "" : ' <span class="when">' + esc(oldest.time) + " to " + esc(newest.time) + "</span>") + "</span>"
      + '<span class="item-text burst-line">' + ICON.image + plural(posts.length, "image post") + " in "
      + span(postedAt(newest) - postedAt(oldest)) + ", none with text</span>"
      + '<span class="strip" aria-hidden="true">' + strip + "</span>"
      + '<span class="item-meta"><span class="stats">' + stat(ICON.heart, num(likes), "likes") + stat(ICON.reply, num(replies), "replies")
      + "</span><span class=\"sep\" aria-hidden=\"true\">·</span><span>across all " + posts.length + "</span>"
      + (early ? '<span class="sep" aria-hidden="true">·</span>' + early : "") + "</span>"
      + "</span>" + ICON.chevron
      + '</summary><div class="burst-list">' + posts.map((post) => compactRow(post)).join("") + "</div></details></article>";
  }

  /* ---------- bursts and per-day figures ---------- */

  /* A burst is a run of image-only posts from one account, each within 30 minutes
     of the next. Posts from other accounts in between do not break it. */
  function findBursts(all) {
    const byPost = new Map();
    HANDLES.forEach((handle) => {
      let run = [];
      const flush = () => {
        if (run.length >= BURST_MIN) {
          const burst = { id: "burst-" + run[0].id, posts: run };
          run.forEach((post) => byPost.set(post.id, burst));
        }
        run = [];
      };
      all.forEach((post) => {
        if (post.handle !== handle) return;
        const last = run[run.length - 1];
        if (last && (!isImageOnly(post) || last.day !== post.day || last.platform !== post.platform
          || postedAt(last) - postedAt(post) > BURST_GAP_MS)) flush();
        if (isImageOnly(post)) run.push(post);
      });
      flush();
    });
    return byPost;
  }
  function dayFigures(all, bursts) {
    const days = new Map();
    all.forEach((post) => {
      if (!days.has(post.day)) days.set(post.day, { count: 0, accounts: new Map(), topics: new Map() });
      const day = days.get(post.day);
      day.count += 1;
      if (!day.accounts.has(post.handle)) day.accounts.set(post.handle, { post: post, count: 0, imageOnly: 0, bursts: new Set() });
      const account = day.accounts.get(post.handle);
      account.count += 1;
      if (isImageOnly(post)) account.imageOnly += 1;
      if (bursts.has(post.id)) account.bursts.add(bursts.get(post.id));
      (post.topics || []).forEach((topic) => day.topics.set(topic, (day.topics.get(topic) || 0) + 1));
    });
    return days;
  }
  /* In Timeline the day header is the date alone: no post counts and no account avatars
     (Kim, 2026-12-07). The X / Truth Social column labels sit once above the first day. */
  function dayHead(day, figures, timeline) {
    const info = figures.get(day);
    const note = (globalThis.CIF_DAYS && globalThis.CIF_DAYS[day] && globalThis.CIF_DAYS[day].summary) || "";
    const who = HANDLES.filter((handle) => info.accounts.has(handle)).map((handle) => {
      const account = info.accounts.get(handle);
      let flag = "";
      if (account.bursts.size) {
        flag = [...account.bursts].map((burst) => plural(burst.posts.length, "image") + " with no text, "
          + esc(burst.posts[burst.posts.length - 1].time) + " to " + esc(burst.posts[0].time)).join("; ");
      } else if (account.imageOnly >= BURST_MIN) {
        flag = plural(account.imageOnly, "image") + " with no text";
      }
      return '<li><span class="av av-xs">' + avatarInner(handle, account.post.platform) + "</span>"
        + "<span><b>" + account.count + "</b> " + esc(ACCOUNTS[handle].name)
        + '<span class="sr"> on ' + platformName(account.post) + "</span></span>"
        + (flag ? '<span class="flag">' + ICON.image + flag + "</span>" : "") + "</li>";
    }).join("");
    const topics = [...info.topics.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3)
      .map(([topic, count]) => esc(topic) + " " + count).join(", ");
    return '<div class="day-title"><h2>' + esc(dayLabel(day)) + "</h2></div>"
      + (timeline && !note && !topics ? "" : '<header class="day-head">'
      + (note ? '<p class="day-summary">' + esc(note) + "</p>" : "")
      + (timeline ? "" : '<ul class="day-who"><li class="day-who-label">By account</li>' + who + "</ul>")
      + (topics ? '<p class="day-topics"><span class="day-k">Top topics</span> ' + topics + "</p>" : "")
      + "</header>");
  }

  /* ---------- views ---------- */

  /* Walks the visible slice once. A burst is drawn whole where its newest post sits. */
  function eachEntry(slice, bursts, visit) {
    const drawn = new Set();
    let shown = 0;
    slice.forEach((post) => {
      const burst = bursts.get(post.id);
      if (!burst) {
        visit(post, null);
        shown += 1;
      } else if (!drawn.has(burst)) {
        drawn.add(burst);
        visit(burst.posts[0], burst);
        shown += burst.posts.length;
      }
    });
    return shown;
  }
  function renderFeed(slice, all) {
    const found = findBursts(all);
    const figures = dayFigures(all, found);
    const bursts = mode === "merged" ? new Map() : found;
    const density = mode === "merged" ? "full" : state.density;
    let html = "";
    let lastDay = "";
    const shown = eachEntry(slice, bursts, (post, burst) => {
      if (post.day !== lastDay) {
        html += (lastDay ? "</div></section>" : "") + '<section class="day">' + dayHead(post.day, figures) + '<div class="list">';
        lastDay = post.day;
      }
      html += burst ? burstRow(burst) : density === "full" ? fullPost(post) : density === "line" ? titleRow(post) : compactRow(post);
    });
    return { html: html + (lastDay ? "</div></section>" : ""), shown: shown };
  }
  function renderTimeline(slice, all) {
    const bursts = findBursts(all);
    const figures = dayFigures(all, bursts);
    let html = '<div class="tl">';
    let lastDay = "";
    const shown = eachEntry(slice, bursts, (post, burst) => {
      if (post.day !== lastDay) {
        html += (lastDay ? "</ol></div></section>" : "") + '<section class="day">' + dayHead(post.day, figures, true)
          + '<div class="tl-body">'
          + '<ol class="tl-list">';
        lastDay = post.day;
      }
      const side = post.platform === "X" ? "left" : "right";
      const when = burst
        ? '<span class="tl-time">' + esc(burst.posts[burst.posts.length - 1].time) + "<br>to " + esc(post.time) + "</span>"
        : '<time class="tl-time" datetime="' + esc(post.sort) + '">' + esc(post.time) + "</time>";
      html += '<li class="tl-item ' + side + '">' + when + '<div class="tl-card">'
        + (burst ? burstRow(burst, { time: false }) : compactRow(post, { time: false })) + "</div></li>";
    });
    return { html: html + (lastDay ? "</ol></div></section>" : "") + "</div>", shown: shown };
  }

  /* ---------- trends ---------- */

  function niceTop(max) {
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    const step = steps.find((s) => max / s <= 4) || 2000;
    return { step: step, top: Math.max(step, Math.ceil(max / step) * step) };
  }
  function shortDay(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return {
      dow: date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
      md: date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    };
  }
  function legend() {
    return '<ul class="legend">' + HANDLES.map((handle) => {
      const sample = POSTS.find((post) => post.handle === handle);
      return '<li><i class="sw ' + ACCOUNTS[handle].series + '"></i>' + esc(ACCOUNTS[handle].name)
        + (sample ? ' <span class="legend-plat">' + platformName(sample) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  }
  function tipRows(counts) {
    return HANDLES.filter((handle) => counts[handle]).map((handle) =>
      '<span class="tip-row"><i class="sw ' + ACCOUNTS[handle].series + '"></i>' + esc(ACCOUNTS[handle].name)
      + "<b>" + counts[handle] + "</b></span>").join("");
  }
  function segs(counts) {
    return HANDLES.filter((handle) => counts[handle]).map((handle) =>
      '<i class="seg ' + ACCOUNTS[handle].series + '" style="flex-grow:' + counts[handle] + '"></i>').join("");
  }
  function emptyCounts() {
    const counts = { total: 0 };
    HANDLES.forEach((handle) => { counts[handle] = 0; });
    return counts;
  }
  function renderTrends(all, range) {
    const days = [];
    const first = all[all.length - 1].day;
    const last = all[0].day;
    for (let day = first; day <= last; day = shiftDays(day, 1)) days.push(day);
    const perDay = new Map(days.map((day) => [day, emptyCounts()]));
    const perTopic = new Map();
    const perAccount = new Map(HANDLES.map((handle) => [handle, { posts: 0, reposts: 0, images: 0, imageOnly: 0 }]));
    all.forEach((post) => {
      const day = perDay.get(post.day);
      day.total += 1;
      day[post.handle] = (day[post.handle] || 0) + 1;
      (post.topics || []).forEach((topic) => {
        if (!perTopic.has(topic)) perTopic.set(topic, emptyCounts());
        const row = perTopic.get(topic);
        row.total += 1;
        row[post.handle] = (row[post.handle] || 0) + 1;
      });
      const account = perAccount.get(post.handle);
      if (!account) return;
      account.posts += 1;
      if (post.repostOf) account.reposts += 1;
      if (post.images.length) account.images += 1;
      if (isImageOnly(post)) account.imageOnly += 1;
    });

    const peakDay = days.reduce((best, day) => (perDay.get(day).total > perDay.get(best).total ? day : best), days[0]);
    const peak = perDay.get(peakDay).total;
    const scale = niceTop(peak);
    const topics = [...perTopic.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));
    const imageOnly = all.filter(isImageOnly).length;
    const scope = rangeText({ from: first, to: last }) + ", " + plural(all.length, "post") + " matching the filters above";

    const tiles = [
      ["Posts", exact(all.length), plural(days.length, "day")],
      ["Busiest day", exact(peak), shortDay(peakDay).dow + ", " + shortDay(peakDay).md],
      ["Top topic", topics.length ? esc(topics[0][0]) : "None", topics.length ? plural(topics[0][1].total, "post") : "No tagged posts"],
      ["Images with no text", exact(imageOnly), Math.round(imageOnly / all.length * 100) + "% of posts"]
    ].map(([label, value, sub]) => '<div class="tile"><span class="tile-k">' + label + '</span><span class="tile-v">' + value
      + '</span><span class="tile-s">' + sub + "</span></div>").join("");

    let grid = "";
    for (let tick = 0; tick <= scale.top; tick += scale.step) {
      grid += '<span class="vtick" style="bottom:' + (tick / scale.top * 100) + '%"><span>' + tick + "</span></span>";
    }
    const columns = days.map((day, i) => {
      const counts = perDay.get(day);
      const label = shortDay(day);
      const edge = i < 2 ? " tip-left" : i > days.length - 3 ? " tip-right" : "";
      return '<li class="vcol' + edge + '" tabindex="0">'
        + '<span class="vplot">'
        + (day === peakDay ? '<span class="vpeak" style="bottom:' + (counts.total / scale.top * 100) + '%">' + counts.total + "</span>" : "")
        + '<span class="vstack" style="height:' + (counts.total / scale.top * 100) + '%">' + segs(counts) + "</span></span>"
        + '<span class="vx" aria-hidden="true">' + label.dow + "<br>" + label.md.replace(/^\w+ /, "") + "</span>"
        + '<span class="tip"><b>' + label.dow + ", " + label.md + "</b>" + plural(counts.total, "post") + tipRows(counts) + "</span>"
        + "</li>";
    }).join("");
    const dayTable = '<table><thead><tr><th scope="col">Day</th>'
      + HANDLES.map((handle) => '<th scope="col">' + esc(ACCOUNTS[handle].name) + "</th>").join("") + '<th scope="col">Total</th></tr></thead><tbody>'
      + days.slice().reverse().map((day) => "<tr><th scope=\"row\">" + shortDay(day).dow + ", " + shortDay(day).md + "</th>"
        + HANDLES.map((handle) => "<td>" + perDay.get(day)[handle] + "</td>").join("") + "<td>" + perDay.get(day).total + "</td></tr>").join("")
      + "</tbody></table>";

    const topTopic = topics.length ? topics[0][1].total : 1;
    const topicRows = topics.map(([topic, counts]) =>
      '<li class="hrow" tabindex="0"><span class="hname">' + esc(topic) + "</span>"
      + '<span class="htrack"><span class="hstack" style="width:' + (counts.total / topTopic * 100) + '%">' + segs(counts) + "</span>"
      + '<span class="hval">' + counts.total + "</span></span>"
      + '<span class="tip"><b>' + esc(topic) + "</b>" + plural(counts.total, "post") + tipRows(counts) + "</span></li>").join("");
    const topicTable = '<table><thead><tr><th scope="col">Topic</th>'
      + HANDLES.map((handle) => '<th scope="col">' + esc(ACCOUNTS[handle].name) + "</th>").join("") + '<th scope="col">Total</th></tr></thead><tbody>'
      + topics.map(([topic, counts]) => '<tr><th scope="row">' + esc(topic) + "</th>"
        + HANDLES.map((handle) => "<td>" + counts[handle] + "</td>").join("") + "<td>" + counts.total + "</td></tr>").join("")
      + "</tbody></table>";

    const share = (part, whole) => (whole ? exact(part) + " (" + Math.round(part / whole * 100) + "%)" : "0");
    const accountTable = '<table class="acct-table"><thead><tr><th scope="col">Account</th><th scope="col">Posts</th><th scope="col">Per day</th>'
      + '<th scope="col">Reposts</th><th scope="col">With images</th><th scope="col">Images, no text</th></tr></thead><tbody>'
      + HANDLES.filter((handle) => perAccount.get(handle).posts).map((handle) => {
        const row = perAccount.get(handle);
        const sample = all.find((post) => post.handle === handle);
        return '<tr><th scope="row"><span class="av av-xs">' + avatarInner(handle, sample.platform) + "</span>" + esc(ACCOUNTS[handle].name) + "</th>"
          + "<td>" + exact(row.posts) + "</td><td>" + (row.posts / days.length).toFixed(1) + "</td>"
          + "<td>" + share(row.reposts, row.posts) + "</td><td>" + share(row.images, row.posts) + "</td><td>" + share(row.imageOnly, row.posts) + "</td></tr>";
      }).join("") + "</tbody></table>";

    return '<div class="trends">'
      + '<div class="trends-head"><h2>Trends</h2><p>' + scope + "</p></div>"
      + '<div class="tiles">' + tiles + "</div>"
      + '<section class="panel"><h3>Posts per day</h3><p class="panel-sub">Stacked by account. Times are Eastern.</p>' + legend()
      + '<div class="vchart"><div class="vgrid" aria-hidden="true">' + grid + '</div><ol class="vcols" aria-label="Posts per day">' + columns + "</ol></div>"
      + '<details class="as-table"><summary>Show as a table</summary><div class="table-scroll">' + dayTable + "</div></details></section>"
      + '<section class="panel"><h3>Topics</h3><p class="panel-sub">Posts tagged with each topic, stacked by account. Untagged posts are left out.</p>'
      + (topics.length ? legend() + '<ol class="hbars" aria-label="Posts per topic">' + topicRows + "</ol>"
        + '<details class="as-table"><summary>Show as a table</summary><div class="table-scroll">' + topicTable + "</div></details>"
        : '<p class="panel-empty">None of these posts carry a topic tag.</p>')
      + "</section>"
      + '<section class="panel"><h3>By account</h3><p class="panel-sub">What each account posted in this range.</p><div class="table-scroll">' + accountTable + "</div></section>"
      + "</div>";
  }

  /* ---------- painting ---------- */

  function family(value) {
    return value === "spine" || value === "trends" ? value : "feed";
  }
  function emptyHtml(range) {
    let message;
    if (rangeInvalid(range)) message = "The start date is after the end date.";
    else if (HANDLES.every((handle) => state.hidden.has(handle))) message = "Every account is switched off. Turn one back on to see posts.";
    else {
      const query = state.q.trim();
      const days = rangeText(range);
      message = query ? "No posts match “" + esc(query) + "” from " + days + "."
        : filtersActive() ? "No posts match these filters from " + days + "."
        : "No posts from " + days + ".";
    }
    return '<div class="empty"><p>' + message + "</p>"
      + (isNarrowed() ? '<button type="button" class="btn" data-clear-all>Clear filters</button>' : "") + "</div>";
  }
  function paintUI(resetWindow) {
    const range = activeRange();
    const all = matching();
    const y = window.scrollY;
    const open = resetWindow ? new Set() : new Set(
      [...feedEl.querySelectorAll("details[open][data-pid]")].map((el) => el.dataset.pid)
    );
    syncControls(all.length);
    feedEl.dataset.view = family(mode);
    if (!all.length) {
      feedEl.innerHTML = emptyHtml(range);
      moreEl.hidden = true;
    } else if (mode === "trends") {
      feedEl.innerHTML = renderTrends(all, range);
      moreEl.hidden = true;
    } else {
      const slice = all.slice(0, state.shown);
      const out = mode === "spine" ? renderTimeline(slice, all) : renderFeed(slice, all);
      feedEl.innerHTML = out.html;
      feedEl.querySelectorAll("details[data-pid]").forEach((el) => {
        if (open.has(el.dataset.pid)) el.open = true;
      });
      const left = all.length - out.shown;
      moreEl.hidden = left <= 0;
      moreBtn.textContent = "Show older posts (" + exact(left) + " more)";
    }
    if (resetWindow) settleScroll();
    else if (window.scrollY !== y) window.scrollTo({ top: y, left: 0, behavior: "instant" });
  }
  /* After the results change, bring the top of the list back under the toolbar. */
  function settleScroll() {
    const top = feedEl.getBoundingClientRect().top + window.scrollY - barHeight() - 12;
    if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "instant" });
  }
  function barHeight() {
    return getComputedStyle(toolbar).position === "sticky" ? toolbar.offsetHeight : 0;
  }
  function measureBar() {
    document.documentElement.style.setProperty("--bar-h", barHeight() + "px");
  }

  let feedMode = mode === "merged" ? "merged" : "condensed";
  function setModeUI(next) {
    const before = family(mode);
    mode = next;
    if (family(next) === "feed") feedMode = next;
    document.body.dataset.mode = next;
    render({ resetWindow: family(next) !== before });
  }
  function syncView() {
    const now = family(mode);
    document.querySelectorAll(".views a").forEach((link) => {
      if ((link.dataset.view === "feed" ? "feed" : link.dataset.view) === now) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.getElementById("density-row").hidden = now !== "feed";
    document.querySelectorAll("#density-row button").forEach((btn) => {
      const on = btn.dataset.mode ? mode === btn.dataset.mode : mode === "condensed" && state.density === btn.dataset.density;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const name = now === "spine" ? "Timeline" : now === "trends" ? "Trends" : "";
    document.title = name ? name + " · Commander in Feed" : "Commander in Feed";
  }
  const ROUTES = { "#/": "feed", "#/timeline": "spine", "#/trends": "trends" };
  function applyRoute() {
    const want = ROUTES[location.hash];
    if (!want || want === family(mode)) return false;
    setModeUI(want === "feed" ? feedMode : want);
    return true;
  }

  /* ---------- filters ---------- */

  const allPosts = POSTS;
  const score = (post) => (Number(post.likes) || 0) + (Number(post.replies) || 0);
  const rank = new Map();
  const byPlatform = new Map();
  allPosts.forEach((post) => {
    if (!byPlatform.has(post.platform)) byPlatform.set(post.platform, []);
    byPlatform.get(post.platform).push(post);
  });
  byPlatform.forEach((list) => {
    const sorted = list.map(score).sort((a, b) => a - b);
    list.forEach((post) => {
      const value = score(post);
      let lo = 0;
      let hi = sorted.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid] < value) lo = mid + 1;
        else hi = mid;
      }
      rank.set(post, lo / sorted.length);
    });
  });
  const replyRatio = (post) => {
    const likes = Number(post.likes) || 0;
    return likes > 0 ? (Number(post.replies) || 0) / likes * 10 : null;
  };

  let engageCut = 0;
  let ratioCut = 0;
  let network = "";
  const pickedTopics = new Set();
  globalThis.CIF_FILTER = (post) => {
    if (network && post.platform !== network) return false;
    if (engageCut && (rank.get(post) || 0) < engageCut) return false;
    if (ratioCut && !(replyRatio(post) >= ratioCut)) return false;
    if (pickedTopics.size && !(post.topics || []).some((topic) => pickedTopics.has(topic))) return false;
    return true;
  };
  function filtersActive() {
    return engageCut > 0 || ratioCut > 0 || pickedTopics.size > 0 || state.hidden.size > 0 || network !== "";
  }
  function isNarrowed() {
    return filtersActive() || state.q.trim().length > 0 || state.range !== "14";
  }
  function refresh() {
    render({ resetWindow: true });
  }

  const topicList = document.getElementById("topic-list");
  const topicCounts = new Map();
  allPosts.forEach((post) => (post.topics || []).forEach((topic) => {
    topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
  }));
  topicList.innerHTML = [...topicCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([topic, count]) => '<label class="opt"><input type="checkbox" value="' + esc(topic) + '"><span>' + esc(topic)
      + '</span><span class="opt-count">' + exact(count) + "</span></label>").join("");
  topicList.addEventListener("change", (event) => {
    const box = event.target;
    if (!box.matches('input[type="checkbox"]')) return;
    if (box.checked) pickedTopics.add(box.value);
    else pickedTopics.delete(box.value);
    refresh();
  });
  function clearTopics() {
    topicList.querySelectorAll("input:checked").forEach((box) => { box.checked = false; });
    pickedTopics.clear();
  }
  document.getElementById("topic-clear").addEventListener("click", () => {
    clearTopics();
    refresh();
  });

  document.querySelectorAll('input[name="engage"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      engageCut = Number(radio.value) || 0;
      refresh();
    });
  });
  const ratioInput = document.getElementById("ratio");
  ratioInput.addEventListener("input", () => {
    const next = Math.max(0, Number(ratioInput.value) || 0);
    if (next === ratioCut) return;
    ratioCut = next;
    refresh();
  });
  const ratios = allPosts.map(replyRatio).filter((value) => value !== null).sort((a, b) => a - b);
  if (ratios.length) {
    document.getElementById("ratio-note").textContent = "The typical post here gets "
      + ratios[Math.floor((ratios.length - 1) / 2)].toFixed(1) + " replies per 10 likes.";
  }

  /* Network: one choice at a time. Accounts that never post there are switched off while it is set. */
  const networksOf = new Map();
  allPosts.forEach((post) => {
    if (!networksOf.has(post.handle)) networksOf.set(post.handle, new Set());
    networksOf.get(post.handle).add(post.platform);
  });
  const accountBoxes = [...document.querySelectorAll("input[data-account]")];
  function syncNetwork() {
    accountBoxes.forEach((box) => {
      const posts = networksOf.get(box.dataset.account);
      const off = network !== "" && !(posts && posts.has(network));
      box.disabled = off;
      box.closest("label").classList.toggle("is-off", off);
    });
  }
  document.querySelectorAll('input[name="network"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      network = radio.value;
      syncNetwork();
      refresh();
    });
  });
  document.querySelectorAll(".plat-slot").forEach((slot) => { slot.outerHTML = badge(slot.dataset.platform); });

  function clearAll() {
    clearTopics();
    network = "";
    document.querySelector('input[name="network"][value=""]').checked = true;
    syncNetwork();
    engageCut = 0;
    ratioCut = 0;
    ratioInput.value = "";
    document.querySelector('input[name="engage"][value="0"]').checked = true;
    state.hidden.clear();
    accountBoxes.forEach((box) => { box.checked = true; });
    state.q = "";
    searchInput.value = "";
    syncClear();
    state.range = "14";
    document.querySelector('input[name="dates"][value="14"]').checked = true;
    syncRangeUI();
    refresh();
  }
  document.getElementById("clear-all").addEventListener("click", clearAll);
  feedEl.addEventListener("click", (event) => {
    if (event.target.closest("[data-clear-all]")) clearAll();
  });

  function setMenu(id, text, active) {
    const btn = document.querySelector("#" + id + " .menu-btn");
    btn.querySelector(".menu-label").textContent = text;
    btn.classList.toggle("is-set", !!active);
  }
  function syncControls(total) {
    tallyEl.textContent = plural(total, "post");
    const topics = [...pickedTopics];
    setMenu("menu-topic", topics.length === 0 ? "Topic" : topics.length === 1 ? topics[0] : topics.length + " topics", topics.length);
    document.getElementById("topic-clear").hidden = topics.length === 0;
    const engage = [];
    if (engageCut) engage.push("Top " + Math.round((1 - engageCut) * 100) + "%");
    if (ratioCut) engage.push("Reply-heavy");
    setMenu("menu-engage", engage.join(", ") || "Engagement", engage.length);
    const range = activeRange();
    setMenu("menu-dates", state.range === "custom" ? (rangeInvalid(range) ? "Custom range" : rangeText(range)) : "Last " + state.range + " days",
      state.range !== "14");
    document.getElementById("clear-all").hidden = !isNarrowed();
    syncView();
  }

  /* Menus are disclosure buttons: Escape or a click elsewhere closes them. */
  const menus = [...document.querySelectorAll(".menu")];
  function closeMenus(except) {
    menus.forEach((menu) => {
      if (menu === except) return;
      menu.querySelector(".menu-btn").setAttribute("aria-expanded", "false");
      menu.querySelector(".menu-panel").hidden = true;
    });
  }
  menus.forEach((menu) => {
    const btn = menu.querySelector(".menu-btn");
    const panel = menu.querySelector(".menu-panel");
    btn.addEventListener("click", () => {
      const opening = panel.hidden;
      closeMenus(menu);
      panel.hidden = !opening;
      btn.setAttribute("aria-expanded", opening ? "true" : "false");
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || panel.hidden) return;
      event.preventDefault();
      closeMenus();
      btn.focus();
    });
    menu.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) closeMenus();
    });
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".menu")) closeMenus();
  });

  /* ---------- page furniture ---------- */

  document.querySelectorAll(".av[data-handle]").forEach((el) => {
    el.innerHTML = avatarInner(el.dataset.handle, el.dataset.platform);
    el.closest("label").title = ACCOUNTS[el.dataset.handle].name + " on " + (el.dataset.platform === "X" ? "X" : "Truth Social");
  });

  const latest = new Map();
  allPosts.forEach((post) => {
    const at = parseStamp(post.collectedAt);
    if (Number.isNaN(at)) return;
    if (!latest.has(post.platform) || at > latest.get(post.platform)) latest.set(post.platform, at);
  });
  const updatedBits = [["Truth Social", "Truth Social"], ["X", "X (Twitter)"]].filter(([platform]) => latest.has(platform)).map(([platform, label]) => {
    const at = new Date(latest.get(platform));
    return label + ' - <time datetime="' + at.toISOString() + '">' + stampFormat.format(at) + "</time>";
  });
  if (updatedBits.length) {
    document.getElementById("updated").innerHTML = "Last checked: " + updatedBits.join("  ·  ") + ". All times ET.";
  }

  moreBtn.addEventListener("click", () => {
    const before = feedEl.querySelectorAll(".list > .item, .tl-item").length;
    loadMore();
    const next = feedEl.querySelectorAll(".list > .item, .tl-item")[before];
    const target = next && next.querySelector("summary, a");
    if (target) target.focus({ preventScroll: true });
  });
  feedEl.addEventListener("error", (event) => {
    const img = event.target;
    if (!img || img.tagName !== "IMG") return;
    (img.closest(".thumb") || img).remove();
  }, true);

  /* ---------- take over from feed-app.js ---------- */

  globalThis.paint = paintUI;
  globalThis.setMode = setModeUI;
  globalThis.fillIfBottomVisible = function () {};
  if (typeof moreObserver !== "undefined") moreObserver.disconnect();
  globalThis.CIF_REFRESH = refresh;

  window.addEventListener("hashchange", applyRoute);
  window.addEventListener("resize", measureBar);
  if (window.ResizeObserver) new ResizeObserver(measureBar).observe(toolbar);
  measureBar();
  if (!applyRoute()) render({ resetWindow: true });
})();
