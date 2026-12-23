// Canales Animax: arranque por el reloj del servidor, paso al programa siguiente y pantalla según lo que Kino sabe hacer.
import test from "node:test";
import assert from "node:assert/strict";

const SITE = "https://animaxlatino.ai.studio", NOW = 1800000000000;
const channels = [{ id: "ax", name: "Animax", category: "Anime 24/7", isAnimaxChannel: true, verified: true }, { id: "ext", name: "Otro", category: "Anime 24/7", streamUrl: "https://x/a.m3u8", verified: true }];
let now = {}, schedule = () => ({ schedules: [{ channelId: "ax", items: [{ itemTitle: "Frieren 1", startsAtMs: Date.now() - 60000, endsAtMs: Date.now() + 60000 }] }], serverTimeMs: Date.now() });
const ok = (b) => ({ ok: true, status: 200, json: async () => b, text: async () => String(b) });
const pages = {};
const store = new Map([["supporter", "1"]]);
globalThis.kino = {
  lang: "es", pluginApiVersion: 37, log: () => {}, screen: { widgets: ["video"] }, config: { get: () => "auto" },
  error: (code, d) => Object.assign(new Error(code + ": " + d), { code }),
  storage: { get: (k) => store.get(k) ?? null, set: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) },
  fetch: async (url) => {
    if (url === SITE + "/api/tv-channels") return ok({ channels });
    if (url.startsWith(SITE + "/api/animax-tv/now")) return ok(now);
    if (url.startsWith(SITE + "/api/animax-tv/schedule")) return ok(schedule());
    return pages[url] ? ok(pages[url]) : { ok: false, status: 404, text: async () => "" };
  },
};
const P = await import("../src/plugin.js");

test("arranca donde va el reloj; un Kino sin el campo no lo recibe", async () => {
  now = { streamUrl: "/api/stream?token=A", startOffsetSeconds: 1201.74, serverTimeMs: NOW, endsAtMs: NOW + 255000, nextPlaybackStreamUrl: "/api/stream?token=B" };
  assert.deepEqual(await P.resolve("live:ax"), { url: SITE + "/api/stream?token=A", mime: "video/mp4", startAtMs: 1201740 });
  kino.pluginApiVersion = 31;
  assert.equal((await P.resolve("live:ax")).startAtMs, undefined);
  kino.pluginApiVersion = 37;
});

test("a punto de terminar pasa al siguiente, desde su principio", async () => {
  now = { ...now, endsAtMs: NOW + 4000 };
  assert.deepEqual(await P.resolve("live:ax"), { url: SITE + "/api/stream?token=B", mime: "video/mp4" });
});

async function live(channel) {
  await P.screenEvent({ name: "tick", state: { section: "envivo", pending: ["envivo"] } });
  return JSON.stringify(await P.screen({ state: { section: "envivo", channel } }));
}

test("sin sincronía incrustada: el canal Animax abre el reproductor completo y dice qué pasa ahora", async () => {
  const s = await live("ax");
  assert.doesNotMatch(s, /"type":"video"/);
  assert.match(s, /"ref":"live:ax"/);
  assert.match(s, /Ahora: Frieren 1/);
  assert.match(await live("ext"), /"type":"video"[^}]*\{"channel":"ext"/); // los canales de verdad siguen incrustados
});

test("cuando Kino sincroniza el incrustado, vuelve el video dentro de la pantalla", async () => {
  kino.screen.videoStartAtMs = true;
  assert.match(await live("ax"), /"type":"video"[^}]*\{"channel":"ax"/);
  kino.screen.videoStartAtMs = undefined;
});

test("película: su ref es la ficha y se abre su primer video", async () => {
  pages["https://latanime.org/anime/peli"] = '<h2>Peli</h2><a href="/ver/peli-episodio-2">Capítulo 2</a><a href="/ver/peli-episodio-1">Capítulo 1</a>';
  const seen = [], f = kino.fetch;
  kino.fetch = async (u, o) => { seen.push(u); return f(u, o); };
  await assert.rejects(P.resolve("peli"));
  assert.equal(seen.at(-1), "https://latanime.org/ver/peli-episodio-1");
  kino.fetch = f;
});

test("muchos canales: una categoría a la vez y por páginas, sin pasar el tope de Kino", async () => {
  for (let i = 0; i < 250; i++) channels.push({ id: "m" + i, name: "M" + i, category: "Doramas 24/7", streamUrl: "https://x/" + i + ".m3u8" });
  const realNow = Date.now; Date.now = () => realNow() + 3600000; // vence la caché de canales
  await P.screenEvent({ name: "retry", state: { section: "envivo" } });
  await P.screenEvent({ name: "tick", state: { section: "envivo", pending: ["envivo"] } });
  const { state } = await P.screenEvent({ name: "liveCat", value: ["Doramas 24/7"], state: {} });
  const s = JSON.stringify(await P.screen({ state: { section: "envivo", ...state, livePage: 2 } }));
  Date.now = realNow;
  assert.equal(s.split('"key":"lc-').length - 1, 50);
  assert.match(s, /Página 3 de 3/);
});
