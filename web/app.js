"use strict";

const server = location.origin + location.pathname.replace(/\/Jellywind\/.*$/i, "");
const app = document.getElementById("app");
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let token;
let user;
const audio = new Audio();

// --- tiny DOM helper: never builds HTML from strings, so names from the library can't inject markup
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "class") node.className = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

function show(...children) {
  app.replaceChildren(...children.filter(Boolean));
}

const fmt = (n) => Number(n).toLocaleString();

// --- Jellyfin session: reuse the sign-in jellyfin-web stored for this origin
async function api(path, init = {}) {
  const response = await fetch(`${server}/${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `MediaBrowser Token="${token}"` },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function signIn() {
  const info = await fetch(`${server}/System/Info/Public`).then((r) => r.json());
  let servers = [];
  try {
    servers = JSON.parse(localStorage.getItem("jellyfin_credentials") ?? "{}").Servers ?? [];
  } catch {
    // unreadable storage: treat as signed out
  }
  token = servers.find((s) => s.Id === info.Id && s.AccessToken)?.AccessToken;
  if (!token) return false;
  try {
    user = await api("Users/Me");
    return true;
  } catch {
    return false;
  }
}

function signedOut() {
  show(el("div", { class: "center stack" },
    el("h1", { class: "brand" }, "Jellywind"),
    el("p", {}, "Sign in to Jellyfin in this browser, then come back to this page."),
    el("a", { class: "button", href: `${server}/web/` }, "Open Jellyfin"),
  ));
}

// --- start screen
function defaultYear(now = new Date()) {
  return now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1;
}

function statusNotices(status) {
  if (!status.Installed) return { blocking: true, text: "Playback Reporting isn't installed on this server. Ask your server admin to install it; Jellywind needs it to know what you played and when." };
  if (status.Status === "Restart") return { blocking: true, text: "Playback Reporting was just installed or updated. Your server admin needs to restart Jellyfin." };
  if (status.Status === "Disabled") return { blocking: true, text: "Playback Reporting is disabled. Ask your server admin to enable it." };
  if (status.Status !== "Active") return { blocking: true, text: "This version of Playback Reporting doesn't work with your Jellyfin server. Ask your server admin to update it." };
  const notes = [];
  if (status.UserIgnored) notes.push("Playback Reporting is set to ignore your account, so new listening isn't being recorded. Ask your server admin to remove you from its ignored users.");
  if (status.RetentionMonths !== null && status.RetentionMonths !== -1 && status.RetentionMonths < 24) {
    notes.push(`Playback Reporting only keeps ${status.RetentionMonths} months of history, so older listening is gone. Ask your server admin to raise its retention to at least 2 years.`);
  }
  return { blocking: false, text: notes.join(" ") };
}

async function start() {
  if (!(await signIn())) return signedOut();

  const status = await api("Jellywind/Status");
  const notice = statusNotices(status);
  if (notice.blocking) {
    show(el("div", { class: "center stack" },
      el("h1", { class: "brand" }, "Jellywind"),
      el("p", { class: "notice" }, notice.text),
      user.Policy?.IsAdministrator && el("a", { class: "button ghost", href: `${server}/web/#/dashboard/plugins` }, "Open plugin settings"),
    ));
    return;
  }

  const latest = new Date().getFullYear();
  const earliest = status.EarliestPlay ? new Date(status.EarliestPlay).getFullYear() : latest;
  const requested = Number(new URLSearchParams(location.search).get("year"));
  let year = requested >= earliest && requested <= latest ? requested : Math.max(earliest, defaultYear());

  const years = [];
  for (let y = latest; y >= earliest; y--) years.push(y);
  const yearButtons = el("div", { class: "years" }, years.map((y) =>
    el("button", { "aria-pressed": String(y === year), onclick: (e) => {
      year = y;
      for (const b of yearButtons.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    } }, String(y))
  ));

  show(el("div", { class: "center stack" },
    el("h1", {}, "Your year in music"),
    el("p", { class: "muted" }, `Hi ${user.Name}! Pick a year to look back on.`),
    yearButtons,
    notice.text && el("p", { class: "notice" }, notice.text),
    el("button", { onclick: () => play(year) }, "Start"),
    offlineImport(),
  ));
}

