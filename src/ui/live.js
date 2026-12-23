// La sección "En Vivo" dentro del plugin: el reproductor de Kino incrustado (nodo `video`, apiVersion 36)
// arriba, y debajo los canales por categoría. Tocar un canal cambia state.channel; el re-render le da al
// mismo nodo `video` (misma `key`) un `source` nuevo y Kino cambia la imagen sin salir de la pantalla.
// En un Kino sin el nodo `video`, no hay incrustado: tocar un canal lo reproduce en el reproductor nativo.
import { caps } from "./caps.js";
import { shell, sp } from "./shell.js";

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
/** Si este Kino sabe dibujar el nodo `video` (apiVersion 36); si no, se cae al reproductor nativo. */
const hasVideoNode = () => !!(typeof kino !== "undefined" && kino.screen && Array.isArray(kino.screen.widgets) && kino.screen.widgets.includes("video"));

/**
 * Si el nodo `video` arranca donde dice `startAtMs`. Sin eso, un canal Animax (un episodio programado por reloj) empezaría
 * desde el principio: se abre en el reproductor completo, que sí lo respeta.
 */
const inlineSyncs = () => !!(typeof kino !== "undefined" && kino.screen && kino.screen.videoStartAtMs === true);
const playGo = (ch) => ({ go: { play: { ref: "live:" + ch.id, kind: "live", title: ch.title } } });
const nowOf = (guide, id) => { const t = Date.now(); return ((guide && guide.get(id)) || []).find((p) => p.start <= t && t < p.end); };

/** En lugar del video: qué pasa ahora en el canal Animax y el botón que lo abre sincronizado. */
const onAirCard = (ch, now) => ({ type: "Card", key: "liveCard", variant: "outlined", children: [{ type: "Column", key: "liveCardIn", padding: 16, gap: 12, crossAxisAlignment: "stretch", children: [
  ...(ch.logo ? [{ type: "Image", key: "liveCardLogo", url: ch.logo, fit: "contain", h: 80, alt: ch.title, altEn: ch.title }] : []),
  ...(now ? [{ type: "Text", key: "liveCardNow", style: "p", textAlign: "center", maxLines: 2, text: "Ahora: " + now.title, textEn: "Now: " + now.title }] : []),
  { type: "ElevatedButton", key: "liveCardGo", icon: "play", ...twin("Ver en vivo", "Watch live", "labelText"), onPressed: playGo(ch) }] }] });

function tile(ch, current, inline, now) {
  const playing = ch.id === current;
  const onTap = inline ? { event: "pickLive", arg: ch.id } : playGo(ch);
  const leading = ch.logo ? { type: "CircleAvatar", key: "av-" + ch.id, image: ch.logo } : { type: "Icon", key: "av-" + ch.id, name: "tv" };
  return { type: "ListTile", key: "lc-" + ch.id, leading, title: ch.title, titleEn: ch.title,
    ...(now ? { subtitle: now.title, subtitleEn: now.title } : playing && inline ? twin("Reproduciendo", "Playing", "subtitle") : {}), ...(playing ? { selected: true } : {}), onTap };
}

const PAGE = 100;

const liveSkeleton = () => ({ type: "Column", key: "liveSkel", gap: 12, children: [
  { type: "Skeleton", key: "liveSkelV", shape: "block", height: 200 },
  ...[1, 2, 3, 4].map((i) => ({ type: "Skeleton", key: "liveSkelR" + i, shape: "line", width: 240 })),
] });

/**
 * La vista de "En Vivo" dentro del shell. `data` es `{ channels }` (normalizados por live.js) o null
 * mientras cargan (esqueleto), o con `failed` el banner de reintento. `state.channel` dice qué canal suena.
 */
export function liveView(ctx, data, { section = "envivo", root = {}, failed = false, state = {} } = {}) {
  const c = caps(ctx);
  const channels = data && Array.isArray(data.channels) ? data.channels : null;
  const hasVideo = hasVideoNode();
  const body = [];
  if (!channels || !channels.length) {
    if (failed) body.push({ type: "MaterialBanner", key: "liveFail", role: "error", ...twin("No pudimos cargar los canales.", "We could not load the channels."), action: { labelText: "Reintentar", labelTextEn: "Retry", onTap: "retry" } });
    else body.push(liveSkeleton());
  } else {
    const current = channels.some((x) => x.id === state.channel) ? state.channel : channels[0].id;
    const cur = channels.find((x) => x.id === current);
    // Un solo nodo video por pantalla, misma key: así Kino conserva la imagen al cambiar de canal.
    const canInline = (ch) => hasVideo && (!ch.animax || inlineSyncs());
    if (cur.animax && !canInline(cur)) body.push(onAirCard(cur, nowOf(data.guide, cur.id)));
    else if (hasVideo) body.push({ type: "video", key: "liveVideo", source: { channel: current }, aspect: "16:9" });
    if (cur) body.push({ type: "Row", key: "liveNow", gap: 8, crossAxisAlignment: "center", children: [
      { type: "Badge", key: "liveTag", text: "EN VIVO", textEn: "LIVE", color: "error" },
      { type: "Text", key: "liveTitle", style: "h4", bold: true, maxLines: 1, text: cur.title, textEn: cur.title }] });
    const cats = [...new Set(channels.map((x) => x.category))];
    // Kino dibuja 600 nodos por pantalla: con todas las categorías juntas, los últimos canales no salían.
    const cat = cats.includes(state.liveCat) ? state.liveCat : cur.category;
    const inCat = channels.filter((x) => x.category === cat);
    const pages = Math.ceil(inCat.length / PAGE), page = Math.min(Math.max(0, Number(state.livePage) || 0), pages - 1);
    const turn = (key, es, en, to) => ({ type: "TextButton", key, ...twin(es, en, "labelText"), onPressed: { event: "livePage", arg: String(to) } });
    body.push({ type: "SingleChildScrollView", key: "liveCatsS", direction: "horizontal", children: [
      { type: "Chips", key: "liveCats", value: cat, onChanged: "liveCat", options: cats.map((x) => ({ value: x, label: x })) }] });
    inCat.slice(page * PAGE, (page + 1) * PAGE).forEach((ch) => body.push(tile(ch, current, canInline(ch), ch.animax && nowOf(data.guide, ch.id))));
    if (pages > 1) body.push({ type: "Row", key: "livePager", gap: 12, mainAxisAlignment: "center", crossAxisAlignment: "center", children: [
      ...(page > 0 ? [turn("livePrev", "Anterior", "Previous", page - 1)] : []),
      { type: "Text", key: "livePageT", style: "caption", color: "muted", ...twin(`Página ${page + 1} de ${pages}`, `Page ${page + 1} of ${pages}`) },
      ...(page + 1 < pages ? [turn("liveNext", "Siguiente", "Next", page + 1)] : [])] });
  }
  const scroll = { type: "SingleChildScrollView", key: "live-scroll", flex: 1,
    children: [{ type: "Column", key: "liveCol", gap: 12, padding: { start: sp(16 + c.insets.left), end: sp(16 + c.insets.right), bottom: sp(16 + c.insets.bottom) }, crossAxisAlignment: "stretch", children: body }] };
  return shell(ctx, { section, body: scroll, root, inset: true, leading: "nav.inicio" });
}
