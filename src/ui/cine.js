// El cuerpo "Cine" que se dibuja dentro del shell: un hero en carrusel (edge to edge, bajo los controles
// flotantes) y debajo los rails de títulos (titleRail de Kino). Mismo look que MegaVideo, pero con los
// datos de animaxlatino.ai.studio: cada fila es `{ id, title, titleEn, ref, items:[cards] }` y cada card
// `{ id, ref, title, kind, poster, backdrop?, overview?, year?, genres? }`.
import { caps } from "./caps.js";
import { scrimDown } from "./brand.js";
import { SECTIONS, shell, snap, sp } from "./shell.js";

const MAX_HERO = 5;
const HERO_H = 480;
const MAX_RAILS = 10;
const MAX_RAIL_ITEMS = 20;
const HTTPS = /^https:\/\//;
const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
const slugKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "_");
const titleGo = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
const KIND = { movie: ["Película", "Movie"], series: ["Serie", "Series"] };

/** La línea bajo el título del hero: "Serie · 2024 · Acción" en ambos idiomas. */
function lineOf(c) {
  const [kes, ken] = KIND[c.kind] || KIND.series;
  const g = Array.isArray(c.genres) && c.genres.length ? c.genres[0] : null;
  return {
    sub: [kes, c.year, g].filter(Boolean).join(" · "),
    subEn: [ken, c.year, g].filter(Boolean).join(" · "),
  };
}

/** Hasta MAX_HERO slides: los primeros títulos con imagen (backdrop si hay, si no el póster), uno por título. */
export function heroSlides(rows) {
  const out = [];
  const seen = new Set();
  rows.forEach((row) => row.items.forEach((c) => {
    if (out.length >= MAX_HERO || seen.has(c.id)) return;
    const image = (c.backdrop && HTTPS.test(c.backdrop)) ? c.backdrop : (c.poster && HTTPS.test(c.poster) ? c.poster : null);
    if (!image) return;
    seen.add(c.id);
    const l = lineOf(c);
    out.push({ id: c.id, ref: c.ref, kind: c.kind, title: c.title, backdrop: image, overview: c.overview, ...l,
      tag: out.length === 0 ? "DESTACADO" : "POPULAR", tagEn: out.length === 0 ? "FEATURED" : "POPULAR" });
  }));
  return out;
}

const FILL = { top: 0, left: 0, right: 0, bottom: 0 };

/** Un slide: el backdrop, un scrim que se funde en la página, luego el tag, título, línea y botones abajo. */
function slide(s, c) {
  const pad = (side) => 20 + c.insets[side];
  const text = typeof s.overview === "string" && s.overview.trim() ? s.overview.trim().slice(0, 160) : "";
  return { type: "Stack", key: "slide-" + s.id, h: HERO_H, onTap: { go: { title: titleGo(s) } }, children: [
    { type: "Image", key: "slideImage-" + s.id, url: s.backdrop, fit: "cover", h: HERO_H, alt: s.title, altEn: s.title, positioned: FILL },
    { type: "Image", key: "scrim-" + s.id, url: scrimDown(), fit: "cover", h: 240, alt: "", altEn: "", positioned: { left: 0, right: 0, bottom: 0, height: 240 } },
    { type: "Column", key: "slideText-" + s.id, gap: 12, positioned: { left: pad("left"), right: pad("right"), bottom: 16 }, children: [
      { type: "Row", key: "slideTagBox-" + s.id, alignSelf: "start", padding: { x: 8, y: 4 }, radius: "small", background: "primary", children: [
        { type: "Text", key: "slideTag-" + s.id, style: "label", bold: true, ...twin(s.tag, s.tagEn) }] },
      { type: "Text", key: "slideTitle-" + s.id, style: "h1", bold: true, maxLines: 2, text: s.title, textEn: s.title },
      { type: "Text", key: "slideSub-" + s.id, style: "caption", color: "muted", maxLines: 1, text: s.sub, textEn: s.subEn },
      ...(text ? [{ type: "Text", key: "slideOv-" + s.id, style: "caption", color: "muted", maxLines: 2, text, textEn: text }] : []),
      { type: "Row", key: "slideButtons-" + s.id, gap: 8, crossAxisAlignment: "center", children: [
        { type: "ElevatedButton", key: "watch-" + s.id, flex: 1, icon: "play", ...twin("Ver ahora", "Watch now", "labelText"), onPressed: { go: { play: titleGo(s) } } },
        { type: "TextButton", key: "info-" + s.id, ...twin("Más info", "More info", "labelText"), onPressed: { go: { title: titleGo(s) } } },
      ] },
    ] },
  ] };
}

/** El nodo hero: un slide solo, o un pager que gira solo. */
function heroView(ctx, slides) {
  const c = caps(ctx);
  const nodes = slides.map((s) => slide(s, c));
  return nodes.length === 1 ? nodes[0] : { type: "PageView", key: "hero" + nodes.length, autoPlayMs: 6000, h: HERO_H, children: nodes };
}

const heroSkeleton = () => ({ type: "Skeleton", key: "heroSkeleton", shape: "block", height: HERO_H });

