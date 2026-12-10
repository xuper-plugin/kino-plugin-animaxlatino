// El marco "Cine" en el que se dibuja cada pantalla del catálogo (mismo look que MegaVideo): el aspecto
// propio sin barra cuando Kino puede dibujarlo (`caps` tiene "immersive"), una barra fusionada cuando no.
//   teléfono, inmersivo  pantalla completa: un pill flotante "ANIMAX LATINO ▾" arriba-izquierda abre el
//                        menú, Buscar arriba-derecha a la izquierda del Close flotante de Kino.
//   teléfono, degradado  una AppBar fusionada con la de Kino (Close de leading, el wordmark, un botón de
//                        menú y Buscar).
//   tv                   una nav de texto arriba (ANIMAX · Inicio · Series · Películas · Géneros · Buscar · Más).
// El cuerpo es lo que dibuje la sección; las secciones son state.section (ver SECTIONS / navSection).
import { caps } from "./caps.js";
import { wordmark, WORDMARK_ASPECT } from "./brand.js";

const PILL_TOP = 8;
const PILL_H = 48;
const SEARCH_RIGHT = 56;
const TV_RIGHT = 96;
const SIZES = [16, 24, 32, 40, 48, 64, 80, 96, 120, 160, 200, 240, 320, 400, 480, 560, 640];
const SPACES = [0, 4, 8, 12, 16, 24, 32, 48];
export const snap = (n) => SIZES.find((x) => x >= n) || SIZES[SIZES.length - 1];
export const sp = (n) => { const v = SPACES.find((x) => x >= n); return v === undefined ? SPACES[SPACES.length - 1] : v; };

/** Los destinos del menú, en orden; `id` es la sección (state.section) y el evento es "nav." + id. */
export const SECTIONS = [
  { id: "inicio", label: "Inicio", labelEn: "Home" },
  { id: "envivo", label: "En Vivo", labelEn: "Live TV" },
  { id: "series", label: "Series", labelEn: "Series" },
  { id: "peliculas", label: "Películas", labelEn: "Movies" },
  { id: "generos", label: "Géneros", labelEn: "Genres" },
];
const NAV_RE = /^nav\.(inicio|envivo|series|peliculas|generos|menu)$/;
/** La sección que nombra un evento "nav.<section>", o null para cualquier otro evento. */
export const navSection = (name) => { const m = typeof name === "string" ? NAV_RE.exec(name) : null; return m ? m[1] : null; };
/** Si [id] es una sección válida: los destinos del menú y el menú mismo. */
export const isSection = (id) => id === "menu" || SECTIONS.some((s) => s.id === id);

/** La búsqueda de Kino, narrada a este plugin (apiVersion 35 searchHere); un Kino viejo abre la búsqueda normal. */
const searchGo = (c) => (c.searchHere ? { go: { search: { q: "" } } } : { go: { searchScreen: true } });
const twin = (es, en, k = "labelText") => ({ [k]: es, [k + "En"]: en });
const mark = (h) => ({ type: "Image", key: "wordmark", url: wordmark(), aspect: WORDMARK_ASPECT, fit: "contain", h, alt: "Animax Latino", altEn: "Animax Latino" });
const iconButton = (key, icon, es, en, onPressed) => ({ type: "IconButton", key, icon, ...twin(es, en), ...twin(es, en, "tooltip"), onPressed });

/** El pill flotante del teléfono: wordmark y un chevron sobre una superficie redondeada; un toque abre el menú. */
function pill(top, left) {
  return { type: "Row", key: "menuPill", gap: 4, crossAxisAlignment: "center", padding: { top: 0, bottom: 0, start: 12, end: 8 }, h: PILL_H,
    radius: "full", background: "surface", onTap: "nav.menu", ...twin("Menú", "Menu", "tooltip"),
    positioned: { top, left },
    children: [mark(24), { type: "Icon", key: "pillChevron", name: "expand_more" }] };
}