// --- offline plays: Finamp exports one JSON object per line
function offlineImport() {
  const result = el("p", { class: "muted" });
  const input = el("input", { type: "file", accept: ".json,.jsonl,.txt", hidden: true, onchange: async () => {
    const file = input.files[0];
    if (!file) return;
    result.textContent = "Importing…";
    try {
      const plays = parseOfflinePlays(await file.text());
      let inserted = 0;
      let rejected = 0;
      for (let i = 0; i < plays.length; i += 1000) {
        const r = await api("Jellywind/Plays/Offline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(plays.slice(i, i + 1000)),
        });
        inserted += r.Inserted;
        rejected += r.Rejected;
      }
      result.textContent = `Added ${fmt(inserted)} plays` +
        (plays.length - inserted - rejected ? `, ${fmt(plays.length - inserted - rejected)} were already there` : "") +
        (rejected ? `, ${fmt(rejected)} didn't match a track you can see` : "") + ".";
    } catch (err) {
      result.textContent = `Import failed: ${err.message}`;
    }
    input.value = "";
  } });
  return el("details", {},
    el("summary", { class: "muted" }, "Listened offline in Finamp?"),
    el("div", { class: "stack", style: "margin-top: 12px" },
      el("p", { class: "muted" }, "Export your offline playback history from Finamp, then import it here so it counts toward your stats. Importing the same file twice is fine."),
      el("label", { class: "button ghost" }, "Import Finamp history", input),
      result,
    ),
  );
}

function parseOfflinePlays(text) {
  return text.split(/\r?\n/).filter((line) => line.trim()).flatMap((line) => {
    try {
      const row = JSON.parse(line);
      if (!row.item_id || !row.timestamp) return [];
      return [{
        ItemId: row.item_id,
        ItemName: "",
        DateCreated: new Date(Number(row.timestamp) * 1000).toISOString(),
        PlayDuration: 0,
        ClientName: row.client ?? "Finamp",
        DeviceName: typeof row.device === "object" ? row.device?.name : row.device,
      }];
    } catch {
      return [];
    }
  });
}

// --- the slideshow
async function play(year) {
  show(el("p", { class: "center muted" }, `Crunching ${year}…`));
  let report;
  try {
    report = await api(`Jellywind/Report?year=${year}&timeZone=${encodeURIComponent(timeZone)}`);
  } catch (err) {
    show(el("div", { class: "center stack" }, el("p", { class: "notice" }, `Couldn't build your report: ${err.message}`), el("button", { onclick: start }, "Back")));
    return;
  }

  if (report.Totals.Plays === 0) {
    show(el("div", { class: "center stack" },
      el("h2", {}, `No listening recorded for ${year}.`),
      el("p", { class: "muted" }, "Playback Reporting has no music plays for you in that year."),
      el("button", { onclick: start }, "Pick another year"),
    ));
    return;
  }

  const slides = buildSlides(report).filter(Boolean);
  let index = 0;

  const render = () => {
    audio.pause();
    const slide = slides[index];
    const node = el("section", { class: "slide", onclick: (e) => {
      if (e.target.closest("button, a, audio")) return;
      const back = e.clientX < window.innerWidth / 3;
      go(back ? -1 : 1);
    } }, slide.content);
    show(
      el("div", { class: "progress", "aria-hidden": "true" }, slides.map((_, i) => el("span", { class: i <= index ? "done" : "" }))),
      node,
      index === 0 && el("p", { class: "hint" }, "Tap or press → to continue"),
    );
  };

  const go = (step) => {
    const next = index + step;
    if (next < 0 || next >= slides.length) return;
    index = next;
    render();
  };

  document.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === " ") go(1);
    if (e.key === "ArrowLeft") go(-1);
  };
  render();
}

function image(url, label, round = false, extraClass = "cover") {
  const fallback = el("div", { class: `${extraClass}${round ? " round" : ""}`, "aria-hidden": "true" }, (label || "?").trim().charAt(0).toUpperCase());
  if (!url) return fallback;
  const img = el("img", { class: `${extraClass}${round ? " round" : ""}`, src: url, alt: "", loading: "lazy" });
  img.addEventListener("error", () => img.replaceWith(fallback));
  return img;
}

const itemImage = (id) => id && `${server}/Items/${id}/Images/Primary?fillWidth=300&fillHeight=300&quality=90`;
const artistImage = (name) => `${server}/Artists/${encodeURIComponent(name)}/Images/Primary/0?fillWidth=300&fillHeight=300&quality=90`;

