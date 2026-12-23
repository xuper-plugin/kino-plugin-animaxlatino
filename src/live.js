// Canales de TV en vivo de animaxlatino.ai.studio. Dos tipos:
//  - externos: un HLS en un CDN cualquiera; se reproduce por el proxy del sitio (/api/hls-proxy), que ya
//    le pone las cabeceras que el CDN pide. Sus segmentos viven en el CDN -> el manifiesto necesita
//    "liveStreamHosts": "any".
//  - Animax 24/7 (isAnimaxChannel): un episodio del catálogo programado por reloj; su stream actual sale
//    de /api/animax-tv/now, ya proxied en el sitio, y arranca donde va el reloj del servidor (startAtMs).
import { makeRequester, UA } from "./util/http.js";

const ANIMAX = "https://animaxlatino.ai.studio";
const CH_TTL = 5 * 60 * 1000;
let chCache = null, chAt = 0;
// El sitio marca todos sus canales `verified: true`, también los caídos: un canal cuyo proxy responde 404
// (el origen ya no existe) se oculta un rato. Solo en memoria: vuelve cuando el plugin se recarga.
const DEAD_TTL = 30 * 60 * 1000;
const deadUntil = new Map();
const isDead = (id) => (deadUntil.get(id) || 0) > Date.now();