/** Un rail: el titleRail propio de Kino (un toque abre la página del título; `ref` da su "Ver más"). */
function railNode(row) {
  const items = row.items.slice(0, MAX_RAIL_ITEMS);
  const all = items.every((i) => i.backdrop);
  const shaped = items.map((i) => (all || !i.backdrop ? i : (({ backdrop, ...rest }) => rest)(i)));
  return { type: "titleRail", key: "rail-" + slugKey(row.id), title: row.title, titleEn: row.titleEn || row.title, ...(row.ref ? { ref: row.ref } : {}), items: shaped };
}

const railSkeleton = (n) => ({ type: "Column", key: "skel" + n, gap: 8, children: [
  { type: "Skeleton", key: `skelT${n}`, shape: "line", width: 120 },
  { type: "Row", key: `skelR${n}`, gap: 12, children: [1, 2, 3].map((i) => ({ type: "Skeleton", key: `sk${n}c${i}`, shape: "card", flex: 1 })) },
] });

/**
 * La vista de una sección: hero edge to edge bajo los controles flotantes, luego los rails, dentro del shell.
 * `data` es `{ rows }` o null mientras no está (esqueletos), o con `failed` el banner de reintento.
 * `root` agrega los campos del Scaffold (timer de carga, onBack) que arma plugin.js.
 */
export function sectionView(ctx, data, { section = "inicio", root = {}, failed = false } = {}) {
  const c = caps(ctx);
  const side = { top: 0, bottom: 0, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) };
  const rows = data && Array.isArray(data.rows) ? data.rows.filter((r) => r.items && r.items.length) : [];
  const slides = rows.length ? heroSlides(rows) : [];
  const head = slides.length ? heroView(ctx, slides)
    : (data || failed) ? { type: "Spacer", key: "heroGap", h: snap(c.insets.top + 56) } : heroSkeleton();
  const body = [];
  if (rows.length) body.push(...rows.slice(0, MAX_RAILS).map(railNode));
  else if (failed) body.push({ type: "MaterialBanner", key: "loadFailed", role: "error", ...twin("No pudimos cargar el catálogo.", "We could not load the catalog."), action: { labelText: "Reintentar", labelTextEn: "Retry", onTap: "retry" } });
  else body.push(railSkeleton(1), railSkeleton(2));
  const scroll = { type: "SingleChildScrollView", key: "cine-scroll-" + section,
    ...(c.immersive || (ctx && ctx.device === "tv") ? { positioned: { top: 0, left: 0, right: 0, bottom: 0 } } : { flex: 1 }),
    children: [
      head,
      { type: "Column", key: "cineRows", gap: 24, padding: side, crossAxisAlignment: "stretch", children: body },
      { type: "Spacer", key: "cineEnd", h: snap(c.insets.bottom + 16) },
    ] };
  return shell(ctx, { section, body: scroll, root, inset: false });
}

const SUPPORT_URL = "https://ko-fi.com/xuperplugins";

/** El menú (nav.menu): la lista de secciones, Ajustes y la donación. */
export function menuView(ctx) {
  const row = (s) => ({ type: "ListTile", key: "menu-" + s.id, ...twin(s.label, s.labelEn, "title"), leadingIcon: iconOf(s.id), onTap: "nav." + s.id });
  const body = [
    { type: "Text", key: "menuHead", style: "h4", bold: true, ...twin("Explorar", "Explore") },
    ...SECTIONS.map(row),
    { type: "Divider", key: "menuDiv" },
    { type: "ListTile", key: "menu-settings", ...twin("Ajustes", "Settings", "title"), leadingIcon: "settings", onTap: "openSettings" },
    supportNode(ctx && ctx.device === "tv" ? "tv" : "phone"),
  ];
  return shell(ctx, { section: "menu", body: { type: "Column", key: "menuCol", padding: { x: 16, top: 8 }, gap: 8, children: body },
    root: { onBack: "nav.inicio" }, inset: true, leading: "nav.inicio" });
}

const iconOf = (id) => ({ inicio: "home", envivo: "live_tv", series: "video_library", peliculas: "movie", generos: "category" }[id] || "chevron_right");

function supportNode(device) {
  if (device === "tv") return { type: "QrImage", key: "donate", value: SUPPORT_URL, size: "large", labelText: "Apóyanos", labelTextEn: "Support us" };
  return { type: "ElevatedButton", key: "donate", icon: "heart", labelText: "Apóyanos", labelTextEn: "Support us", onPressed: { go: { url: { href: SUPPORT_URL } } } };
}

/** La página de Ajustes (route "settings"): el formulario propio de Kino y la donación. */
export function settingsView(ctx) {
  return shell(ctx, { section: "inicio", body: { type: "Column", key: "settingsCol", padding: { x: 16, top: 8 }, gap: 16, children: [
    { type: "settings", key: "form" },
    { type: "Divider", key: "setDiv" },
    supportNode(ctx && ctx.device === "tv" ? "tv" : "phone"),
  ] }, root: { onBack: "back" }, inset: true, leading: "back" });
}
