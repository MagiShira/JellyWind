"use strict";

const server = location.origin + location.pathname.replace(/\/Jellywind\/.*$/i, "");
const app = document.getElementById("app");
const backButton = document.getElementById("back");
const soundButton = document.getElementById("sound");
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const REPO = "github.com/MagiShira/jellywind";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ICONS = {
  // Material Symbols paths, the icon set jellyfin-web uses
  music: "M400-120q-66 0-113-47t-47-113q0-66 47-113t113-47q23 0 42.5 5.5T480-418v-422h240v160H560v400q0 66-47 113t-113 47Z",
  person: "M480-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Z",
  play: "M320-200v-560l440 280-440 280Z",
  volumeUp: "M560-131v-82q90-26 145-100t55-168q0-94-55-168T560-749v-82q124 28 202 125.5T840-481q0 127-78 224.5T560-131ZM120-360v-240h160l200-200v640L280-360H120Zm440 40v-322q47 22 73.5 66t26.5 96q0 51-26.5 94.5T560-320Z",
  volumeOff: "M792-56 671-177q-25 16-53 27.5T560-131v-82q14-5 27.5-10t25.5-12L480-368v208L280-360H120v-240h128L56-792l56-56 736 736-56 56Zm-8-232-58-58q17-31 25.5-65t8.5-70q0-94-55-168T560-749v-82q124 28 202 125.5T840-481q0 53-14.5 102T784-288ZM650-422l-90-90v-130q47 22 73.5 66t26.5 96q0 15-2.5 29.5T650-422ZM480-592 376-696l104-104v208Z",
  album: "M480-300q75 0 127.5-52.5T660-480q0-75-52.5-127.5T480-660q-75 0-127.5 52.5T300-480q0 75 52.5 127.5T480-300Zm0-140q-17 0-28.5-11.5T440-480q0-17 11.5-28.5T480-520q17 0 28.5 11.5T520-480q0 17-11.5 28.5T480-440Zm0 360q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Z",
};

let token;
let user;
let hideServerAddress = false;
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

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 -960 960 960");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

function show(...children) {
  app.replaceChildren(...children.filter(Boolean));
  window.scrollTo(0, 0);
}

const fmt = (n) => Number(n).toLocaleString();
const count = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

function setBack(label, action) {
  backButton.title = label;
  backButton.setAttribute("aria-label", label);
  backButton.onclick = action;
}

const goHome = () => location.assign(`${server}/web/#/home`);

