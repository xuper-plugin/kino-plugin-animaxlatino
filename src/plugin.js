// Animax Latino para Kino. El catálogo (inicio, búsqueda, géneros) viene de la API REST de
// animaxlatino.ai.studio; los episodios y el video se leen de latanime.org (mismo backend) con los
// extractores de kino-plugin-latanime. La pantalla usa el diseño estándar de xuper-plugin (std/),
// el mismo que MegaVideo: barra fusionada con la marca, slider, pestañas y búsqueda de Kino.

import { extractorFor } from "./extractors/index.js";
import { makeRequester, requestPool, UA } from "./util/http.js";
import { SITE, parseAnime, parsePlayers, seriesOfEpisode } from "./site.js";
import { navSection, isSection } from "./ui/shell.js";
import { sectionView, menuView, settingsView } from "./ui/cine.js";
import { liveView } from "./ui/live.js";
import { isSupporter, enter, paywallView, KOFI, CAFECITO } from "./paywall.js";
import { rankServers } from "./rank.js";
import { liveCategories, liveChannels, liveScreenChannels, fetchGuide, resolveLive } from "./live.js";
import { t } from "./i18n.js";
import { tgOpen, tgPlainHome, tgDecorate, tgHandle } from "./telegram.js";

const ANIMAX = "https://animaxlatino.ai.studio";
const MAX_COPIES = 8;
const TRY_AT_ONCE = 3; // servers opened together when an episode is played
const CALL_MS = 16000;

// ---------- catalog: animaxlatino.ai.studio REST API ----------

