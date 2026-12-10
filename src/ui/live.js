// La sección "En Vivo" dentro del plugin: el reproductor de Kino incrustado (nodo `video`, apiVersion 36)
// arriba, y debajo los canales por categoría. Tocar un canal cambia state.channel; el re-render le da al
// mismo nodo `video` (misma `key`) un `source` nuevo y Kino cambia la imagen sin salir de la pantalla.
// En un Kino sin el nodo `video`, no hay incrustado: tocar un canal lo reproduce en el reproductor nativo.
import { caps } from "./caps.js";
import { shell, sp } from "./shell.js";

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
/** Si este Kino sabe dibujar el nodo `video` (apiVersion 36); si no, se cae al reproductor nativo. */
const hasVideoNode = () => !!(typeof kino !== "undefined" && kino.screen && Array.isArray(kino.screen.widgets) && kino.screen.widgets.includes("video"));

function tile(ch, current, hasVideo) {
  const playing = ch.id === current;
  const onTap = hasVideo ? { event: "pickLive", arg: ch.id } : { go: { play: { ref: "live:" + ch.id, kind: "live", title: ch.title } } };
  const leading = ch.logo ? { type: "CircleAvatar", key: "av-" + ch.id, image: ch.logo } : { type: "Icon", key: "av-" + ch.id, name: "live_tv" };
  return { type: "ListTile", key: "lc-" + ch.id, leading, title: ch.title, titleEn: ch.title,
    ...(playing ? { ...twin("Reproduciendo", "Playing", "subtitle"), selected: true } : {}), onTap };
}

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
    if (hasVideo) body.push({ type: "video", key: "liveVideo", source: { channel: current }, aspect: "16:9" });
    if (cur) body.push({ type: "Row", key: "liveNow", gap: 8, crossAxisAlignment: "center", children: [
      { type: "Badge", key: "liveTag", text: "EN VIVO", textEn: "LIVE", color: "error" },
      { type: "Text", key: "liveTitle", style: "h4", bold: true, maxLines: 1, text: cur.title, textEn: cur.title }] });
    const cats = [...new Set(channels.map((x) => x.category))];
    cats.forEach((cat, ci) => {
      body.push({ type: "Text", key: "cat-" + ci, style: "label", color: "muted", bold: true, text: cat, textEn: cat });
      channels.filter((x) => x.category === cat).forEach((ch) => body.push(tile(ch, current, hasVideo)));
    });
  }
  const scroll = { type: "SingleChildScrollView", key: "live-scroll", flex: 1,
    children: [{ type: "Column", key: "liveCol", gap: 12, padding: { start: sp(16 + c.insets.left), end: sp(16 + c.insets.right), bottom: sp(16 + c.insets.bottom) }, crossAxisAlignment: "stretch", children: body }] };
  return shell(ctx, { section, body: scroll, root, inset: true, leading: "nav.inicio" });
}