function previewButton(trackId) {
  const button = el("button", { class: "ghost", onclick: () => {
    if (!audio.paused) {
      audio.pause();
      button.textContent = "▶ Play a preview";
      return;
    }
    audio.src = `${server}/Audio/${trackId}/universal?UserId=${user.Id}&api_key=${token}` +
      "&Container=opus,webm|opus,mp3,aac,m4a|aac,flac,ogg,wav&TranscodingContainer=mp3&TranscodingProtocol=http&AudioCodec=mp3";
    audio.currentTime = 0;
    audio.play().catch(() => {});
    button.textContent = "❚❚ Pause";
  } }, "▶ Play a preview");
  return button;
}

function rankedList(items, { thumb, round, name, sub, stat }) {
  return el("ol", { class: "list" }, items.map((item, i) =>
    el("li", {},
      el("span", { class: "rank" }, String(i + 1)),
      image(thumb(item), name(item), round, "cover thumb"),
      el("div", { class: "text" }, el("div", { class: "name" }, name(item)), sub && el("div", { class: "sub" }, sub(item))),
      el("span", { class: "stat" }, stat(item)),
    )
  ));
}

function barChart(values, labels) {
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  return el("div", { class: "bars", role: "img", "aria-label": labels.map((l, i) => `${l}: ${fmt(values[i])} minutes`).join(", ") },
    values.map((v, i) => el("div", {}, el("i", { class: i === peak ? "peak" : "", style: `height: ${(v / max) * 100}%` }), el("small", {}, labels[i]))),
  );
}

function delta(now, before, unit) {
  if (!before) return null;
  const change = Math.round(((now - before) / before) * 100);
  if (change === 0) return el("span", {}, `Same as last year (${fmt(before)} ${unit})`);
  return el("span", { class: `delta ${change > 0 ? "up" : "down"}` }, `${change > 0 ? "+" : ""}${change}% vs last year (${fmt(before)} ${unit})`);
}

function timeOfDay(hour) {
  if (hour < 5) return "a night owl";
  if (hour < 12) return "an early riser";
  if (hour < 17) return "an afternoon listener";
  if (hour < 21) return "an evening listener";
  return "a late-night listener";
}