async function animaxGet(path) {
  const r = await kino.fetch(ANIMAX + path, { headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw kino.error("unavailable", "animax " + r.status, { userMessage: t(kino, "siteDown") });
  return r.json();
}

/** One API anime → the card Kino draws. The slug is both the id and the latanime.org ref. */
function animaxCard(a) {
  // El sitio junta varias películas de una saga en una sola ficha: esa se abre como serie, con sus películas de capítulos.
  const movie = /pel[íi]cula/i.test(a.format || "") && !(Number(a.episodeCount) > 1);
  const c = { id: a.slug, ref: a.slug, title: String(a.title || "").slice(0, 120), kind: movie ? "movie" : "series" };
  if (a.poster) c.poster = a.poster;
  if (a.year) c.year = a.year;
  if (a.synopsis) c.overview = String(a.synopsis).trim().slice(0, 1000);
  if (Array.isArray(a.genres) && a.genres.length) c.genres = a.genres.slice(0, 10);
  return c;
}

// The screen's tabs and the API rows each one shows. The site is ~100% series, so there is no
// server-side movie filter: movies surface through the `q=pelicula` search.
const TABS = [
  { id: "inicio", es: "Inicio", en: "Home", rows: [
    { id: "populares", es: "Populares", en: "Popular", q: "?sort=popular&limit=24" },
    { id: "recientes", es: "Recientes", en: "Recent", q: "?sort=recent&limit=24" },
    { id: "actualizadas", es: "Actualizadas", en: "Updated", q: "?sort=updated&limit=24" },
    { id: "peliculas", es: "Películas", en: "Movies", q: "?q=pelicula&limit=20" },
  ] },
  { id: "series", es: "Series", en: "Series", rows: [
    { id: "series-pop", es: "Series populares", en: "Popular series", q: "?sort=popular&limit=24" },
    { id: "series-rec", es: "Series recientes", en: "Recent series", q: "?sort=recent&limit=24" },
    { id: "series-upd", es: "Actualizadas", en: "Updated", q: "?sort=updated&limit=24" },
  ] },
  { id: "peliculas", es: "Películas", en: "Movies", rows: [
    { id: "movies-all", es: "Todas las películas", en: "All movies", q: "?q=pelicula&limit=40" },
  ] },
  { id: "generos", es: "Géneros", en: "Genres", rows: [
    { id: "g-accion", es: "Acción", en: "Action", q: "?genero=Acci%C3%B3n&limit=20" },
    { id: "g-aventura", es: "Aventura", en: "Adventure", q: "?genero=Aventura&limit=20" },
    { id: "g-comedia", es: "Comedia", en: "Comedy", q: "?genero=Comedia&limit=20" },
    { id: "g-drama", es: "Drama", en: "Drama", q: "?genero=Drama&limit=20" },
    { id: "g-fantasia", es: "Fantasía", en: "Fantasy", q: "?genero=Fantas%C3%ADa&limit=20" },
    { id: "g-romance", es: "Romance", en: "Romance", q: "?genero=Romance&limit=20" },
    { id: "g-shonen", es: "Shonen", en: "Shonen", q: "?genero=Shonen&limit=20" },
    { id: "g-sobrenatural", es: "Sobrenatural", en: "Supernatural", q: "?genero=Sobrenatural&limit=20" },
  ] },
];

async function rowOf(row) {
  try {
    const data = await animaxGet("/api/animes" + row.q);
    const items = (data.items || []).map(animaxCard);
    return items.length ? { id: row.id, title: row.es, titleEn: row.en, ref: row.id, items } : null;
  } catch (_) { return null; }
}

async function pageText(url) {
  const r = await kino.fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" } });
  if (!r.ok) throw kino.error("unavailable", url + " answered " + r.status, { userMessage: t(kino, "siteDown") });
  return r.text();
}

export async function home() {
  const rows = (await Promise.all(TABS[0].rows.map(rowOf))).filter(Boolean);
  if (!rows.length) throw kino.error("unavailable", "no content", { userMessage: t(kino, "siteDown") });
  return rows.map(({ titleEn, ...row }) => row);
}

export async function browse(ref, cursor) {
  const page = Math.max(1, parseInt(cursor, 10) || 1);
  const data = await animaxGet("/api/animes?sort=popular&limit=24&page=" + page);
  const items = (data.items || []).map(animaxCard);
  return { items: items.slice(0, 100), next: (data.totalPages || 1) > page ? String(page + 1) : undefined };
}

export async function search(query) {
  const q = String((query && query.q) || "").trim();
  if (!q) return [];
  try {
    const data = await animaxGet("/api/animes?q=" + encodeURIComponent(q) + "&limit=60");
    return (data.items || []).map(animaxCard).slice(0, 60);
  } catch (_) { return []; }
}

export async function episodes(ref) {
  if (!/^[\w-]{1,160}$/.test(String(ref || ""))) throw kino.error("not_found");
  const info = parseAnime(await pageText(SITE + "/anime/" + ref));
  if (!info) throw kino.error("not_found", "no such anime");
  const list = info.episodes.map((e) => ({ season: 1, number: Math.min(99999, Math.max(1, Math.floor(e.number))), ref: e.ref, title: e.title, ...(e.still ? { still: e.still } : {}) }));
  list.sort((a, b) => a.number - b.number);
  return {
    series: { title: info.title, overview: info.overview, poster: info.poster, backdrop: info.backdrop, genres: info.genres },
    episodes: list,
  };
}

// ---------- servers (latanime.org embeds) ----------

const PREFER = ["streamwish", "vidhide", "mp4upload", "mixdrop", "uqload", "hexload", "okru", "voe", "byse", "streamtape", "dood", "savefiles"];
const understood = (link) => extractorFor(link) !== null;
function rankOf(name) {
  const i = PREFER.indexOf(name);
  return i < 0 ? PREFER.length : i;
}
export function serversOf(html, preferred = "") {
  const list = parsePlayers(html).filter((p) => understood(p.link)).map((p, n) => ({ ...p, n, kind: extractorFor(p.link).name }));
  const rank = (k) => (k === preferred ? -1 : rankOf(k));
  return list.sort((a, b) => rank(a.kind) - rank(b.kind) || a.n - b.n).slice(0, MAX_COPIES);
}
const labelOf = (s) => (s.name + " · " + hostName(s.link)).slice(0, 48);
function hostName(link) { try { return new URL(link).hostname.replace(/^www\./, ""); } catch (_) { return "servidor"; } }

/** La página de video de [slug]; el `ref` de una película es su ficha, que no tiene: entonces la de su primer video. */
async function videoPage(slug) {
  try { return await pageText(SITE + "/ver/" + slug); } catch (e) {
    if (/-(?:episodio|capitulo)-\d/.test(slug)) throw e;
    const info = parseAnime(await pageText(SITE + "/anime/" + slug));
    if (!info || !info.episodes.length) throw e;
    return pageText(SITE + "/ver/" + info.episodes.reduce((a, b) => (b.number < a.number ? b : a)).ref);
  }
}

// Canales en vivo (capacidad "channels"): la pestaña En vivo nativa de Kino.
export { liveCategories, liveChannels };

export async function resolve(ref) {
  const r = String(ref || "");
  if (r.startsWith("live:")) return resolveLive(r.slice(5));
  const [slug, pick] = r.split("|");
  if (!/^[\w-]{1,160}$/.test(slug)) throw kino.error("not_found");
  let preferred = "";
  try { preferred = String(kino.config.get("server") || ""); } catch (_) { /* usual order */ }
  const base = serversOf(await videoPage(slug), preferred === "auto" ? "" : preferred);
  // Reordena por el puntaje del kino-resolver (si está instalado) y descarta waaw/netu/hqq; sin
  // resolver conserva el orden propio (PREFER). Nunca falla la reproducción.
  let servers = base;
  try { servers = await rankServers(kino, base, (s) => s.link); } catch (_) { servers = base; }
  if (!servers.length) throw kino.error("not_found", "no servers", { userMessage: t(kino, "noServer") });
  const pool = requestPool(54);
  const deadline = Date.now() + CALL_MS;
  const open = (s) => extractorFor(s.link).extract(s.link, makeRequester(kino, { budget: 6, deadline, pools: [pool], maxMs: 8000 }), kino).catch(() => null);

  if (pick !== undefined) {
    const s = servers.find((x) => String(x.n) === pick);
    const stream = s && (await open(s));
    if (!stream) throw kino.error("not_found", "that server did not open");
    return { ...stream, label: labelOf(s) };
  }

  const opened = new Array(servers.length).fill(null);
  let at = -1;
  for (let from = 0; from < servers.length && at < 0 && Date.now() < deadline - 1500; from += TRY_AT_ONCE) {
    const got = await Promise.all(servers.slice(from, from + TRY_AT_ONCE).map(open));
    got.forEach((g, i) => { opened[from + i] = g; });
    at = opened.findIndex(Boolean);
  }
  if (at < 0) throw kino.error("not_found", "no server opened", { userMessage: t(kino, "noServer") });
  const first = servers[at];
  const alternatives = servers.filter((s) => s !== first).map((s) => {
    const i = servers.indexOf(s);
    return opened[i] ? { ...opened[i], label: labelOf(s) } : { label: labelOf(s), ref: slug + "|" + s.n };
  }).slice(0, MAX_COPIES - 1);
  const out = { ...opened[at], label: labelOf(first), alternatives };
  try { notePlayed(seriesOfEpisode(slug)); } catch (_) { /* never fails a play */ }
  return out;
}

// ---------- the browse screen (std, same design as MegaVideo) ----------

const SLIDE_DETAILS = 5; // títulos del hero cuya página se lee para darle un backdrop ancho

/** La página de una sección: sus filas de la API, en paralelo; el inicio enriquece el hero con backdrops. */
async function loadTab(tabId) {
  const tab = TABS.find((x) => x.id === tabId);
  if (!tab) return { rows: [] };
  const rows = (await Promise.all(tab.rows.map(rowOf))).filter(Boolean);
  if (rows.length && tabId === "inicio") {
    const head = rows[0].items.slice(0, SLIDE_DETAILS);
    const details = await Promise.all(head.map(async (it) => {
      try { return parseAnime(await pageText(SITE + "/anime/" + it.ref)); } catch (_) { return null; }
    }));
    head.forEach((it, i) => { const d = details[i]; if (d) { if (d.backdrop) it.backdrop = d.backdrop; if (!it.overview && d.overview) it.overview = d.overview; } });
  }
  return { rows };
}

/** A title as TMDB knows it: without the language the site adds, the season, the part or the word "Película". */
export function metaTitle(title) {
  return String(title || "")
    .replace(/\s+(?:latino|castellano|subtitulado|japon[eé]s|sub espa[nñ]ol)\s*$/i, "")
    .replace(/\s+\((?:\d{4}|latino|castellano)\)\s*$/i, "")
    .replace(/\s+(?:S\d+|temporada\s*\d+|\d+(?:st|nd|rd|th)\s+season)\s*$/i, "")
    .replace(/\s*[:\-–]?\s*(?:la\s+)?pel[ií]culas?\s*$/i, "")
    .replace(/\s+(?:latino|castellano|subtitulado|japon[eé]s)\s*$/i, "")
    .replace(/[\s,:;\-–]+$/, "")
    .trim();
}

export const metaType = (title) => (/pel[ií]culas?/i.test(String(title || "")) ? "movie" : "series");

// ---------- the Cine screen (same look as MegaVideo) ----------
// A pure view from state + an in-memory cache of each section's rows; a timer (tick) loads the active
// section the first time it is shown, one section per plugin call (no prefetch).

const SECTION_IDS = ["inicio", "envivo", "series", "peliculas", "generos"];
const sectionData = new Map(); // section -> { rows }
const DEFAULT_SECTION = "inicio";
const GUIDE_MS = 600000;

const sectionOf = (state) => (isSection(state && state.section) ? state.section : DEFAULT_SECTION);
const notePlayed = () => { /* animaxlatino no lleva historial local */ };

export async function screen(arg) {
  await null;
  const ctx = arg && typeof arg === "object" ? arg : {};
  const state = ctx.state || {};
  const settings = ctx.route && ctx.route.name === "settings";
  // La bienvenida (apoyo voluntario) se muestra una vez, antes del catálogo; "Ingresar" la recuerda.
  if (!settings && !isSupporter()) return paywallView(ctx);
  if (settings) return settingsView(ctx);
  const section = sectionOf(state);
  if (section === "menu") return menuView(ctx);
  const data = sectionData.get(section) || null;
  const pending = Array.isArray(state.pending) && state.pending.length > 0 && !data;
  const failed = !!(state.failed && state.failed[section]) && !data;
  const root = {
    ...(pending ? { every: { ms: 1200, event: "tick" } } : section === "envivo" && data ? { every: { ms: 60000, event: "guideTick" } } : {}),
    ...(section === DEFAULT_SECTION ? {} : { onBack: "nav." + DEFAULT_SECTION }),
  };
  if (section === "envivo") return liveView(ctx, data, { section, root, failed, state });
  const drawn = sectionView(ctx, data, { section, root, failed });
  // Telegram (owner's switch, src/telegram.js): floating button and welcome pop-up on the home section only
  return section === DEFAULT_SECTION ? tgDecorate(drawn, ctx) : drawn;
}

async function loadSection(section) {
  if (sectionData.has(section)) return true;
  try {
    if (section === "envivo") {
      const [channels, guide] = await Promise.all([liveScreenChannels(), fetchGuide()]);
      if (channels && channels.length) { sectionData.set(section, { channels, guide, guideAt: Date.now() }); return true; }
      return false;
    }
    const page = await loadTab(section);
    if (page && page.rows && page.rows.length) { sectionData.set(section, page); return true; }
    return false;
  } catch (_) { return false; }
}

export async function screenEvent(ev) {
  const e = ev && typeof ev === "object" ? ev : {};
  const name = e.name != null ? e.name : e.event;
  const state = e.state || {};
  const nav = navSection(name);
  if (nav) {
    if (nav === "menu") return { state: { section: "menu" } };
    const pending = sectionData.has(nav) ? [] : [nav];
    return { state: { section: nav, pending, failed: null } };
  }
  switch (name) {
    case "pwKofi":
    case "pwCafecito": // apoyo voluntario: el enlace se abre por la hoja de enlaces de Kino
      return { go: { url: { href: name === "pwKofi" ? KOFI : CAFECITO, title: "Animax Latino" } } };
    case "pwEnter": // sin pago: la bienvenida es solo una invitación
      if (!isSupporter()) enter();
      return screenEvent({ ...e, name: "open", tgAfterPaywall: true }); // the Telegram welcome waits for a later opening
    case "tgJoin": // the Telegram welcome's picture or Join
      return tgHandle(e);
    case "close_screen":
      return { go: { close: true } };
    case "pickLive": { // cambiar de canal: el re-render le da al nodo `video` un source nuevo
      const id = String(e.arg || "");
      return { state: { section: "envivo", channel: id } };
    }
    case "liveCat": {
      const v = e.value != null ? e.value : e.arg;
      const cat = Array.isArray(v) ? v[0] : v;
      return cat ? { state: { liveCat: String(cat), livePage: 0 } } : null; // tocar el chip elegido lo suelta: sigue la misma
    }
    case "livePage":
      return { state: { livePage: Number(e.arg) || 0 } };
    case "guideTick": { // redibuja "Ahora"; la programación se baja otra vez cada 10 min
      const live = sectionData.get("envivo");
      if (live && Date.now() - live.guideAt > GUIDE_MS) {
        const guide = await fetchGuide();
        live.guideAt = Date.now();
        if (guide.size) live.guide = guide;
      }
      return { state: { guideTick: Date.now() } };
    }
    case "open": {
      const section = sectionOf(state);
      const opened = { state: { section, pending: sectionData.has(section) ? [] : [section], failed: null } };
      // no switch read behind the paywall; the welcome only over the drawn home, on a plain opening, never in the one that passed the paywall
      if (!isSupporter()) return opened;
      return tgOpen(opened, e, { id: "animaxlatino", allowWelcome: !e.tgAfterPaywall && tgPlainHome(e) });
    }
    case "tick": {
      const pending = Array.isArray(state.pending) ? state.pending : [];
      if (!pending.length) return null;
      const [next, ...rest] = pending;
      const ok = SECTION_IDS.includes(next) ? await loadSection(next) : true;
      const failed = { ...(state.failed || {}) };
      if (ok) delete failed[next]; else failed[next] = true;
      return { state: { pending: rest, failed } };
    }
    case "retry": {
      const section = sectionOf(state);
      sectionData.delete(section);
      return { state: { pending: [section], failed: null } };
    }
    case "openSettings":
      return { route: { push: "settings" }, state: { fromScreen: true } };
    case "back":
      if (e.route && e.route.name === "settings" && !state.fromScreen) return { close: true };
      return { route: { pop: true }, state: { fromScreen: false } };
    default:
      return null;
  }
}

export { TABS, notePlayed };
