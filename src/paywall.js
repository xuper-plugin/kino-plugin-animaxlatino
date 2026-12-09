// La bienvenida de Animax Latino: una invitación a apoyar (Ko-fi o Cafecito), voluntaria (no se exige
// pago). La primera visita la muestra una vez; "Ingresar" guarda kino.storage "supporter" = { at } y abre
// el plugin. Mismas donaciones que el resto de plugins de xuper-plugin.
import { wordmark, WORDMARK_ASPECT } from "./ui/brand.js";

export const KOFI = "https://ko-fi.com/xuperplugins";
export const CAFECITO = "https://cafecito.app/xuperpluginx";

/** Si la persona ya pasó la bienvenida. */
export const isSupporter = () => { try { return !!kino.storage.get("supporter"); } catch { return false; } };
export const enter = () => { try { kino.storage.set("supporter", JSON.stringify({ at: Date.now() })); } catch { /* sin storage: se mostrará otra vez */ } };

const twin = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
const T = {
  title: ["Apoya Animax Latino", "Support Animax Latino"],
  body: ["Animax Latino reúne miles de animes en español latino y los mantiene al día para que siempre encuentres un capítulo que cargue. Mantener esto al día lleva tiempo y trabajo.",
    "Animax Latino gathers thousands of anime in Latin Spanish and keeps them up to date so you can always find an episode that loads. Keeping it current takes time and work."],
  pitch: ["Apoyar es voluntario: si Animax Latino te sirve, con lo que quieras, desde 1 dólar, nos ayudas a mantenerlo vivo para ti y para todos.",
    "Support is voluntary: if Animax Latino is useful to you, any amount from 1 dollar helps keep it alive for you and everyone."],
  support: ["¿Quieres apoyar?", "Want to support?"],
  kofi: ["☕ Apoyar en Ko-fi", "☕ Support on Ko-fi"],
  cafecito: ["☕ Apoyar en Cafecito", "☕ Support on Cafecito"],
  scan: ["O escanea el código con tu celular:", "Or scan the code with your phone:"],
  enter: ["Ingresar", "Enter"],
  enterHint: ["Puedes entrar ahora, apoyes o no.", "You can come in now, whether you support or not."],
};

/** La pantalla de bienvenida (vista pura): teléfono y TV, amigable con D-pad (cada acción es un botón; la página hace scroll). */
export function paywallView(ctx) {
  const tv = ctx && ctx.device === "tv";
  const children = [
    { type: "Image", key: "pwMark", url: wordmark(), aspect: WORDMARK_ASPECT, fit: "contain", h: 64, alt: "Animax Latino", altEn: "Animax Latino" },
    { type: "Text", key: "pwTitle", style: "h2", bold: true, textAlign: "center", ...twin(...T.title) },
    { type: "Text", key: "pwBody", style: "p", textAlign: "center", ...twin(...T.body) },
    { type: "Card", key: "pwSupportCard", variant: "outlined", children: [{ type: "Column", key: "pwSupportIn", padding: 16, gap: 12, crossAxisAlignment: "center", children: [
      { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", ...twin(...T.support) },
      { type: "Text", key: "pwPitch", style: "p", textAlign: "center", ...twin(...T.pitch) },
      { type: "ElevatedButton", key: "pwKofi", ...twin(...T.kofi, "labelText"), onPressed: "pwKofi" },
      { type: "ElevatedButton", key: "pwCafecito", ...twin(...T.cafecito, "labelText"), onPressed: "pwCafecito" },
      ...(tv ? [
        { type: "Text", key: "pwScan", style: "caption", color: "muted", textAlign: "center", ...twin(...T.scan) },
        { type: "Row", key: "pwQrs", mainAxisAlignment: "center", gap: 24, children: [
          { type: "Column", key: "pwQrK", crossAxisAlignment: "center", gap: 4, children: [
            { type: "QrImage", key: "pwQr", value: KOFI, size: 140 },
            { type: "Text", key: "pwUrl", style: "caption", color: "muted", text: "Ko-fi" }] },
          { type: "Column", key: "pwQrC", crossAxisAlignment: "center", gap: 4, children: [
            { type: "QrImage", key: "pwQr2", value: CAFECITO, size: 140 },
            { type: "Text", key: "pwUrl2", style: "caption", color: "muted", text: "Cafecito" }] }] }] : []),
    ] }] },
    { type: "ElevatedButton", key: "pwEnter", ...twin(...T.enter, "labelText"), onPressed: "pwEnter" },
    { type: "Text", key: "pwEnterHint", style: "caption", color: "muted", textAlign: "center", ...twin(...T.enterHint) },
  ];
  return { type: "Scaffold",
    appBar: { type: "AppBar", title: "Animax Latino", mergeWithKinoBar: true, dense: true,
      leading: { type: "IconButton", icon: "close", onPressed: "close_screen", labelText: "Cerrar", labelTextEn: "Close" } },
    body: { type: "SingleChildScrollView", key: "paywall", children: [{ type: "Column", key: "pwCol", crossAxisAlignment: "center", padding: 24, gap: 16, children }] } };
}