function buildSlides(r) {
  const t = r.Totals;
  const prev = r.PreviousYear;
  const topTrack = r.TopTracks[0];
  const topArtist = r.TopArtists[0];
  const topAlbum = r.TopAlbums[0];
  const peakMonth = r.Months.indexOf(Math.max(...r.Months));
  const peakHour = r.Hours.indexOf(Math.max(...r.Hours));
  const minutes = (n) => `${fmt(n)} min`;

  return [
    { content: [
      el("p", { class: "kicker" }, `${r.UserName}, this was your`),
      el("h1", { class: "big brand" }, String(r.Year)),
      el("p", { class: "muted" }, "in music."),
    ] },
    { content: [
      el("p", { class: "kicker" }, "You listened for"),
      el("p", { class: "big" }, fmt(t.Minutes)),
      el("h2", {}, "minutes"),
      el("p", { class: "muted" }, `That's ${fmt(Math.round(t.Minutes / 60))} hours across ${fmt(t.Plays)} plays.`),
      delta(t.Minutes, prev?.Minutes, "min"),
    ] },
    { content: [
      el("p", { class: "kicker" }, "Music filled"),
      el("p", { class: "big" }, fmt(t.Days)),
      el("h2", {}, "days of your year"),
      t.LongestStreak > 1 && el("p", {}, `Your longest streak: ${fmt(t.LongestStreak)} days in a row.`),
      r.BusiestDay && el("p", { class: "muted" }, `Biggest day: ${new Date(r.BusiestDay.Date + "T12:00").toLocaleDateString(undefined, { month: "long", day: "numeric" })}, with ${minutes(r.BusiestDay.Minutes)}.`),
    ] },
    { content: [
      el("p", { class: "kicker" }, "Your loudest month was"),
      el("h1", {}, new Date(2000, peakMonth).toLocaleString(undefined, { month: "long" })),
      barChart(r.Months, MONTHS.map((m) => m[0])),
    ] },
    { content: [
      el("p", { class: "kicker" }, "Judging by the clock, you're"),
      el("h1", {}, timeOfDay(peakHour)),
      el("p", { class: "muted" }, `Most of your listening happened around ${new Date(2000, 0, 1, peakHour).toLocaleTimeString(undefined, { hour: "numeric" })}.`),
      barChart(r.Hours, r.Hours.map((_, h) => (h % 6 === 0 ? String(h) : ""))),
    ] },
    topTrack && { content: [
      el("p", { class: "kicker" }, "Your song of the year"),
      image(itemImage(topTrack.AlbumId), topTrack.Name),
      el("h1", {}, topTrack.Name),
      el("p", { class: "muted" }, topTrack.Artist),
      el("p", {}, `${fmt(topTrack.Plays)} plays · ${minutes(topTrack.Minutes)}`),
      previewButton(topTrack.Id),
    ] },
    r.TopTracks.length > 1 && { content: [
      el("h2", {}, "Your top songs"),
      rankedList(r.TopTracks, { thumb: (x) => itemImage(x.AlbumId), name: (x) => x.Name, sub: (x) => x.Artist, stat: (x) => `${fmt(x.Plays)}×` }),
      delta(t.Tracks, prev?.Tracks, "songs"),
    ] },
    topArtist && { content: [
      el("p", { class: "kicker" }, "Your artist of the year"),
      image(artistImage(topArtist.Name), topArtist.Name, true),
      el("h1", {}, topArtist.Name),
      el("p", {}, `${minutes(topArtist.Minutes)} over ${fmt(topArtist.Plays)} plays`),
    ] },
    r.TopArtists.length > 1 && { content: [
      el("h2", {}, "Your top artists"),
      rankedList(r.TopArtists, { thumb: (x) => artistImage(x.Name), round: true, name: (x) => x.Name, stat: (x) => minutes(x.Minutes) }),
      el("p", { class: "muted" }, `${fmt(t.Artists)} artists in total.`),
      delta(t.Artists, prev?.Artists, "artists"),
    ] },
    topAlbum && { content: [
      el("h2", {}, "Albums on repeat"),
      rankedList(r.TopAlbums.slice(0, 5), { thumb: (x) => itemImage(x.Id), name: (x) => x.Name, sub: (x) => x.Artist, stat: (x) => minutes(x.Minutes) }),
    ] },
    r.TopGenres.length > 0 && { content: [
      el("p", { class: "kicker" }, "Your sound was mostly"),
      el("h1", { class: "brand" }, r.TopGenres[0].Name),
      el("ol", { class: "list" }, r.TopGenres.slice(1, 6).map((g, i) =>
        el("li", { style: "grid-template-columns: 2ch 1fr auto" }, el("span", { class: "rank" }, String(i + 2)), el("span", { class: "name" }, g.Name), el("span", { class: "stat" }, minutes(g.Minutes))))),
    ] },
    r.MostSkipped.length > 0 && { content: [
      el("p", { class: "kicker" }, "Not feeling these"),
      el("h2", {}, "Your most skipped songs"),
      rankedList(r.MostSkipped, { thumb: (x) => itemImage(x.AlbumId), name: (x) => x.Name, sub: (x) => x.Artist, stat: (x) => `${fmt(x.Skips)} skips` }),
    ] },
    r.ForgottenFavorites.length > 0 && { content: [
      el("p", { class: "kicker" }, "Remember these?"),
      el("h2", {}, "Favorites you didn't play this year"),
      rankedList(r.ForgottenFavorites, { thumb: (x) => itemImage(x.AlbumId), name: (x) => x.Name, sub: (x) => x.Artist, stat: () => "♥" }),
    ] },
    { content: [
      el("p", { class: "kicker" }, `${r.UserName}'s`),
      el("h1", { class: "brand" }, `${r.Year} in music`),
      el("div", { class: "grid" },
        tile(fmt(t.Minutes), "minutes"),
        tile(fmt(t.Plays), "plays"),
        tile(fmt(t.Tracks), "songs"),
        tile(fmt(t.Artists), "artists"),
      ),
      topTrack && el("p", {}, "Top song: ", el("b", {}, topTrack.Name)),
      topArtist && el("p", {}, "Top artist: ", el("b", {}, topArtist.Name)),
      el("div", { class: "actions" },
        el("button", { onclick: () => { document.onkeydown = null; start(); } }, "Look back at another year"),
      ),
    ] },
  ];
}

function tile(value, label) {
  return el("div", { class: "tile" }, el("b", {}, value), el("span", {}, label));
}

start().catch((err) => {
  show(el("div", { class: "center stack" }, el("p", { class: "notice" }, `Something went wrong: ${err.message}`)));
});