/** La búsqueda del teléfono: un contenedor redondo de 48 dp alrededor del botón, a la izquierda del Close de Kino. */
function searchHolder(top, right, SEARCH) {
  return { type: "Stack", key: "searchHolder", w: PILL_H, h: PILL_H, radius: "full", background: "surface", positioned: { top, right },
    children: [iconButton("searchButton", "search", "Buscar", "Search", SEARCH)] };
}

/** La nav de texto de arriba en TV; la sección activa va `selected`. "Más" abre el menú con el resto. */
function tvNav(section, SEARCH) {
  const item = (id, label, labelEn, onPressed) => ({ type: "TextButton", key: "nav-" + id, ...twin(label, labelEn), onPressed, ...(id === section ? { selected: true } : {}) });
  const s = (id) => SECTIONS.find((x) => x.id === id);
  const go = (id) => item(id, s(id).label, s(id).labelEn, "nav." + id);
  return { type: "Row", key: "tvNav", gap: 8, crossAxisAlignment: "center", children: [
    { ...mark(32), key: "tvWordmark" },
    go("inicio"), go("envivo"), go("series"), go("peliculas"), go("generos"),
    item("search", "Buscar", "Search", SEARCH),
    item("menu", "Más", "More", "nav.menu"),
  ] };
}

/**
 * El marco alrededor de `body` para [section]. `root` agrega campos al Scaffold raíz (timers, onBack).
 * `inset: false` deja que el cuerpo corra bajo los controles flotantes (un hero edge to edge). `back`:
 * nodos detrás del cuerpo. `leading`: qué hace la flecha de la barra degradada.
 */
export function shell(ctx, { section = "inicio", body, root = {}, inset = true, back = [], leading } = {}) {
  const c = caps(ctx);
  const SEARCH = searchGo(c);
  const tv = ctx && ctx.device === "tv";
  const nodes = Array.isArray(body) ? body : [body];
  const { insets } = c;
  const top = insets.top + PILL_TOP;
  const fill = { top: 0, left: 0, right: 0, bottom: 0 };

  // El Stack superpuesto (cuerpo edge-to-edge bajo controles flotantes) es solo para el modo inmersivo
  // del teléfono. En TV `immersive` está apagado, así que el catálogo usa la Columna de abajo (nav arriba,
  // cuerpo debajo): sin eso el hero quedaba detrás de la nav y rompía el foco del D-pad.
  if (c.immersive) {
    const head = tv ? PILL_TOP + 56 : top + PILL_H + PILL_TOP;
    const content = inset ? [{ type: "Column", key: "cineBody", positioned: fill, children: [
      { type: "Spacer", key: "cineTop", h: snap(head) },
      { type: "Column", key: "cineContent", flex: 1, padding: { start: sp(insets.left), end: sp(insets.right), bottom: sp(insets.bottom) }, children: nodes }] }] : nodes;
    const floating = tv
      ? [{ ...tvNav(section, SEARCH), positioned: { top: PILL_TOP + insets.top, left: 48 + insets.left, right: TV_RIGHT + insets.right } }]
      : [pill(top, insets.left + 12), searchHolder(top, insets.right + SEARCH_RIGHT, SEARCH)];
    return { type: "Scaffold", ...(c.immersive ? { immersive: true } : {}), ...root, body: { type: "Stack", key: "cine", children: [...back, ...content, ...floating] } };
  }

  if (tv) {
    return { type: "Scaffold", ...root, body: { type: "Column", key: "cine", children: [tvNav(section, SEARCH), { type: "Column", key: "cineContent", flex: 1, children: nodes }] } };
  }
  const appBar = { type: "AppBar", mergeWithKinoBar: true, dense: true, divider: false,
    leading: { type: "IconButton", key: "close", icon: "arrow_back", ...twin("Atrás", "Back"), onPressed: leading || root.onBack || { go: { close: true } } },
    title: mark(32),
    actions: [iconButton("menuButton", "list", "Menú", "Menu", "nav.menu"), iconButton("searchButton", "search", "Buscar", "Search", SEARCH),
      iconButton("settingsButton", "settings", "Ajustes", "Settings", "openSettings")] };
  return { type: "Scaffold", ...root, appBar, body: { type: "Column", key: "cine", children: nodes } };
}