// --- Jellyfin session: reuse the sign-in jellyfin-web stored for this origin
async function api(path, init = {}) {
  const response = await fetch(`${server}/${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `MediaBrowser Token="${token}"` },
  });
  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }
  return response.status === 204 ? null : response.json();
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

// jellyfin-web keeps the chosen theme per user in localStorage, falling back to config.json's default
const THEMES = ["dark", "light", "appletv", "blueradiance", "purplehaze", "wmc"];

async function applyTheme() {
  let theme = user && localStorage.getItem(`${user.Id}-appTheme`);
  if (!THEMES.includes(theme)) {
    try {
      const config = await fetch(`${server}/web/config.json`).then((r) => r.json());
      theme = config.themes?.find((t) => t.default)?.id;
    } catch {
      // no web client config: keep the dark default
    }
  }
  document.documentElement.dataset.theme = THEMES.includes(theme) ? theme : "dark";
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--appbar").trim();
}

function signedOut() {
  setBack("Back to Jellyfin", goHome);
  show(el("div", { class: "center stack" },
    el("h2", {}, "Sign in to Jellyfin first"),
    el("p", { class: "muted" }, "Jellywind uses your Jellyfin sign-in from this browser."),
    el("a", { class: "button", href: `${server}/web/` }, "Open Jellyfin"),
  ));
}

// --- start screen
function defaultYear(now = new Date()) {
  return now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1;
}

function statusNotices(status, admin) {
  const fix = (forAdmin, forUser) => (admin ? forAdmin : forUser);
  if (!status.Installed) return { blocking: true, text: "Playback Reporting isn't installed on this server, and Jellywind needs it to know what was played and when. " + fix("Install it from the plugin catalog.", "Ask your server admin to install it.") };
  if (status.Status === "Restart") return { blocking: true, text: "Playback Reporting was just installed or updated. " + fix("Restart Jellyfin to finish.", "Your server admin needs to restart Jellyfin.") };
  if (status.Status === "Disabled") return { blocking: true, text: "Playback Reporting is disabled. " + fix("Enable it in Plugins.", "Ask your server admin to enable it.") };
  if (status.Status !== "Active") return { blocking: true, text: "This version of Playback Reporting doesn't work with this Jellyfin server. " + fix("Update it from the plugin catalog.", "Ask your server admin to update it.") };
  const notes = [];
  if (status.RetentionMonths !== null && status.RetentionMonths !== -1 && status.RetentionMonths < 24) {
    notes.push(`Playback Reporting only keeps ${count(status.RetentionMonths, "month")} of history, so older listening is gone. ` +
      fix("Raise its retention in Playback Reporting's settings to at least 2 years.", "Ask your server admin to raise its retention to at least 2 years."));
  }
  return { blocking: false, text: notes.join(" ") };
}

let session = 0;
let viewing = null; // another user's id, when an administrator looks at their year
const forViewed = () => (viewing ? `userId=${viewing}` : "");

function fail(err) {
  stopSound();
  document.onkeydown = null;
  show(el("div", { class: "center stack" }, el("p", { class: "notice" }, `Something went wrong: ${err.message}`)));
}

const restart = () => start().catch(fail);

async function start() {
  session++;
  stopSound();
  setBack("Back to Jellyfin", goHome);
  document.onkeydown = null;
  if (!(await signIn())) {
    await applyTheme();
    return signedOut();
  }
  await applyTheme();

  const status = await api(`Jellywind/Status?${forViewed()}`);
  const notice = statusNotices(status, user.Policy?.IsAdministrator);
  hideServerAddress = status.HideServerAddress === true;
  if (notice.blocking) {
    show(el("div", { class: "center stack" },
      el("h2", {}, "Jellywind can't run yet"),
      el("p", { class: "notice" }, notice.text),
      user.Policy?.IsAdministrator && el("a", { class: "button secondary", href: `${server}/web/#/dashboard/plugins` }, "Open plugins"),
    ));
    return;
  }

  const latest = new Date().getFullYear();
  const earliest = status.EarliestPlay ? Math.min(latest, new Date(status.EarliestPlay).getFullYear()) : latest;
  const requested = Number(new URLSearchParams(location.search).get("year"));
  let year = requested >= earliest && requested <= latest ? requested : Math.max(earliest, defaultYear());

  const years = [];
  for (let y = latest; y >= earliest; y--) years.push(y);
  const yearButtons = el("div", { class: "years", role: "group", "aria-label": "Year" }, years.map((y) =>
    el("button", { class: "button small", "aria-pressed": String(y === year), onclick: (e) => {
      year = y;
      for (const b of yearButtons.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
    } }, String(y))
  ));

  const people = user.Policy?.IsAdministrator ? await api("Users") : [];
  const viewed = people.find((p) => p.Id === viewing);
  const picker = people.length > 1 && el("label", { class: "picker" }, "Whose year ",
    el("select", { onchange: (e) => {
      viewing = e.target.value === user.Id ? null : e.target.value;
      restart();
    } }, people.map((p) => el("option", { value: p.Id, selected: p.Id === (viewing ?? user.Id) }, p.Id === user.Id ? `${p.Name} (you)` : p.Name))),
  );

  show(el("div", { class: "center stack" },
    el("h1", {}, viewed ? `${viewed.Name}'s year in music` : "Your year in music"),
    el("p", { class: "muted" }, `Hi ${user.Name}! Pick a year to look back on.`),
    picker,
    yearButtons,
    notice.text && el("p", { class: "notice" }, notice.text),
    el("button", { class: "button", onclick: () => play(year) }, "Start"),
    !viewing && offlineImport(),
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
      const { plays, otherUser } = parseOfflinePlays(await file.text());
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
      const duplicates = plays.length - inserted - rejected;
      result.textContent = `Added ${fmt(inserted)} plays` +
        (duplicates ? `, ${fmt(duplicates)} were already there` : "") +
        (rejected ? `, ${fmt(rejected)} didn't match a track you can see` : "") +
        (otherUser ? `, ${fmt(otherUser)} belong to another account and were skipped` : "") + ".";
    } catch (err) {
      result.textContent = `Import failed: ${err.message}`;
    }
    input.value = "";
  } });
  return el("details", {},
    el("summary", {}, "Listened offline in Finamp?"),
    el("div", { class: "stack", style: "margin-top: 12px" },
      el("p", {}, "Export your offline playback history from Finamp, then import it here so it counts toward your stats. Importing the same file twice is fine."),
      el("button", { class: "button secondary small", type: "button", onclick: () => input.click() }, "Import Finamp history"),
      input,
      result,
    ),
  );
}