const abs = (u) => (/^https?:\/\//.test(u) ? u : ANIMAX + u);
const hlsMime = (u) => (/\.mp4(\?|$)/i.test(u) || /\/api\/stream\?/.test(u) ? "video/mp4" : "application/x-mpegURL");
const logoUrl = (c) => {
  const l = String(c.logo || "");
  if (/^https:\/\//.test(l)) return l;
  if (l.startsWith("/")) return ANIMAX + l;
  return undefined;
};
const catSlug = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "otros";
// El orden de las categorías del propio sitio.
const CAT_ORDER = ["Anime 24/7", "Doramas 24/7", "Caricaturas & Clásicos", "Comedia Animada", "Infantil & Juvenil"];

/**
 * Los canales del sitio, en caché, ya sin los marcados caídos (`verified: false` o un 404 nuestro).
 * [stale]: vale una caché vencida (resolve: la lista a veces tarda más que los 20 s de resolve).
 */
export async function fetchChannels({ stale = false } = {}) {
  if (!chCache || (!stale && Date.now() - chAt >= CH_TTL)) {
    const r = await kino.fetch(ANIMAX + "/api/tv-channels", { headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) throw kino.error("unavailable", "tv-channels " + r.status);
    const d = await r.json();
    chCache = (d.channels || []).filter((c) => c && c.id && c.verified !== false);
    chAt = Date.now();
  }
  return chCache.filter((c) => !isDead(c.id));
}

/**
 * Cómo está el manifiesto del canal en el proxy del sitio: "ok", "gone" (404/410: el origen ya no existe) o
 * "bad" (5xx, sin respuesta, no es HLS). El proxy falla seguido con 502 sueltos; el requester reintenta una vez.
 * shortcut: solo mira el manifiesto, no un segmento; un canal cuyo proxy da la lista pero no los segmentos
 * (~3 % de los canales) sigue fallando. Mejorar si Kino llega a aceptar `alternatives` en canales en vivo.
 */
async function proxyState(url) {
  try {
    const r = await makeRequester(kino, { budget: 2, maxMs: 6000 })(url);
    if (r.status === 404 || r.status === 410) return "gone";
    return r.ok && String(await r.text()).includes("#EXTM3U") ? "ok" : "bad";
  } catch (_) {
    return "bad";
  }
}

/** Las categorías para la pestaña En vivo de Kino, en el orden del sitio. */
export async function liveCategories() {
  const list = await fetchChannels();
  const present = [...new Set(list.map((c) => c.category).filter(Boolean))];
  const ordered = [...CAT_ORDER.filter((c) => present.includes(c)), ...present.filter((c) => !CAT_ORDER.includes(c))];
  return ordered.map((name) => ({ id: catSlug(name), title: name }));
}

/** Los canales de una categoría (o todos). El `ref` va a resolve("live:"+id). */
export async function liveChannels({ categoryId } = {}) {
  const list = await fetchChannels();
  const inCat = categoryId ? list.filter((c) => catSlug(c.category) === categoryId) : list;
  return inCat.map((c, i) => {
    const logo = logoUrl(c);
    return { id: c.id, title: String(c.name || c.id).slice(0, 120), ref: "live:" + c.id, number: i + 1, ...(logo ? { logo } : {}) };
  });
}

/** Lo que la pantalla del plugin necesita de cada canal (id, nombre, categoría, logo). */
export async function liveScreenChannels() {
  const list = await fetchChannels();
  return list.map((c) => ({ id: c.id, title: String(c.name || c.id).slice(0, 120), category: c.category || "Canales", logo: logoUrl(c), animax: !!c.isAnimaxChannel }));
}

/** La programación de los canales Animax: Map(id -> [{ start, end, title }]). Sin respuesta, un Map vacío: es solo informativa. */
export async function fetchGuide() {
  try {
    const r = await kino.fetch(ANIMAX + "/api/animax-tv/schedule?all=1&hours=6", { headers: { Accept: "application/json", "User-Agent": UA } });
    const d = r.ok ? await r.json() : {};
    const skew = (Number(d.serverTimeMs) || Date.now()) - Date.now(); // el aparato puede tener mal la hora
    return new Map((d.schedules || []).map((s) => [s.channelId, (s.items || []).map((i) => ({ start: i.startsAtMs - skew, end: i.endsAtMs - skew, title: String(i.itemTitle || i.showTitle || "").slice(0, 120) }))]));
  } catch (_) { return new Map(); }
}

/**
 * Sincronía por reloj: el episodio es un VOD; arranca donde va el reloj del servidor. Solo en un Kino con el campo
 * (apiVersion efectivo 37); Kino re-resuelve en cada corte, así que se re-sincroniza solo.
 */
function animaxStream(url, offsetSeconds) {
  const out = { url: abs(url), mime: hlsMime(url) };
  const ms = Math.min(86400000, Math.round(Number(offsetSeconds) * 1000));
  if (typeof kino.pluginApiVersion === "number" && kino.pluginApiVersion >= 37 && ms > 0) out.startAtMs = ms;
  return out;
}

const END_MARGIN_MS = 15000; // con menos que esto por delante se pasa ya al programa siguiente

/** Resuelve el stream de un canal (ref "live:<id>"): externo por el proxy del sitio, Animax por /now. */
export async function resolveLive(id) {
  const list = await fetchChannels({ stale: true });
  const c = list.find((x) => x.id === id);
  if (!c) throw kino.error("not_found", "no such channel");
  if (c.isAnimaxChannel) {
    const r = await kino.fetch(ANIMAX + "/api/animax-tv/now?channel=" + encodeURIComponent(id), { headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) throw kino.error("unavailable", "now " + r.status);
    const d = await r.json();
    if (d.nextPlaybackStreamUrl && d.endsAtMs - d.serverTimeMs < END_MARGIN_MS) return animaxStream(d.nextPlaybackStreamUrl, d.nextPlaybackStartOffsetSeconds);
    const url = d.streamUrl || (Array.isArray(d.fallbackStreams) && d.fallbackStreams[0] && d.fallbackStreams[0].url);
    if (!url) throw kino.error("not_found", "no live stream");
    return animaxStream(url, d.startOffsetSeconds);
  }
  const proxied = c.proxyUrl && abs(c.proxyUrl);
  const direct = c.streamUrl && abs(c.streamUrl);
  if (!proxied && !direct) throw kino.error("not_found", "no stream");
  const pick = (u) => ({ url: u, mime: hlsMime(u) });
  // Primero el proxy (le pone al CDN las cabeceras que pide: funciona en más canales); si el proxy falla,
  // el origen directo (liveStreamHosts "any" deja reproducirlo). El plugin no puede probar el origen: no es
  // un host declarado para kino.fetch.
  if (!proxied || hlsMime(proxied) === "video/mp4") return pick(proxied || direct);
  const st = await proxyState(proxied);
  if (st === "ok") return pick(proxied);
  if (st === "gone") {
    deadUntil.set(id, Date.now() + DEAD_TTL);
    throw kino.error("not_found", "channel is down");
  }
  return pick(direct || proxied);
}
