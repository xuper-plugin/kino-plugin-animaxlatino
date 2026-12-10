// Canales de TV en vivo de animaxlatino.ai.studio. Dos tipos:
//  - externos: un HLS en un CDN cualquiera; se reproduce por el proxy del sitio (/api/hls-proxy), que ya
//    le pone las cabeceras que el CDN pide. Sus segmentos viven en el CDN -> el manifiesto necesita
//    "liveStreamHosts": "any".
//  - Animax 24/7 (isAnimaxChannel): un episodio del catálogo programado por reloj; su stream actual sale
//    de /api/animax-tv/now, ya proxied en el sitio. (v1: arranca el episodio desde el inicio, sin
//    sincronizar al reloj del servidor; la sincronía fina es un paso futuro con clockLive.)
import { UA } from "./util/http.js";

const ANIMAX = "https://animaxlatino.ai.studio";
const CH_TTL = 5 * 60 * 1000;
let chCache = null, chAt = 0;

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

/** Los canales del sitio, en caché, ya sin los marcados caídos (`verified: false`). */
export async function fetchChannels() {
  if (chCache && Date.now() - chAt < CH_TTL) return chCache;
  const r = await kino.fetch(ANIMAX + "/api/tv-channels", { headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw kino.error("unavailable", "tv-channels " + r.status);
  const d = await r.json();
  const list = (d.channels || []).filter((c) => c && c.id && c.verified !== false);
  chCache = list; chAt = Date.now();
  return list;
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

/** Resuelve el stream de un canal (ref "live:<id>"): externo por el proxy del sitio, Animax por /now. */
export async function resolveLive(id) {
  const list = await fetchChannels();
  const c = list.find((x) => x.id === id);
  if (!c) throw kino.error("not_found", "no such channel");
  if (c.isAnimaxChannel) {
    const r = await kino.fetch(ANIMAX + "/api/animax-tv/now?channel=" + encodeURIComponent(id), { headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) throw kino.error("unavailable", "now " + r.status);
    const d = await r.json();
    const url = d.streamUrl || (Array.isArray(d.fallbackStreams) && d.fallbackStreams[0] && d.fallbackStreams[0].url);
    if (!url) throw kino.error("not_found", "no live stream");
    const out = { url: abs(url), mime: hlsMime(url) };
    // Sincronía por reloj: el episodio es un VOD; arranca donde va el reloj del servidor. Solo en un Kino
    // con el campo (apiVersion efectivo 36); Kino re-resuelve en cada corte, así que se re-sincroniza solo.
    const off = Number(d.startOffsetSeconds);
    if (typeof kino.pluginApiVersion === "number" && kino.pluginApiVersion >= 36 && Number.isFinite(off) && off > 0) {
      out.startAtMs = Math.min(86400000, Math.round(off * 1000));
    }
    return out;
  }
  const url = c.proxyUrl || c.streamUrl;
  if (!url) throw kino.error("not_found", "no stream");
  return { url: abs(url), mime: hlsMime(url) };
}