// Finamp's timestamp is when playback stopped; the server turns it into a start time
function parseOfflinePlays(text) {
  const sameId = (a, b) => a.replaceAll("-", "").toLowerCase() === b.replaceAll("-", "").toLowerCase();
  let otherUser = 0;
  const plays = text.split(/\r?\n/).filter((line) => line.trim()).flatMap((line) => {
    try {
      const row = JSON.parse(line);
      if (!row.item_id || !row.timestamp) return [];
      if (row.user_id && !sameId(String(row.user_id), user.Id)) {
        otherUser++;
        return [];
      }
      return [{
        ItemId: row.item_id,
        DateCreated: new Date(Number(row.timestamp) * 1000).toISOString(),
        PlayDuration: 0,
        ClientName: "Finamp",
        DeviceName: typeof row.device === "object" ? row.device?.name : row.device,
      }];
    } catch {
      return [];
    }
  });
  return { plays, otherUser };
}

// --- the slideshow
async function play(year) {
  const mine = ++session;
  show(el("p", { class: "center muted" }, `Crunching ${year}…`));
  setBack("Choose another year", restart);
  setSound(soundOn);
  soundButton.onclick = () => setSound(!soundOn);
  soundButton.hidden = false;
  let report;
  try {
    report = await api(`Jellywind/Report?year=${year}&timeZone=${encodeURIComponent(timeZone)}&${forViewed()}`);
  } catch (err) {
    if (mine !== session) return;
    show(el("div", { class: "center stack" }, el("p", { class: "notice" }, `Couldn't build your report: ${err.message}`), el("button", { class: "button", onclick: restart }, "Back")));
    return;
  }
  if (mine !== session) return;

  if (report.Totals.Plays === 0) {
    show(el("div", { class: "center stack" },
      el("h2", {}, `No listening recorded for ${year}.`),
      el("p", { class: "muted" }, `Playback Reporting has no music plays for ${viewing ? "them" : "you"} in that year.`),
      el("button", { class: "button", onclick: restart }, "Pick another year"),
    ));
    return;
  }

  const slides = buildSlides(report).filter(Boolean);
  let index = 0;

  const render = () => {
    const slide = slides[index];
    const node = el("section", { class: "slide", tabindex: "-1", "aria-roledescription": "slide", "aria-label": `${index + 1} of ${slides.length}`, onclick: (e) => {
      if (e.target.closest("button:not([aria-disabled]), a, label, input")) return;
      if (slide.locked?.()) return;
      const { left, width } = e.currentTarget.getBoundingClientRect();
      go(!slide.forwardOnly && e.clientX < left + width / 3 ? -1 : 1);
    } }, slide.content());
    show(
      el("div", { class: "progress", "aria-hidden": "true" }, slides.map((_, i) => el("span", { class: i <= index ? "done" : "" }))),
      node,
      index === 0 && el("p", { class: "hint" }, "Tap or press → to continue"),
    );
    node.focus({ preventScroll: true });
    playTrack(slide.track ?? null);
    markPlaying();
  };

  const go = (step) => {
    const next = index + step;
    if (next < 0 || next >= slides.length) return;
    if (step > 0 && slides[index].locked?.()) return;
    index = next;
    render();
  };

  document.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const onControl = e.target.closest?.("button:not([aria-disabled]), a, input, summary");
    if (e.key === "ArrowRight" || (e.key === " " && !onControl)) {
      e.preventDefault();
      go(1);
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(-1);
    }
  };
  render();
}

// --- building blocks

