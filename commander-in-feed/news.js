/* News additions for the Commander in Feed drafts.

   Loads after feed-app.js and ui.js. It never redraws a post: it lets the page
   paint as usual and then adds news around what is there.
   NEWS_VARIANT: "stream" (rows by time), "daybox" (a box per day), "coverage" (filters and stats). */
(function () {
  "use strict";

  const VARIANT = globalThis.NEWS_VARIANT;
  const KEYS = ["realDonaldTrump", "WhiteHouse", "RapidResponse47"];
  const WHO = {
    realDonaldTrump: { name: "Donald J. Trump", short: "Trump", icon: "icons/truth.png", platform: "Truth Social", series: "s1" },
    WhiteHouse: { name: "The White House", short: "White House", icon: "icons/whitehouse.png", platform: "X", series: "s2" },
    RapidResponse47: { name: "Rapid Response 47", short: "Rapid Response", icon: "icons/rapid.png", platform: "X", series: "s3" }
  };
  const feedEl = document.getElementById("feed");
  const postById = new Map(POSTS.map((p) => [String(p.id), p]));
  const events = NEWS.events;
  const byId = new Map(events.map((e) => [e.id, e]));
  const ui = { show: true, level: 3, related: false, onlyNews: false, eventId: 0, open: new Set() };

  const stamp = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  const shortDay = (iso) => prettyDay(iso, false);
  const link = (url, label) => /^https?:\/\//.test(url) ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label) + "</a>" : esc(label);
  const chevron = '<svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg>';

  /* ---------- which accounts and events are in view ---------- */

  function accounts() {
    const network = (document.querySelector('input[name="network"]:checked') || {}).value || "";
    return KEYS.filter((k) => !state.hidden.has(k) && (!network || WHO[k].platform === network));
  }
  const total = (e) => accounts().reduce((n, k) => n + e.counts[k], 0);
  function inView(e, day) {
    const range = activeRange();
    if (rangeInvalid(range) || day < range.from || day > range.to || e.level > ui.level) return false;
    const q = state.q.trim().toLowerCase();
    const hay = (e.title + " " + e.text + " " + e.category).toLowerCase();
    return !q || q.split(/\s+/).every((word) => hay.includes(word));
  }

  /* ---------- one event ---------- */

  function mentionLine(e) {
    const list = accounts();
    if (!list.length) return "No account selected";
    if (!total(e)) return "No mention found in posts through " + stamp.format(new Date(NEWS.checkedThrough)) + " ET";
    return "Mentions: " + list.map((k) => WHO[k].short + " " + e.counts[k]).join(" · ");
  }
  function mentionPosts(rows) {
    const on = accounts();
    return '<ul class="news-posts">' + rows.filter((m) => on.includes(m.handle)).map((m) =>
      '<li><img src="' + WHO[m.handle].icon + '" alt=""><span><b>' + esc(WHO[m.handle].name) + "</b> · "
      + stamp.format(new Date(m.sort)) + " · " + link(m.url, "Open on " + WHO[m.handle].platform)
      + "<br>" + esc(m.title || "Untitled post") + (m.quote ? "<q>" + esc(m.quote) + "</q>" : "") + "</span></li>").join("") + "</ul>";
  }
  function detail(e) {
    const on = accounts();
    const firsts = on.filter((k) => e.first[k]).map((k) => WHO[k].short + " " + stamp.format(new Date(e.first[k])));
    const outlets = e.sources.map((s) => link(s.url, s.name)).join(" · ");
    return '<p class="news-wording">' + esc(e.text) + "</p>"
      + '<p class="news-meta">' + (outlets ? outlets + " · " : "") + "Wording from " + link(e.wiki, "Wikipedia") + " (CC BY-SA 4.0)</p>"
      + (firsts.length ? '<p class="news-meta">First direct mention (ET): ' + firsts.join(" · ") + "</p>" : "")
      + (total(e) ? mentionPosts(e.direct) + '<p class="news-meta">A sample of ' + total(e) + " direct mentions.</p>" : "")
      + (ui.related && e.relatedCount ? '<p class="news-meta"><b>Related posts, not counted</b> (' + e.relatedCount + ")</p>" + mentionPosts(e.related) : "")
      + (VARIANT === "coverage" && total(e) ? '<p class="news-meta"><button type="button" class="news-see" data-see="' + e.id + '">Show these posts in the feed</button></p>' : "");
  }
  function meta(e) {
    return '<span class="item-meta">' + esc(e.sources.map((s) => s.name).join(", ")) + (e.sources.length ? " · " : "") + esc(mentionLine(e)) + "</span>";
  }
  /* opts.density: "pair", "line" or "full"; opts.when: text beside the label */
  function newsRow(e, opts) {
    const when = opts.when ? ' <span class="when">' + esc(opts.when) + "</span>" : "";
    const attrs = 'data-pid="news-' + e.id + '"' + (ui.open.has(e.id) ? " open" : "");
    if (opts.density === "full") {
      return '<article class="item full news-item"><div class="full-head"><span class="news-mark" aria-hidden="true">NEWS</span>'
        + '<span class="item-head"><span class="name">News</span>' + when + '<span class="item-text">' + esc(e.title) + "</span></span></div>"
        + '<div class="opened">' + detail(e) + '<p class="news-meta">' + esc(mentionLine(e)) + "</p></div></article>";
    }
    if (opts.density === "line") {
      return '<article class="item line news-item"><details ' + attrs + '><summary><span class="news-mark" aria-hidden="true">NEWS</span>'
        + '<span class="name">News</span><span class="item-text">' + esc(e.title) + "</span>"
        + (e.sources.length ? '<span class="outlets">' + esc(e.sources.slice(0, 3).map((s) => s.name).join(" · ")) + "</span>" : "")
        + (opts.when ? '<span class="when">' + esc(opts.when) + "</span>" : "") + chevron
        + '</summary><div class="opened">' + detail(e) + '<p class="news-meta">' + esc(mentionLine(e)) + "</p></div></details></article>";
    }
    return '<article class="item news-item"><details ' + attrs + '><summary><span class="news-mark" aria-hidden="true">NEWS</span>'
      + '<span class="item-main"><span class="item-head"><span class="name">News</span>' + when + "</span>"
      + '<span class="item-text">' + esc(e.title) + "</span>" + meta(e) + "</span>" + chevron
      + '</summary><div class="opened">' + detail(e) + "</div></details></article>";
  }
  const node = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };

  /* ---------- adding to the feed and timeline ---------- */

  function postOf(el) {
    const article = el.matches("article.item") ? el : el.querySelector("article.item");
    return article && postById.get(article.id.replace(/^p-(burst-)?/, ""));
  }
  function density() {
    return mode === "merged" ? "full" : mode === "spine" ? "pair" : state.density;
  }
  /* Rows placed by the time Wikipedia listed the item. */
  function addStream() {
    const timeline = mode === "spine";
    const sections = [...feedEl.querySelectorAll("section.day")];
    const more = !document.getElementById("more").hidden;
    sections.forEach((section, index) => {
      const list = section.querySelector(timeline ? ".tl-list" : ".list");
      const rows = [...list.children];
      const first = rows.map(postOf).find(Boolean);
      if (!first) return;
      const todays = events.filter((e) => e.listedDay === first.day && inView(e, e.listedDay))
        .sort((a, b) => b.listed.localeCompare(a.listed));
      todays.forEach((e) => {
        const at = Date.parse(e.listed);
        const before = rows.find((row) => { const p = postOf(row); return p && Date.parse(p.sort) < at; });
        /* The last day on screen may continue under "Show older posts". */
        if (!before && more && index === sections.length - 1) return;
        const when = "listed " + clock.format(new Date(e.listed));
        const el = timeline
          ? node('<li class="tl-item tl-news"><div class="tl-card">' + newsRow(e, { density: "pair", when: when }) + "</div></li>")
          : node(newsRow(e, { density: density(), when: when }));
        list.insertBefore(el, before || null);
      });
    });
  }
  /* One box under each date, by the day of the event. */
  function addDayBoxes() {
    feedEl.querySelectorAll("section.day").forEach((section) => {
      const body = section.querySelector(".tl-body, .list");
      const first = [...section.querySelectorAll("article.item")].map(postOf).find(Boolean);
      if (!body || !first) return;
      const todays = events.filter((e) => e.day === first.day && inView(e, e.day)).sort((a, b) => a.level - b.level || total(b) - total(a));
      if (!todays.length) return;
      section.insertBefore(node('<div class="day-news"><h3>In the news · ' + todays.length + "</h3>"
        + todays.map((e) => newsRow(e, { density: "line" })).join("") + "</div>"), body);
    });
  }
  /* A line inside an opened post, after everything the post already shows. */
  function addPostLinks() {
    feedEl.querySelectorAll("article.item:not(.news-item):not(.burst)").forEach((article) => {
      const links = NEWS.byPost[article.id.replace(/^p-/, "")];
      const opened = article.querySelector(".opened");
      if (!links || !opened) return;
      const lines = links.filter((l) => (l.relation === "direct" || ui.related) && byId.get(l.event).level <= ui.level)
        .map((l) => (l.relation === "direct" ? "In the news: " : "Related news: ") + "<b>" + esc(byId.get(l.event).title) + "</b> (" + shortDay(byId.get(l.event).day) + ")");
      if (lines.length) opened.appendChild(node('<p class="news-link">' + lines.join("<br>") + "</p>"));
    });
  }

  /* ---------- the News tab ---------- */

  const viewEvents = () => events.filter((e) => inView(e, e.day));
  function gridTab(list) {
    const on = accounts();
    return '<div class="table-scroll"><table class="news-table"><thead><tr><th scope="col">Date</th><th scope="col">Event</th>'
      + on.map((k) => '<th scope="col">' + WHO[k].short + "</th>").join("") + "</tr></thead><tbody>"
      + list.map((e) => '<tr><td class="date">' + shortDay(e.day) + '</td><td class="what"><button type="button" data-toggle="' + e.id + '" aria-expanded="' + ui.open.has(e.id) + '">' + esc(e.title) + "</button></td>"
        + on.map((k) => "<td" + (e.counts[k] ? "" : ' class="zero"') + ">" + e.counts[k] + "</td>").join("") + "</tr>"
        + (ui.open.has(e.id) ? '<tr class="detail"><td colspan="' + (on.length + 2) + '">' + detail(e) + "</td></tr>" : "")).join("")
      + "</tbody></table></div>";
  }
  function listTab(list) {
    const days = [...new Set(list.map((e) => e.day))];
    return days.map((day) => "<h2>" + esc(dayLabel(day)) + '</h2><div class="list">'
      + list.filter((e) => e.day === day).map((e) => newsRow(e, { density: "pair" })).join("") + "</div>").join("");
  }
  function coveragePanel(list) {
    const rows = accounts().map((k) => {
      const hit = list.filter((e) => e.counts[k]).length;
      const share = list.length ? hit / list.length * 100 : 0;
      return '<div class="news-bar"><span>' + WHO[k].name + '</span><span class="track"><span class="fill sw ' + WHO[k].series + '" style="width:' + (share * 0.7) + '%"></span><span>'
        + hit + " of " + list.length + " (" + Math.round(share) + "%)</span></span></div>";
    }).join("");
    return '<section class="panel"><h3>Events each account mentioned</h3><p class="panel-sub">US-related events from Wikipedia that at least one post by the account referred to directly. Posts with no words were not checked.</p>' + rows + "</section>";
  }
  /* Events per day, counted on the day of the event; every day in the range gets a bar, zero included. */
  function dailyPanel(list) {
    const range = activeRange();
    const first = events.reduce((m, e) => e.day < m ? e.day : m, events[0].day);
    const days = [];
    for (let t = Date.parse((range.from > first ? range.from : first) + "T12:00:00Z"); t <= Date.parse(range.to + "T12:00:00Z"); t += 864e5) {
      days.push(new Date(t).toISOString().slice(0, 10));
    }
    const n = (day) => list.filter((e) => e.day === day).length;
    const most = Math.max(1, ...days.map(n));
    const rows = days.slice().reverse().map((day) => '<div class="news-bar"><span>' + shortDay(day) + '</span><span class="track"><span class="fill sw news-fill" style="width:'
      + (n(day) / most * 70) + '%"></span><span>' + n(day) + "</span></span></div>").join("");
    return '<section class="panel news-days"><h3>News events per day</h3><p class="panel-sub">US-related events from Wikipedia\'s Current Events page, counted on the day of the event. Items marked as not belonging are not counted.</p>' + rows + "</section>";
  }
  function summaryTab(list) {
    const hit = list.filter(total);
    const miss = list.filter((e) => !total(e));
    const top = hit.slice().sort((a, b) => total(b) - total(a)).slice(0, 8);
    const rows = (items, counted) => '<div class="list">' + items.map((e) => newsRow(e, { density: "line",
      when: (counted ? total(e) + (total(e) === 1 ? " post · " : " posts · ") : "") + shortDay(e.day) })).join("") + "</div>";
    return '<div class="tiles">' + [["Events", list.length], ["Mentioned", hit.length], ["No mention found", miss.length]].map(([k, v]) =>
      '<div class="tile"><span class="tile-k">' + k + '</span><span class="tile-v">' + v + "</span></div>").join("") + "</div>"
      + coveragePanel(list) + dailyPanel(list)
      + (top.length ? "<h2>Most mentioned</h2>" + rows(top, true) : "")
      + (miss.length ? "<h2>No mention found</h2>" + rows(miss) : "");
  }
  function newsTab() {
    const list = viewEvents();
    if (!list.length) return '<div class="empty"><p>No news events match these filters.</p></div>';
    const body = VARIANT === "stream" ? (globalThis.NEWS_HIDE_DAILY ? "" : dailyPanel(list)) + gridTab(list) : VARIANT === "daybox" ? dailyPanel(list) + listTab(list) : summaryTab(list);
    return '<div class="news-view"><p class="news-note">Mentions were found by a model reading each post\'s words and are not hand-checked. Posts with no words were not checked. A person removed some events from this list by hand; the criteria are still being written.</p>' + body + "</div>";
  }

  /* ---------- wiring ---------- */

  const onNews = () => location.hash === "#/news";

  /* Coverage draft: narrow the posts themselves. Wraps the page's own filter. */
  const baseFilter = globalThis.CIF_FILTER;
  globalThis.CIF_FILTER = (post) => {
    if (baseFilter && !baseFilter(post)) return false;
    if (!ui.onlyNews && !ui.eventId) return true;
    return (NEWS.byPost[post.id] || []).some((l) => (l.relation === "direct" || ui.related)
      && (ui.eventId ? l.event === ui.eventId : byId.get(l.event).level <= ui.level));
  };

  const basePaint = globalThis.paint;
  globalThis.paint = function (reset) {
    basePaint(reset);
    document.body.toggleAttribute("data-news-view", onNews());
    const nav = document.querySelector('.views a[data-view="news"]');
    if (onNews()) {
      document.querySelectorAll(".views a").forEach((a) => a.removeAttribute("aria-current"));
      nav.setAttribute("aria-current", "page");
      feedEl.innerHTML = newsTab();
      document.getElementById("more").hidden = true;
      document.title = "News · Commander in Feed";
      return;
    }
    nav.removeAttribute("aria-current");
    if (mode === "trends") {
      const trends = feedEl.querySelector(".trends");
      if (VARIANT === "coverage" && trends && ui.show) trends.appendChild(node(coveragePanel(viewEvents())));
      return;
    }
    if (ui.eventId) {
      feedEl.insertBefore(node('<p class="news-filter-note">Showing sampled posts that mention <b>' + esc(byId.get(ui.eventId).title)
        + '</b>. <button type="button" class="news-see" data-see="0">Show all posts</button></p>'), feedEl.firstChild);
    }
    if (ui.show && VARIANT === "stream") addStream();
    if (ui.show && VARIANT === "daybox") addDayBoxes();
    if (ui.show && VARIANT !== "stream") addPostLinks();
  };

  const redraw = () => render({ resetWindow: false });
  document.getElementById("menu-news").addEventListener("change", (event) => {
    const el = event.target;
    if (el.name === "news-level") ui.level = Number(el.value);
    else if (el.id === "news-show") ui.show = el.checked;
    else if (el.id === "news-related") ui.related = el.checked;
    else if (el.id === "news-only") ui.onlyNews = el.checked;
    render({ resetWindow: el.id === "news-only" });
  });
  /* Remember which news rows are open; the page redraws from scratch. */
  feedEl.addEventListener("toggle", (event) => {
    const pid = event.target.dataset && event.target.dataset.pid;
    if (!pid || !pid.startsWith("news-")) return;
    const id = Number(pid.slice(5));
    if (event.target.open) ui.open.add(id);
    else ui.open.delete(id);
  }, true);
  feedEl.addEventListener("click", (event) => {
    const toggle = event.target.closest("[data-toggle]");
    if (toggle) {
      const id = Number(toggle.dataset.toggle);
      if (ui.open.has(id)) ui.open.delete(id);
      else ui.open.add(id);
      redraw();
      return;
    }
    const see = event.target.closest("[data-see]");
    if (!see) return;
    ui.eventId = Number(see.dataset.see);
    if (onNews()) location.hash = "#/";
    else render({ resetWindow: true });
  });
  window.addEventListener("hashchange", () => render({ resetWindow: true }));
  render({ resetWindow: true });
})();