function hashOf(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) | 0;
  return Math.abs(h);
}

function image(url, label, kind = "music", className = "cover") {
  const fallback = () => el("div", { class: `${className} bg-${(hashOf(label || "") % 5) + 1}`, "aria-hidden": "true" }, icon(kind));
  if (!url) return fallback();
  const img = el("img", { class: className, src: url, alt: "", loading: "lazy" });
  img.addEventListener("error", () => img.replaceWith(fallback()));
  return img;
}

function backdrop(url) {
  const img = el("img", { class: "backdrop", src: url, alt: "" });
  img.addEventListener("error", () => img.remove());
  return img;
}

const itemImage = (id) => id && `${server}/Items/${id}/Images/Primary?fillWidth=300&fillHeight=300&quality=90`;
const artistImage = (name) => `${server}/Artists/${encodeURIComponent(name)}/Images/Primary/0?fillWidth=300&fillHeight=300&quality=90`;
const artistBackdrop = (name) => `${server}/Artists/${encodeURIComponent(name)}/Images/Backdrop/0?maxWidth=1280&quality=80`;

// --- song previews: one shared player, faded between songs, starting near the chorus
let soundOn = localStorage.getItem("jellywind-sound") !== "off";
let wanted = null;
let loaded = null;
let switchTurn = 0;
let fadeTurn = 0;

audio.addEventListener("loadedmetadata", () => {
  if (Number.isFinite(audio.duration) && audio.duration > 60) audio.currentTime = audio.duration * 0.3;
});
audio.addEventListener("playing", markPlaying);
audio.addEventListener("pause", markPlaying);

function fadeTo(volume, ms) {
  const turn = ++fadeTurn;
  const from = audio.volume;
  const begin = performance.now();
  return new Promise((resolve) => {
    const step = (now) => {
      if (turn !== fadeTurn) return resolve();
      const p = Math.max(0, Math.min(1, (now - begin) / ms));
      audio.volume = from + (volume - from) * p;
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

// plays the song a slide or a tapped cover asks for; while muted it only remembers it
async function playTrack(id) {
  wanted = id;
  const target = soundOn ? id : null;
  const turn = ++switchTurn;
  if (target && target === loaded && !audio.paused) {
    await fadeTo(1, 300);
    return;
  }
  if (!audio.paused) await fadeTo(0, 350);
  if (turn !== switchTurn) return;
  if (!target) {
    audio.pause();
    return;
  }
  if (target !== loaded) {
    loaded = target;
    audio.src = `${server}/Audio/${target}/universal?UserId=${user.Id}&ApiKey=${token}` +
      "&Container=opus,webm|opus,mp3,aac,m4a|aac,flac,ogg,wav&TranscodingContainer=mp3&TranscodingProtocol=http&AudioCodec=mp3";
  }
  audio.volume = 0;
  try {
    await audio.play();
    await fadeTo(1, 800);
  } catch {
    // autoplay blocked or the stream failed: stay quiet
  }
}

function stopSound() {
  wanted = null;
  switchTurn++;
  audio.pause();
  soundButton.hidden = true;
}

function setSound(on, resume = true) {
  soundOn = on;
  localStorage.setItem("jellywind-sound", on ? "on" : "off");
  soundButton.replaceChildren(icon(on ? "volumeUp" : "volumeOff"));
  soundButton.title = on ? "Mute song previews" : "Play song previews";
  soundButton.setAttribute("aria-label", soundButton.title);
  if (resume) playTrack(wanted);
}

function markPlaying() {
  for (const node of document.querySelectorAll("[data-track]")) {
    const playing = !audio.paused && node.dataset.track === loaded;
    node.classList.toggle("playing", playing);
    node.querySelector(".thumb-button")?.setAttribute("aria-pressed", String(playing));
  }
}

function equalizer() {
  return el("span", { class: "eq", "aria-hidden": "true" }, el("i"), el("i"), el("i"));
}

function playableThumb(id, url, label) {
  return el("button", { class: "thumb-button", type: "button", "aria-pressed": "false", "aria-label": `Preview ${label}`, onclick: () => {
    if (!soundOn) setSound(true, false);
    playTrack(loaded === id && !audio.paused ? null : id);
  } }, image(url, label, "music", "cover thumb"), el("span", { class: "thumb-overlay" }, icon("play"), equalizer()));
}

// big numbers count up when their slide appears; screen readers get the final value
function countUp(value) {
  const shown = el("span", { "aria-hidden": "true" }, "0");
  const begin = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - begin) / 1400);
    shown.textContent = fmt(Math.round(value * (1 - (1 - p) ** 4)));
    if (p < 1 && shown.isConnected) requestAnimationFrame(step);
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) shown.textContent = fmt(value);
  else requestAnimationFrame(step);
  return el("span", {}, el("span", { class: "sr-only" }, fmt(value)), shown);
}

function rankedList(items, { thumb, kind = "music", name, sub, stat, track, start = 1 }) {
  return el("ol", { class: thumb ? "list" : "list plain" }, items.map((item, i) =>
    el("li", { style: `--i: ${i}`, "data-track": track?.(item) },
      el("span", { class: "rank" }, String(i + start)),
      thumb && (track ? playableThumb(track(item), thumb(item), name(item)) : image(thumb(item), name(item), kind, "cover thumb")),
      el("div", { class: "text" }, el("div", { class: "name" }, name(item)), sub && el("div", { class: "sub" }, sub(item))),
      el("span", { class: "stat" }, stat(item)),
    )
  ));
}

function barChart(values, labels, names) {
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  return el("div", { class: "bars", role: "img", "aria-label": names.map((n, i) => `${n}: ${count(values[i], "minute")}`).join(", ") },
    values.map((v, i) => el("div", {}, el("i", { class: i === peak ? "peak" : "", style: `height: ${(v / max) * 100}%; --i: ${i}` }), el("small", {}, labels[i]))),
  );
}

function delta(now, before, unit) {
  if (!before) return null;
  const change = Math.round(((now - before) / before) * 100);
  if (change === 0) return el("span", {}, `Same as last year (${fmt(before)} ${unit})`);
  return el("span", { class: `delta ${change > 0 ? "up" : "down"}` }, `${change > 0 ? "+" : ""}${change}% vs last year (${fmt(before)} ${unit})`);
}

const monthName = (m) => new Date(2000, m).toLocaleString(undefined, { month: "long" });
const hourName = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });

function timeOfDay(hour) {
  if (hour < 5) return "a night owl";
  if (hour < 12) return "an early riser";
  if (hour < 17) return "an afternoon listener";
  if (hour < 21) return "an evening listener";
  return "a late-night listener";
}

function tile(value, label) {
  return el("div", { class: "tile" }, el("b", {}, value), el("span", {}, label));
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// --- top song quiz: guess before the reveal
function quizSlide(tracks) {
  if (tracks.length < 4) return null;
  const answer = tracks[0];
  const options = shuffle([answer, ...shuffle(tracks.slice(1)).slice(0, 3)]);
  let picked = null;
  return {
    locked: () => picked === null,
    forwardOnly: true,
    content: () => {
      const result = el("p", { "aria-live": "polite" });
      const reveal = () => {
        const right = picked === answer;
        for (const b of buttons) b.setAttribute("aria-disabled", "true");
        const chosen = buttons[options.indexOf(picked)];
        chosen.classList.add(right ? "correct" : "wrong");
        chosen.append(right ? " ✓" : " ✗");
        result.textContent = right ? "You know yourself well. Tap to continue." : "Not quite! Tap to find out.";
      };
      const buttons = options.map((track) => el("button", { class: "button secondary", onclick: (e) => {
        if (picked) return;
        e.stopPropagation();
        picked = track;
        reveal();
      } }, `${track.Name} · ${track.Artist}`));
      if (picked) reveal();
      return [
        el("p", { class: "kicker" }, "Before we reveal it…"),
        el("h1", {}, "Can you guess your #1 song?"),
        el("div", { class: "quiz" }, buttons),
        result,
      ];
    },
  };
}

// --- save the top songs as a Jellyfin playlist, through Jellyfin's own API
function playlistButton(report, saved) {
  if (report.PlaylistTrackIds.length === 0) return null;
  const link = () => el("a", { class: "button secondary", href: `${server}/web/#/details?id=${saved.id}` }, "Open your playlist");
  if (saved.id) return link();
  const button = el("button", { class: "button secondary", onclick: async () => {
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const created = await api("Playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ Name: `Jellywind ${report.Year}`, Ids: report.PlaylistTrackIds, UserId: user.Id, MediaType: "Audio", IsPublic: false }),
      });
      saved.id = created.Id;
      button.replaceWith(link());
    } catch (err) {
      button.disabled = false;
      button.textContent = "Couldn't save, try again";
      console.error(err);
    }
  } }, `Save top ${report.PlaylistTrackIds.length} as a playlist`);
  return button;
}

// --- shareable summary image, drawn with the active theme's colors
async function shareImage(report) {
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  const font = css.fontFamily;
  const canvas = el("canvas", { width: 1080, height: 1920 });
  const ctx = canvas.getContext("2d");
  const t = report.Totals;

  ctx.fillStyle = color("--bg");
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = color("--appbar");
  ctx.fillRect(0, 0, 1080, 12);

  const text = (value, x, y, size, weight, fill, maxWidth = 920) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = fill;
    let s = String(value);
    while (ctx.measureText(s).width > maxWidth && s.length > 1) s = s.slice(0, -2) + "…";
    ctx.fillText(s, x, y);
    return ctx.measureText(s).width;
  };

  text(`${report.UserName}'s`, 80, 200, 48, 400, color("--text-2"));
  text(`${report.Year} in music`, 80, 290, 96, 700, color("--primary"));

  const stats = [[t.Minutes, "minutes"], [t.Plays, "plays"], [t.Tracks, "songs"], [t.Artists, "artists"]];
  stats.forEach(([value, label], i) => {
    const x = 80 + (i % 2) * 470;
    const y = 380 + Math.floor(i / 2) * 210;
    ctx.fillStyle = color("--surface");
    ctx.fillRect(x, y, 450, 180);
    text(fmt(value), x + 36, y + 100, 72, 700, color("--text"), 380);
    text(label, x + 36, y + 150, 36, 400, color("--text-2"));
  });

  const list = (heading, items, y) => {
    text(heading, 80, y, 44, 700, color("--text"));
    items.slice(0, 5).forEach((item, i) => {
      text(`${i + 1}`, 80, y + 80 + i * 70, 40, 400, color("--text-2"));
      text(item, 140, y + 80 + i * 70, 40, 400, color("--text"), 860);
    });
  };
  list("Top songs", report.TopTracks.map((x) => `${x.Name} · ${x.Artist}`), 900);
  list("Top artists", report.TopArtists.map((x) => x.Name), 1360);
  if (!hideServerAddress) text(server.replace(/^https?:\/\//, ""), 80, 1790, 34, 400, color("--text"));
  const brand = text("Jellywind", 80, 1850, 32, 700, color("--primary"));
  text(`· ${REPO}`, 80 + brand + 14, 1850, 32, 400, color("--text-2"), 920 - brand - 14);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  const file = new File([blob], `jellywind-${report.Year}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `My ${report.Year} in music` });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  const link = el("a", { href: URL.createObjectURL(blob), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// --- slides

function buildSlides(r) {
  const t = r.Totals;
  const prev = r.PreviousYear;
  const d = r.Discovery;
  const topTrack = r.TopTracks[0];
  const topArtist = r.TopArtists[0];
  const peakMonth = r.Months.indexOf(Math.max(...r.Months));
  const peakHour = r.Hours.indexOf(Math.max(...r.Hours));
  const minutes = (n) => `${fmt(n)} min`;
  const highlights = r.MonthlyHighlights.filter((m) => m.TopTrack);
  const saved = {};
  const apps = r.TopClients ?? [];
  const share = (c) => `${Math.round((c.Minutes / Math.max(t.Minutes, 1)) * 100)}%`;
  const slide = (build, track) => ({ content: build, track });
  const artistTrack = (name) => r.TopTracks.find((x) => x.Artist.split(", ").includes(name))?.Id;
  const songs = { thumb: (x) => itemImage(x.AlbumId), name: (x) => x.Name, sub: (x) => x.Artist, track: (x) => x.Id };

  return [
    slide(() => [
      el("p", { class: "kicker" }, `${r.UserName}, this was your`),
      el("h1", { class: "big accent" }, String(r.Year)),
      el("p", { class: "muted" }, "in music."),
    ]),
    slide(() => [
      el("p", { class: "kicker" }, "You listened for"),
      el("p", { class: "big" }, countUp(t.Minutes)),
      el("h2", {}, "minutes"),
      el("p", { class: "muted" }, `That's ${count(Math.round(t.Minutes / 60), "hour")} across ${count(t.Plays, "play")}.`),
      delta(t.Minutes, prev?.Minutes, "min"),
    ]),
    slide(() => [
      el("p", { class: "kicker" }, "Music filled"),
      el("p", { class: "big" }, countUp(t.Days)),
      el("h2", {}, "days of your year"),
      t.LongestStreak > 1 && el("p", {}, `Your longest streak: ${count(t.LongestStreak, "day")} in a row.`),
      r.BusiestDay && el("p", { class: "muted" }, `Biggest day: ${new Date(r.BusiestDay.Date + "T12:00").toLocaleDateString(undefined, { month: "long", day: "numeric" })}, with ${minutes(r.BusiestDay.Minutes)}.`),
    ]),
    Math.max(...r.Months) > 0 && slide(() => [
      el("p", { class: "kicker" }, "Your busiest month was"),
      el("h1", {}, monthName(peakMonth)),
      barChart(r.Months, MONTHS.map((m) => m[0]), MONTHS.map((_, m) => monthName(m))),
    ]),
    highlights.length > 1 && slide(() => [
      el("h2", {}, "Month by month"),
      el("div", { class: "months" }, highlights.map((m, i) =>
        el("div", { class: "tile", style: `--i: ${i}` },
          el("b", {}, MONTHS[m.Month - 1]),
          el("div", {}, m.TopTrack.Name),
          el("div", { class: "muted" }, m.TopArtist ?? m.TopTrack.Artist),
        ))),
    ]),
    Math.max(...r.Hours) > 0 && slide(() => [
      el("p", { class: "kicker" }, "Judging by the clock, you're"),
      el("h1", {}, timeOfDay(peakHour)),
      el("p", { class: "muted" }, `Most of your listening happened around ${hourName(peakHour)}.`),
      barChart(r.Hours, r.Hours.map((_, h) => (h % 6 === 0 ? String(h) : "")), r.Hours.map((_, h) => hourName(h))),
    ]),
    apps[0]?.Minutes > 0 && slide(() => [
      el("p", { class: "kicker" }, "Your go-to app was"),
      el("h1", {}, apps[0].Name),
      el("p", { class: "muted" }, apps.length === 1 ? "Every minute of your listening went through it." : `${share(apps[0])} of your listening went through it.`),
      apps.length > 1 && rankedList(apps, { name: (c) => c.Name, sub: (c) => count(c.Plays, "play"), stat: (c) => share(c) }),
    ]),
    quizSlide(r.TopTracks),
    topTrack && slide(() => [
      el("p", { class: "kicker" }, "Your song of the year"),
      el("div", { class: "reveal", "data-track": topTrack.Id }, image(itemImage(topTrack.AlbumId), topTrack.Name), equalizer()),
      el("h1", {}, topTrack.Name),
      el("p", { class: "muted" }, topTrack.Artist),
      el("p", {}, `${count(topTrack.Plays, "play")} · ${minutes(topTrack.Minutes)}`),
    ], topTrack.Id),
    r.TopTracks.length > 1 && slide(() => [
      el("h2", {}, "Your top songs"),
      rankedList(r.TopTracks, { ...songs, stat: (x) => count(x.Plays, "play") }),
      el("p", { class: "muted" }, "Tap a cover to hear it."),
      delta(t.Tracks, prev?.Tracks, "songs"),
    ], topTrack?.Id),
    topArtist && slide(() => [
      backdrop(artistBackdrop(topArtist.Name)),
      el("p", { class: "kicker" }, "Your artist of the year"),
      image(artistImage(topArtist.Name), topArtist.Name, "person"),
      el("h1", {}, topArtist.Name),
      el("p", {}, `${minutes(topArtist.Minutes)} over ${count(topArtist.Plays, "play")}`),
    ], artistTrack(topArtist.Name)),
    r.TopArtists.length > 1 && slide(() => [
      el("h2", {}, "Your top artists"),
      rankedList(r.TopArtists, { thumb: (x) => artistImage(x.Name), kind: "person", name: (x) => x.Name, stat: (x) => minutes(x.Minutes) }),
      el("p", { class: "muted" }, `${count(t.Artists, "artist")} in total.`),
      delta(t.Artists, prev?.Artists, "artists"),
    ], topArtist && artistTrack(topArtist.Name)),
    d.NewArtists > 0 && slide(() => [
      el("p", { class: "kicker" }, "Fresh ears"),
      el("p", { class: "big accent" }, countUp(d.NewArtists)),
      el("h2", {}, d.NewArtists === 1 ? "new artist discovered" : "new artists discovered"),
      rankedList(d.TopNewArtists, { thumb: (x) => artistImage(x.Name), kind: "person", name: (x) => x.Name, stat: (x) => minutes(x.Minutes) }),
    ]),
    (d.Comebacks.length > 0 || d.Loyal.length > 0) && slide(() => [
      d.Comebacks.length > 0 && el("h2", {}, "Welcome back"),
      d.Comebacks.length > 0 && el("p", { class: "muted" }, "Artists you returned to after skipping last year entirely."),
      d.Comebacks.length > 0 && rankedList(d.Comebacks, { thumb: (x) => artistImage(x.Name), kind: "person", name: (x) => x.Name, stat: (x) => minutes(x.Minutes) }),
      d.Loyal.length > 0 && el("h2", {}, "Still on repeat"),
      d.Loyal.length > 0 && el("p", { class: "muted" }, "In your top 10 last year and this year."),
      d.Loyal.length > 0 && el("div", { class: "chips" }, d.Loyal.map((name) => el("span", { class: "chip" }, name))),
    ]),
    r.TopAlbums.length > 0 && slide(() => [
      el("h2", {}, "Albums on repeat"),
      rankedList(r.TopAlbums.slice(0, 5), { thumb: (x) => itemImage(x.Id), kind: "album", name: (x) => x.Name, sub: (x) => x.Artist, stat: (x) => minutes(x.Minutes) }),
    ]),
    r.TopGenres.length > 0 && slide(() => [
      el("p", { class: "kicker" }, "Your sound was mostly"),
      el("h1", { class: "accent" }, r.TopGenres[0].Name),
      r.TopGenres.length > 1 && rankedList(r.TopGenres.slice(1, 6), { name: (x) => x.Name, stat: (x) => minutes(x.Minutes), start: 2 }),
    ]),
    r.MostSkipped.length > 0 && slide(() => [
      el("p", { class: "kicker" }, "Not feeling these"),
      el("h2", {}, "Your most skipped songs"),
      rankedList(r.MostSkipped, { ...songs, stat: (x) => count(x.Skips, "skip") }),
    ]),
    r.ForgottenFavorites.length > 0 && slide(() => [
      el("p", { class: "kicker" }, "Remember these?"),
      el("h2", {}, "Favorites you didn't play this year"),
      rankedList(r.ForgottenFavorites, { ...songs, stat: () => "♥" }),
    ], r.ForgottenFavorites[0]?.Id),
    slide(() => [
      el("p", { class: "kicker" }, `${r.UserName}'s`),
      el("h1", { class: "accent" }, `${r.Year} in music`),
      el("div", { class: "grid" },
        tile(countUp(t.Minutes), "minutes"),
        tile(countUp(t.Plays), "plays"),
        tile(countUp(t.Tracks), "songs"),
        tile(countUp(t.Artists), "artists"),
      ),
      topTrack && el("p", {}, "Top song: ", el("b", {}, topTrack.Name)),
      topArtist && el("p", {}, "Top artist: ", el("b", {}, topArtist.Name)),
      el("div", { class: "actions" },
        !viewing && playlistButton(r, saved),
        el("button", { class: "button secondary", onclick: () => shareImage(r) }, "Save as image"),
      ),
      el("div", { class: "actions" }, el("button", { class: "button", onclick: restart }, "Look back at another year")),
    ], topTrack?.Id),
  ];
}

restart();
