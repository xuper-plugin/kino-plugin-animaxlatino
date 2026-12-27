var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/extractors/goodstream.js
var goodstream_exports = {};
__export(goodstream_exports, {
  HOSTS: () => HOSTS,
  extract: () => extract
});

// src/util/unpack.js
var ALPHA = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
var toNum = (s, radix) => [...s].reduce((n, ch) => n * radix + ALPHA.indexOf(ch), 0);
function unpack(source) {
  const m = /}\s*\(\s*'((?:\\'|[^'])*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:\\'|[^'])*)'\.split\('\|'\)/.exec(source || "");
  if (!m) return null;
  const payload = m[1].replace(/\\'/g, "'");
  const radix = Number(m[2]);
  const keys = m[4].split("|");
  if (radix < 2 || radix > 62) return null;
  return payload.replace(/\b[0-9a-zA-Z]+\b/g, (w) => {
    const i = toNum(w, radix);
    return Number.isInteger(i) && i >= 0 && keys[i] ? keys[i] : w;
  });
}

// src/extractors/shared.js
var HLS_MIME = "application/vnd.apple.mpegurl";
function fileM3u8(text, base) {
  const m = /\bfile\s*:\s*["']([^"']+\.m3u8[^"']*)["']/.exec(text || "");
  return m ? absolute(m[1], base) : null;
}
function hlsKey(text, keys, base) {
  for (const k of keys) {
    const m = new RegExp(`["']${k}["']\\s*:\\s*["']([^"']+)["']`).exec(text || "");
    if (m) return absolute(m[1].replace(/\\\//g, "/"), base);
  }
  return null;
}
function absolute(href, base) {
  try {
    return new URL(href, base).href;
  } catch (_) {
    return null;
  }
}
function findIn(html, pick) {
  return pick(html) || pick(unpack(html) || "") || null;
}
function miss(kino2, server, reason) {
  if (kino2 && typeof kino2.log === "function") kino2.log("[latino]", server, reason);
  return null;
}
async function pageText(req, url, headers, kino2, server) {
  const r = await req(url, { headers });
  return r.ok ? r.text() : miss(kino2, server || "embed", "status " + r.status);
}
var LANG_CODES = [
  [/^(español|espanol|spanish|castellano|latino|spa|esp?)\b/i, "es"],
  [/^(english|inglés|ingles|eng?)\b/i, "en"],
  [/^(portugu[eê]s|portuguese|pt)\b/i, "pt"],
  // never a bare "por": "Por defecto" is not Portuguese
  [/^(fran[cç]ais|french|franc[eé]s|fre|fra|fr)\b/i, "fr"],
  [/^(italiano|italian|ita|it)\b/i, "it"],
  [/^(deutsch|german|alem[aá]n|ger|deu|de)\b/i, "de"]
];
function langCode(label) {
  const s = String(label || "").trim();
  for (const [re, code] of LANG_CODES) if (re.test(s)) return code;
  return null;
}
function captionTracks(text, base) {
  const m = /["']?\btracks["']?\s*:\s*\[([\s\S]*?)\]/.exec(text || "");
  if (!m) return [];
  const out = [];
  for (const [obj] of m[1].matchAll(/\{[^{}]*\}/g)) {
    const field = (k) => (new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']*)["']`).exec(obj) || [])[1] || "";
    const kind = field("kind").toLowerCase();
    if (kind && kind !== "captions" && kind !== "subtitles") continue;
    const file = field("file");
    const format = (/\.(vtt|srt)(?:[?#]|$)/i.exec(file) || [])[1];
    const label = field("label");
    const lang = langCode(label);
    const url = format && lang ? absolute(file, base) : null;
    if (!url || out.some((t2) => t2.url === url)) continue;
    out.push({ lang, url, label, format: format.toLowerCase() });
  }
  return out;
}
function durationMsOf(text) {
  const re = /(?<![-\w])duration["']?\s*:\s*["']?(\d+(?:\.\d+)?)(?![\d.])(?!\s*m?s\b)/g;
  for (const m of String(text || "").matchAll(re)) {
    const ms = Math.round(Number(m[1]) * 1e3);
    if (ms >= 6e4) return ms;
  }
  return null;
}
function pageExtras(html, base) {
  const unpacked = unpack(html) || "";
  const subs = captionTracks(html, base);
  const subtitles = subs.length ? subs : captionTracks(unpacked, base);
  const durationMs = durationMsOf(html) || durationMsOf(unpacked);
  return { ...subtitles.length ? { subtitles } : {}, ...durationMs ? { durationMs } : {} };
}
var canCapture = (kino2) => !!(kino2 && kino2.browser && typeof kino2.browser.capture === "function");
var CAPTURE_MS = 12e3;
var MIN_CAPTURE_MS = 3e3;
async function captureMedia(embedUrl, req, kino2, server) {
  if (!canCapture(kino2)) return miss(kino2, server, "challenge page and no browser");
  const ms = Math.min(CAPTURE_MS, (req.left ? req.left() : CAPTURE_MS) - 300);
  if (ms < MIN_CAPTURE_MS) return miss(kino2, server, "no time to capture");
  let cap;
  try {
    cap = await kino2.browser.capture(embedUrl, { match: ".m3u8|.mp4", timeoutMs: ms });
  } catch (e) {
    return miss(kino2, server, "capture " + (e && e.code || "error"));
  }
  const m = cap && Array.isArray(cap.media) ? cap.media.find((x) => x && typeof x.url === "string" && /^https?:\/\//i.test(x.url)) : null;
  if (!m) return miss(kino2, server, "capture saw no media");
  return { url: m.url, mime: m.mime || (/\.mp4(?:[?#]|$)/i.test(m.url) ? "video/mp4" : HLS_MIME), headers: { Referer: embedUrl, ...m.headers || {} } };
}

// src/extractors/goodstream.js
var HOSTS = ["goodstream.one"];
async function extract(embedUrl, req, kino2) {
  const html = await pageText(req, embedUrl, { Referer: "https://goodstream.one/" }, kino2, "goodstream");
  if (html == null) return null;
  const url = findIn(html, (t2) => fileM3u8(t2, embedUrl));
  if (!url) return miss(kino2, "goodstream", "no playlist in page");
  return { url, mime: HLS_MIME, headers: { Referer: embedUrl, Origin: "https://goodstream.one" }, ...pageExtras(html, embedUrl) };
}

// src/extractors/vimeos.js
var vimeos_exports = {};
__export(vimeos_exports, {
  HOSTS: () => HOSTS2,
  extract: () => extract2
});
var HOSTS2 = ["vimeos.net", "vimeos.zip"];
async function extract2(embedUrl, req, kino2) {
  const html = await pageText(req, embedUrl, { Referer: "https://vimeos.net/" }, kino2, "vimeos");
  if (html == null) return null;
  const url = findIn(html, (t2) => fileM3u8(t2, embedUrl));
  if (!url) return miss(kino2, "vimeos", "no playlist in page");
  return { url, mime: HLS_MIME, headers: { Referer: "https://vimeos.net/" }, ...pageExtras(html, embedUrl) };
}

// src/extractors/streamwish.js
var streamwish_exports = {};
__export(streamwish_exports, {
  HOSTS: () => HOSTS3,
  extract: () => extract3
});

// kino-plugin.json
var kino_plugin_default = {
  id: "animaxlatino",
  name: "Animax Latino",
  version: "1.7.1",
  apiVersion: 31,
  entry: "plugin.js",
  icon: "icon.png",
  description: "Anime en espa\xF1ol latino desde Animax Latino: series, pel\xEDculas y \xFAltimos episodios. Cat\xE1logo propio con g\xE9neros, buscador y pantalla dedicada.",
  author: "xuper-plugin",
  color: "#0078c0",
  categories: [
    "anime"
  ],
  theme: {
    accent: "#0078c0",
    onAccent: "#FFFFFF",
    background: "#041424",
    surface: "#0a2740",
    highlight: "#4fb0e8"
  },
  browser: true,
  hosts: [
    "animaxlatino.ai.studio",
    "latanime.org",
    "*.latanime.org",
    "filemoon.sx",
    "*.filemoon.sx",
    "byse.sx",
    "*.byse.sx",
    "bysezoxexe.com",
    "*.bysezoxexe.com",
    "bysezejataos.com",
    "*.bysezejataos.com",
    "bysebuho.com",
    "*.bysebuho.com",
    "bysevepoin.com",
    "*.bysevepoin.com",
    "byseqekaho.com",
    "*.byseqekaho.com",
    "dood.la",
    "*.dood.la",
    "dood.yt",
    "*.dood.yt",
    "dood.to",
    "*.dood.to",
    "dood.so",
    "*.dood.so",
    "doodstream.com",
    "*.doodstream.com",
    "ds2play.com",
    "*.ds2play.com",
    "playmogo.com",
    "*.playmogo.com",
    "goodstream.one",
    "*.goodstream.one",
    "hexload.com",
    "*.hexload.com",
    "mixdrop.top",
    "*.mixdrop.top",
    "mixdrop.co",
    "*.mixdrop.co",
    "mixdrop.to",
    "*.mixdrop.to",
    "mxdrop.click",
    "*.mxdrop.click",
    "mxcontent.net",
    "*.mxcontent.net",
    "mp4upload.com",
    "*.mp4upload.com",
    "nupload.me",
    "*.nupload.me",
    "ok.ru",
    "*.ok.ru",
    "savefiles.com",
    "*.savefiles.com",
    "streamhls.to",
    "*.streamhls.to",
    "streamtape.com",
    "*.streamtape.com",
    "streamtape.to",
    "*.streamtape.to",
    "shavetape.cash",
    "*.shavetape.cash",
    "hlswish.com",
    "*.hlswish.com",
    "streamwish.com",
    "*.streamwish.com",
    "streamwish.to",
    "*.streamwish.to",
    "strwish.com",
    "*.strwish.com",
    "wishembed.com",
    "*.wishembed.com",
    "filelions.com",
    "*.filelions.com",
    "vidhide.com",
    "*.vidhide.com",
    "vidhidepro.com",
    "*.vidhidepro.com",
    "vidhideplus.com",
    "*.vidhideplus.com",
    "uqload.com",
    "*.uqload.com",
    "uqload.co",
    "*.uqload.co",
    "vimeos.net",
    "*.vimeos.net",
    "voe.sx",
    "*.voe.sx",
    "wishembed.pro",
    "*.wishembed.pro",
    "raw.githubusercontent.com"
  ],
  streamHosts: "any",
  capabilities: [
    "search",
    "home",
    "browse",
    "episodes",
    "resolve",
    "screen",
    "channels"
  ],
  settings: [
    {
      key: "server",
      type: "select",
      label: "Servidor preferido",
      labelEn: "Preferred server",
      default: "auto",
      options: [
        {
          value: "auto",
          label: "Autom\xE1tico",
          labelEn: "Automatic"
        },
        {
          value: "streamwish",
          label: "StreamWish",
          labelEn: "StreamWish"
        },
        {
          value: "vidhide",
          label: "VidHide",
          labelEn: "VidHide"
        },
        {
          value: "mp4upload",
          label: "Mp4Upload",
          labelEn: "Mp4Upload"
        },
        {
          value: "mixdrop",
          label: "MixDrop",
          labelEn: "MixDrop"
        },
        {
          value: "voe",
          label: "VOE",
          labelEn: "VOE"
        },
        {
          value: "okru",
          label: "ok.ru",
          labelEn: "ok.ru"
        }
      ],
      hint: "Se prueba primero al reproducir; si no abre, se siguen los dem\xE1s.",
      hintEn: "It is tried first when you play; if it does not open, the others follow."
    }
  ],
  discoverable: true,
  signature: {
    authorKey: "6693946bd5c56196960959c4b9665fad5094374bcb85ddb282f8bf762c835263",
    value: "960c856279f0bec2c70f936c8f87cb256ad0ba9f2654fdeda990c1a4212bb71b3741a51713ed586dbf60b20690513312256f5a5726bb0ca25c8871916345310e"
  },
  screen: {
    label: "Animax Latino",
    labelEn: "Animax Latino",
    icon: "movie",
    menuOpens: "screen",
    opensFrom: [
      "menu",
      "settings"
    ],
    settingsButton: {
      label: "Abrir Animax Latino",
      labelEn: "Open Animax Latino"
    },
    settingsIn: "screen"
  },
  consumes: {
    resolver: {
      repo: "xuper-plugin/kino-plugin-kino-resolver",
      door: "resolver",
      calls: [
        "rank"
      ]
    }
  },
  recommends: [
    "xuper-plugin/kino-plugin-kino-resolver"
  ],
  liveStreamHosts: "any",
  enhancements: {
    "36": {},
    "37": {}
  },
  bundles: [
    "xuper-plugin/kino-plugin-kino-resolver"
  ]
};

// src/util/hosts.js
function hostMatcher(entries) {
  const exact = /* @__PURE__ */ new Set();
  const suffixes = [];
  for (const raw of entries || []) {
    const h = String(typeof raw === "string" ? raw : raw && raw.host || "").toLowerCase();
    if (!h) continue;
    if (h.startsWith("*.")) suffixes.push(h.slice(1));
    else exact.add(h);
  }
  return (host2) => {
    const h = String(host2 || "").toLowerCase();
    return exact.has(h) || suffixes.some((s) => h.length > s.length && h.endsWith(s));
  };
}
var hostDeclared = hostMatcher(kino_plugin_default.hosts);
function urlDeclared(url) {
  let host2;
  try {
    host2 = new URL(url).hostname;
  } catch (_) {
    return false;
  }
  return hostDeclared(host2);
}

// src/util/http.js
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
var RETRY_STATUS = /* @__PURE__ */ new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 524]);
var SLOW_ATTEMPT_MS = 3e3;
var fetchAllowed = (kino2, url) => kino2 && kino2.fetchAnyHost === true || urlDeclared(url);
var requestPool = (n) => ({ left: n });
function makeRequester(kino2, { budget = 12, deadline = Date.now() + 8e3, pools = [], concurrency = Infinity, maxMs = 8e3 } = {}) {
  let used = 0;
  let active = 0;
  const waiting = [];
  const acquire = () => active < concurrency ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r));
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };
  function makeLocalError(code, message) {
    const e = kino2.error(code, message);
    e.local = true;
    return e;
  }
  async function once(url, opts, timing = {}) {
    if (!fetchAllowed(kino2, url)) throw makeLocalError("host_not_allowed", "host not declared: " + hostOf(url));
    await acquire();
    try {
      if (used >= budget) throw makeLocalError("unavailable", "budget spent at " + url);
      if (pools.some((p) => p.left <= 0)) throw makeLocalError("unavailable", "call allowance spent at " + url);
      const left = deadline - Date.now();
      if (left <= 0) throw makeLocalError("unavailable", "deadline before " + url);
      used++;
      for (const p of pools) p.left--;
      const headers = { "User-Agent": UA, ...opts.headers || {} };
      const { retry, ...rest } = opts;
      const sentAt = Date.now();
      try {
        return await kino2.fetch(url, { ...rest, headers, timeoutMs: Math.min(maxMs, left) });
      } finally {
        timing.spentMs = Date.now() - sentAt;
      }
    } finally {
      release();
    }
  }
  let degraded = false;
  const roomToRetry = () => used < budget && !pools.some((p) => p.left <= 0) && deadline - Date.now() > 600;
  async function send(url, opts = {}) {
    const timing = {};
    try {
      const r = await once(url, opts, timing);
      if (opts.retry === false || !RETRY_STATUS.has(r.status)) return r;
      if (roomToRetry() && timing.spentMs < SLOW_ATTEMPT_MS) {
        await kino2.sleep(600);
        return once(url, opts);
      }
      return r;
    } catch (e) {
      if (opts.retry === false || e && (e.local || e.code === "host_not_allowed")) throw e;
      if (roomToRetry() && !(timing.spentMs >= SLOW_ATTEMPT_MS)) {
        await kino2.sleep(600);
        return once(url, opts);
      }
      throw e;
    }
  }
  async function req(url, opts = {}) {
    const r = await send(url, opts);
    if (r && (r.status === 429 || r.status >= 500)) degraded = true;
    return r;
  }
  req.degraded = () => degraded;
  req.used = () => used;
  req.exhausted = () => used >= budget || deadline - Date.now() <= 0 || pools.some((p) => p.left <= 0);
  req.left = () => Math.max(0, deadline - Date.now());
  return req;
}
var hostOf = (url) => {
  try {
    return new URL(url).hostname;
  } catch (_) {
    return String(url).slice(0, 80);
  }
};

// src/extractors/streamwish.js
var HOSTS3 = ["hlswish.com", "streamwish.com", "streamwish.to", "strwish.com", "wishembed.com", "filelions.com", "hglink.to", "vibuxer.com"];
async function extract3(embedUrl, req, kino2) {
  const u = new URL(embedUrl);
  if (u.hostname === "hglink.to") u.hostname = "vibuxer.com";
  const referer = u.origin + "/";
  const html = await pageText(req, u.href, { Referer: referer }, kino2, "streamwish");
  if (html == null) return null;
  const url = findIn(html, (t2) => hlsKey(t2, ["hls4", "hls2", "hls3"], u.origin) || fileM3u8(t2, u.origin));
  if (!url) return miss(kino2, "streamwish", "no playlist in page");
  return { url, mime: HLS_MIME, headers: { "User-Agent": UA, Referer: referer }, ...pageExtras(html, u.origin) };
}

// src/extractors/vidhide.js
var vidhide_exports = {};
__export(vidhide_exports, {
  HOSTS: () => HOSTS4,
  extract: () => extract4
});
var HOSTS4 = ["vidhide.com", "vidhidepro.com", "vidhideplus.com", "vidhidefast.com", "dintezuvio.com", "minochinos.com", "filelions.to", "morencius.com"];
async function extract4(embedUrl, req, kino2) {
  const u = new URL(embedUrl);
  const html = await pageText(req, embedUrl, { Referer: u.origin + "/" }, kino2, "vidhide");
  if (html == null) return null;
  const url = findIn(html, (t2) => hlsKey(t2, ["hls4", "hls2"], u.origin) || fileM3u8(t2, u.origin));
  if (!url) return miss(kino2, "vidhide", "no playlist in page");
  return { url, mime: HLS_MIME, headers: { Referer: u.origin + "/", Origin: u.origin }, ...pageExtras(html, u.origin) };
}

// src/extractors/fastream.js
var fastream_exports = {};
__export(fastream_exports, {
  HOSTS: () => HOSTS5,
  extract: () => extract5
});
var HOSTS5 = ["fastream.to"];
async function extract5(embedUrl, req, kino2) {
  const html = await pageText(req, embedUrl, { Referer: "https://fastream.to/" }, kino2, "fastream");
  if (html == null) return null;
  const url = findIn(html, (t2) => fileM3u8(t2, embedUrl));
  if (!url) return miss(kino2, "fastream", "no playlist in page");
  return { url, mime: HLS_MIME, headers: { Referer: "https://fastream.to/" }, ...pageExtras(html, embedUrl) };
}

// src/extractors/voe.js
var voe_exports = {};
__export(voe_exports, {
  HOSTS: () => HOSTS6,
  canCapture: () => canCapture2,
  decodeVoe: () => decodeVoe,
  extract: () => extract6
});
var HOSTS6 = ["voe.sx"];
var JUNK = ["@$", "^^", "~@", "%?", "*~", "!!", "#&"];
var rot13 = (s) => s.replace(/[a-z]/gi, (c) => {
  const b = c <= "Z" ? 65 : 97;
  return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b);
});
function decodeVoe(enc) {
  let s = rot13(enc);
  for (const j of JUNK) s = s.split(j).join("");
  s = atob(s);
  s = [...s].map((c) => String.fromCharCode(c.charCodeAt(0) - 3)).join("");
  s = [...s].reverse().join("");
  return JSON.parse(decodeURIComponent(escape(atob(s))));
}
var redirectOf = (html) => (/window\.location\.href\s*=\s*'([^']+)'/.exec(html) || [])[1] || null;
var canCapture2 = (kino2) => !!(kino2 && kino2.browser && kino2.browser.captureAll === true && typeof kino2.browser.capture === "function");
var CAPTURE_MS2 = 12e3;
var MIN_CAPTURE_MS2 = 3e3;
async function capture(embedUrl, req, kino2) {
  const ms = Math.min(CAPTURE_MS2, (req.left ? req.left() : CAPTURE_MS2) - 300);
  if (ms < MIN_CAPTURE_MS2) {
    kino2.log("[latino]", "voe", "no time to capture");
    return null;
  }
  let cap;
  try {
    cap = await kino2.browser.capture(embedUrl, { match: "\\.m3u8|\\.mp4", timeoutMs: ms });
  } catch (e) {
    kino2.log("[latino]", "voe capture", e && e.code || "error");
    return null;
  }
  const m = cap && Array.isArray(cap.media) ? cap.media.find((x) => x && typeof x.url === "string" && /^https?:\/\//i.test(x.url)) : null;
  if (!m) {
    kino2.log("[latino]", "voe capture", "no media");
    return null;
  }
  const mime = m.mime || (/\.mp4(?:[?#]|$)/i.test(m.url) ? "video/mp4" : HLS_MIME);
  return { url: m.url, mime, headers: { Referer: embedUrl, ...m.headers || {} } };
}
async function extract6(embedUrl, req, kino2) {
  const log = (...a) => {
    if (kino2) kino2.log("[latino]", "voe", ...a);
  };
  const first = await req(embedUrl, { headers: { Referer: embedUrl } });
  if (!first.ok) {
    log("embed", first.status);
    return null;
  }
  let html = first.text();
  const next = redirectOf(html);
  if (next) {
    if (!fetchAllowed(kino2, next)) {
      if (canCapture2(kino2)) return capture(embedUrl, req, kino2);
      log("rotating host, no browser");
      return null;
    }
    try {
      const r = await req(next, { headers: { Referer: embedUrl } });
      if (!r.ok) {
        log("player", r.status);
        return null;
      }
      html = r.text();
    } catch (e) {
      if (!(e && e.code === "host_not_allowed")) throw e;
      if (canCapture2(kino2)) return capture(embedUrl, req, kino2);
      log("host_not_allowed");
      return null;
    }
  }
  const j = /<script type="application\/json">\s*\["([^"]+)"\]/.exec(html);
  if (j) {
    try {
      const d = decodeVoe(j[1]);
      const url = d.source || d.direct_access_url;
      if (url) return { url, mime: /\.mp4/.test(url) ? "video/mp4" : HLS_MIME, headers: { Referer: embedUrl } };
    } catch (_) {
    }
  }
  const h = /'hls'\s*:\s*'([^']+)'/.exec(html) || /(https?:\/\/[^"'\s]+\.mp4[^"'\s]*)/.exec(html);
  if (!h) {
    log("no stream in page");
    return null;
  }
  return { url: h[1], headers: { Referer: embedUrl } };
}

// src/extractors/okru.js
var okru_exports = {};
__export(okru_exports, {
  HOSTS: () => HOSTS7,
  extract: () => extract7,
  playerMetadata: () => playerMetadata,
  renditions: () => renditions,
  unescapeAttr: () => unescapeAttr
});
var HOSTS7 = ["ok.ru"];
var HEIGHT_OF = { mobile: 144, lowest: 240, low: 360, sd: 480, hd: 720, full: 1080, quad: 1440, ultra: 2160 };
var HEADERS = { Referer: "https://ok.ru/" };
var ENTITIES = { quot: '"', amp: "&", apos: "'", lt: "<", gt: ">" };
function unescapeAttr(value) {
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCharCode(n) : all;
    }
    return ENTITIES[code.toLowerCase()] ?? all;
  });
}
var parse = (text) => {
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
};
function playerMetadata(html) {
  const attr = /\bdata-options\s*=\s*"([^"]*)"/.exec(html || "");
  if (!attr) return null;
  const options = parse(unescapeAttr(attr[1]));
  const meta = options && options.flashvars && options.flashvars.metadata;
  if (typeof meta === "string") return parse(meta);
  return meta && typeof meta === "object" ? meta : null;
}
var order = (h) => h == null ? 99999 : h <= 1080 ? 1080 - h : 1e3 + h;
function renditions(meta) {
  const list = meta && Array.isArray(meta.videos) ? meta.videos : [];
  return list.filter((v) => v && typeof v.url === "string" && /^https?:\/\//i.test(v.url) && !v.disallowed).map((v) => {
    const name = String(v.name || "").toLowerCase();
    return { name, height: HEIGHT_OF[name] ?? null, url: v.url };
  }).filter((v) => v.height !== HEIGHT_OF.mobile).sort((a, b) => order(a.height) - order(b.height));
}
async function extract7(embedUrl, req, kino2) {
  const r = await req(embedUrl, { headers: { Accept: "text/html", ...HEADERS } });
  if (!r.ok) return miss(kino2, "okru", "status " + r.status);
  const meta = playerMetadata(r.text());
  if (!meta) return miss(kino2, "okru", "no player settings (removed or restricted video)");
  const [best] = renditions(meta);
  if (best) return { url: best.url, mime: "video/mp4", headers: HEADERS, ...best.height ? { quality: best.height + "p" } : {} };
  const hls = typeof meta.hlsManifestUrl === "string" && /^https?:\/\//i.test(meta.hlsManifestUrl) ? meta.hlsManifestUrl : null;
  return hls ? { url: hls, mime: HLS_MIME, headers: HEADERS } : miss(kino2, "okru", "no renditions");
}

// src/extractors/nupload.js
var nupload_exports = {};
__export(nupload_exports, {
  HOSTS: () => HOSTS8,
  extract: () => extract8
});
var HOSTS8 = ["nupload.me", "nupload.my"];
async function extract8(embedUrl, req, kino2) {
  const origin = new URL(embedUrl).origin;
  const r = await req(embedUrl, { headers: { Referer: origin + "/" } });
  if (!r.ok) return miss(kino2, "nupload", "status " + r.status);
  const html = r.text();
  const arr = /([A-Za-z]+)\.forEach\s*\(function\s+\w+\s*\(value\)\s*\{[^}]+atob/.exec(html);
  if (!arr) return miss(kino2, "nupload", "no encoded address");
  const name = arr[1];
  const off = new RegExp(name + "\\.forEach[^-]+-\\s*(\\d+)").exec(html);
  const list = new RegExp("var\\s+" + name + "\\s*=\\s*(\\[[^\\]]+\\])").exec(html);
  const sesz = /var sesz\s*=\s*"([^"]+)"/.exec(html);
  if (!off || !list || !sesz) return miss(kino2, "nupload", "encoded address incomplete");
  let path = "";
  for (const v of JSON.parse(list[1])) {
    path += String.fromCharCode(parseInt(atob(v).replace(/\D/g, ""), 10) - parseInt(off[1], 10));
  }
  let url;
  try {
    url = new URL(path + "?s=" + sesz[1], origin).href;
  } catch (_) {
    return miss(kino2, "nupload", "bad address");
  }
  return /^https:\/\//i.test(url) ? { url, headers: { Referer: origin + "/", Origin: origin } } : miss(kino2, "nupload", "not https");
}

// src/extractors/byse.js
var byse_exports = {};
__export(byse_exports, {
  HOSTS: () => HOSTS9,
  b64urlToHex: () => b64urlToHex,
  extract: () => extract9
});
var HOSTS9 = ["filemoon.sx", "filemoon.link", "byse.sx", "bysezoxexe.com", "bysezejataos.com", "bysebuho.com", "bysevepoin.com", "byseqekaho.com"];
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64urlToHex(s) {
  const text = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  let bits = 0, acc = 0, hex = "";
  for (const ch of text) {
    const v = B64.indexOf(ch);
    if (v < 0) return null;
    acc = acc << 6 | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      hex += (acc >> bits & 255).toString(16).padStart(2, "0");
      acc &= (1 << bits) - 1;
    }
  }
  return hex;
}
var codeOf = (url) => new URL(url).pathname.replace(/\/+$/, "").split("/").pop();
async function extract9(embedUrl, req, kino2) {
  let u;
  try {
    u = new URL(embedUrl);
  } catch (_) {
    return null;
  }
  const code = codeOf(embedUrl);
  if (!/^[\w-]{4,40}$/.test(code)) return miss(kino2, "byse", "no code");
  const d = await req(u.origin + "/api/videos/" + code + "/embed/details", { headers: { Accept: "application/json", Referer: u.origin + "/" } });
  if (!d.ok) return miss(kino2, "byse", "details " + d.status);
  const frame = d.json() && d.json().embed_frame_url;
  let f;
  try {
    f = new URL(frame);
  } catch (_) {
    return miss(kino2, "byse", "no frame");
  }
  const p = await req(f.origin + "/api/videos/" + codeOf(frame) + "/embed/playback", {
    headers: { Accept: "*/*", Referer: frame, "x-embed-parent": embedUrl }
  });
  if (!p.ok) return miss(kino2, "byse", "playback " + p.status);
  const pb = p.json() && p.json().playback;
  if (!pb || !Array.isArray(pb.key_parts) || pb.key_parts.length < 2) return miss(kino2, "byse", "no key");
  const key = b64urlToHex(pb.key_parts[0]) + b64urlToHex(pb.key_parts[1]);
  const iv = b64urlToHex(pb.iv);
  const data = b64urlToHex(pb.payload);
  if (!/^[0-9a-f]+$/.test(key + (iv || "x") + (data || "x"))) return miss(kino2, "byse", "bad key material");
  const alg = key.length === 32 ? "aes-128-gcm" : key.length === 48 ? "aes-192-gcm" : key.length === 64 ? "aes-256-gcm" : null;
  if (!alg) return miss(kino2, "byse", "key of " + key.length / 2 + " bytes");
  let json;
  try {
    json = kino2.crypto.decrypt(alg, { key, iv, data, keyEncoding: "hex", ivEncoding: "hex", inputEncoding: "hex" });
  } catch (_) {
    return miss(kino2, "byse", "decrypt failed");
  }
  let sources;
  try {
    sources = JSON.parse(json.replace(/^﻿/, "")).sources;
  } catch (_) {
    return miss(kino2, "byse", "bad playback json");
  }
  const url = Array.isArray(sources) && sources[0] && sources[0].url;
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return miss(kino2, "byse", "no source");
  return { url, mime: HLS_MIME, headers: { Referer: u.origin + "/" } };
}

// src/extractors/uqload.js
var uqload_exports = {};
__export(uqload_exports, {
  HOSTS: () => HOSTS10,
  extract: () => extract10,
  sourceOf: () => sourceOf
});
var HOSTS10 = ["uqload.com", "uqload.co", "uqload.cx", "uqload.bz", "uqload.vc", "uqload.is", "uqload.io", "uqload.net"];
function sourceOf(text) {
  const m = /sources\s*:\s*\[\s*(?:\{\s*file\s*:\s*)?["'](https:[^"']+)["']/.exec(text || "");
  return m ? m[1] : null;
}
async function extract10(embedUrl, req, kino2) {
  const u = new URL(embedUrl);
  const html = await pageText(req, u.href, { Referer: u.origin + "/" }, kino2, "uqload");
  if (html == null) return null;
  const url = findIn(html, sourceOf);
  if (!url) return miss(kino2, "uqload", "no source in page");
  return { url, mime: /\.m3u8(\?|$)/i.test(url) ? HLS_MIME : "video/mp4", headers: { Referer: u.origin + "/" } };
}

// src/extractors/streamtape.js
var streamtape_exports = {};
__export(streamtape_exports, {
  HOSTS: () => HOSTS11,
  addressOf: () => addressOf,
  extract: () => extract11
});
var HOSTS11 = ["streamtape.com", "streamtape.net", "streamtape.xyz", "streamtape.to", "shavetape.cash", "watchadsontape.com", "tapewithadblock.org", "strtape.cloud", "strcloud.link", "stape.fun"];
function addressOf(text) {
  const line = /botlink'\)\.innerHTML\s*=\s*([^\n]*)/.exec(text || "");
  if (!line) return null;
  const head = /^\s*(?:'([^']*)'|"([^"]*)")/.exec(line[1]);
  if (!head) return null;
  let out = head[1] ?? head[2];
  const rest = line[1].slice(head[0].length);
  const part = /\+\s*\(\s*(?:'([^']*)'|"([^"]*)")\s*\)((?:\s*\.substring\(\s*\d+\s*\))*)/g;
  let m;
  while (m = part.exec(rest)) {
    let s = m[1] ?? m[2];
    for (const n of m[3].matchAll(/\.substring\(\s*(\d+)\s*\)/g)) s = s.substring(Number(n[1]));
    out += s;
  }
  if (out.startsWith("//")) out = "https:" + out;
  return /^https:\/\/[^/]+\/get_video\?/.test(out) ? out : null;
}
async function extract11(embedUrl, req, kino2) {
  const u = new URL(embedUrl);
  const html = await pageText(req, u.href, { Referer: u.origin + "/" }, kino2, "streamtape");
  if (html == null) return null;
  const url = addressOf(html);
  if (!url) return miss(kino2, "streamtape", "no address in page");
  return { url: url + "&stream=1", mime: "video/mp4", headers: { Referer: u.origin + "/" } };
}

// src/extractors/dood.js
var dood_exports = {};
__export(dood_exports, {
  HOSTS: () => HOSTS12,
  extract: () => extract12,
  passPath: () => passPath
});
var HOSTS12 = [
  "dood.la",
  "dood.yt",
  "dood.to",
  "dood.so",
  "dood.ws",
  "dood.pm",
  "dood.wf",
  "dood.re",
  "dood.cx",
  "dood.sh",
  "dood.li",
  "dood.watch",
  "doodstream.com",
  "dooood.com",
  "doods.pro",
  "d0000d.com",
  "d000d.com",
  "ds2play.com",
  "ds2video.com",
  "dsvplay.com",
  "vide0.net",
  "myvidplay.com",
  "playmogo.com"
];
var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function passPath(html) {
  const m = /\/pass_md5\/[\w\-/]+/.exec(html || "");
  return m ? m[0] : null;
}
async function extract12(embedUrl, req, kino2) {
  const u = new URL(embedUrl.replace("/d/", "/e/"));
  const page = await req(u.href, { headers: { Referer: u.origin + "/" } });
  const path = page.ok ? passPath(page.text()) : null;
  if (!path) return captureMedia(u.href, req, kino2, "dood");
  const base = await req(u.origin + path, { headers: { Referer: u.href } });
  const head = base.ok ? base.text().trim() : "";
  if (!/^https:\/\//.test(head)) return captureMedia(u.href, req, kino2, "dood");
  let rand = "";
  for (let i = 0; i < 10; i++) rand += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  const token = path.split("/").pop();
  return { url: head + rand + "?token=" + token + "&expiry=" + Date.now(), mime: "video/mp4", headers: { Referer: u.origin + "/" } };
}

// src/extractors/mixdrop.js
var mixdrop_exports = {};
__export(mixdrop_exports, {
  HOSTS: () => HOSTS13,
  extract: () => extract13,
  wurlOf: () => wurlOf
});
var HOSTS13 = ["mixdrop.top", "mixdrop.co", "mixdrop.to", "mixdrop.ch", "mixdrop.ag", "mixdrop.bz", "mixdrop.sx", "mixdrop.gl", "mxdrop.click", "mxcontent.net", "m1xdrop.com"];
function wurlOf(text) {
  const m = /wurl\s*=\s*"((?:https?:)?\/\/[^"]+)"/.exec(text || "");
  return m ? m[1] : null;
}
async function extract13(embedUrl, req, kino2) {
  const u = new URL(embedUrl.replace("/f/", "/e/"));
  const html = await pageText(req, u.href, { Referer: u.origin + "/" }, kino2, "mixdrop");
  if (html == null) return null;
  const raw = findIn(html, wurlOf);
  if (!raw) return miss(kino2, "mixdrop", "no wurl in page");
  const url = raw.startsWith("//") ? "https:" + raw : raw;
  if (!/^https:\/\//.test(url)) return miss(kino2, "mixdrop", "not https");
  return { url, mime: "video/mp4", headers: { Referer: u.origin + "/" } };
}

// src/extractors/mp4upload.js
var mp4upload_exports = {};
__export(mp4upload_exports, {
  HOSTS: () => HOSTS14,
  extract: () => extract14,
  srcOf: () => srcOf
});
var HOSTS14 = ["mp4upload.com"];
function srcOf(text) {
  const m = /player\.src\(\s*"([^"]+)"/.exec(text || "") || /player\.src\(\s*\{[\s\S]*?\bsrc\s*:\s*"([^"]+)"/.exec(text || "");
  return m ? m[1] : null;
}
async function extract14(embedUrl, req, kino2) {
  const id = /mp4upload\.com\/(?:embed-)?([A-Za-z0-9]+)/.exec(embedUrl);
  const page = id ? "https://www.mp4upload.com/embed-" + id[1] + ".html" : embedUrl;
  const html = await pageText(req, page, { Referer: "https://www.mp4upload.com/" }, kino2, "mp4upload");
  if (html == null) return null;
  const url = findIn(html, srcOf);
  if (!url || !/^https:\/\//.test(url)) return miss(kino2, "mp4upload", "no source in page");
  return { url, mime: /\.m3u8(\?|$)/i.test(url) ? "application/vnd.apple.mpegurl" : "video/mp4", headers: { Referer: "https://www.mp4upload.com/" } };
}

// src/extractors/hexload.js
var hexload_exports = {};
__export(hexload_exports, {
  HOSTS: () => HOSTS15,
  extract: () => extract15,
  formOf: () => formOf
});
var HOSTS15 = ["hexload.com"];
function formOf(html) {
  const block = /data\s*:\s*\{([^}]*)\}/.exec(html || "");
  if (!block) return null;
  const out = {};
  for (const m of block[1].matchAll(/(\w+)\s*:\s*['"]([\w-]+)['"]/g)) out[m[1]] = m[2];
  return Object.keys(out).length ? out : null;
}
async function extract15(embedUrl, req, kino2) {
  const u = new URL(embedUrl);
  const html = await pageText(req, u.href, { Referer: u.origin + "/" }, kino2, "hexload");
  if (html == null) return null;
  const form = formOf(html);
  if (!form) return miss(kino2, "hexload", "no request form in page");
  const r = await req(u.origin + "/download", { method: "POST", body: { form }, headers: { Referer: u.href, Accept: "application/json" } });
  if (!r.ok) return miss(kino2, "hexload", "download " + r.status);
  const j = r.json();
  const url = j && j.result && j.result.url;
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return miss(kino2, "hexload", "no address");
  return { url, mime: /\.m3u8(\?|$)/i.test(url) ? "application/vnd.apple.mpegurl" : "video/mp4", headers: { Referer: u.origin + "/" } };
}

// src/extractors/savefiles.js
var savefiles_exports = {};
__export(savefiles_exports, {
  HOSTS: () => HOSTS16,
  extract: () => extract16
});
var HOSTS16 = ["savefiles.com", "streamhls.to"];
async function extract16(embedUrl, req, kino2) {
  return captureMedia(embedUrl, req, kino2, "savefiles");
}

// src/extractors/index.js
var TABLE = { goodstream: goodstream_exports, vimeos: vimeos_exports, streamwish: streamwish_exports, vidhide: vidhide_exports, fastream: fastream_exports, voe: voe_exports, okru: okru_exports, nupload: nupload_exports, byse: byse_exports, uqload: uqload_exports, streamtape: streamtape_exports, dood: dood_exports, mixdrop: mixdrop_exports, mp4upload: mp4upload_exports, hexload: hexload_exports, savefiles: savefiles_exports };
function extractorFor(embedUrl) {
  let host2;
  try {
    host2 = new URL(embedUrl).hostname.replace(/^www\./, "");
  } catch (_) {
    return null;
  }
  for (const [name, mod] of Object.entries(TABLE)) {
    if (mod.HOSTS.some((h) => host2 === h || host2.endsWith("." + h))) return { name, extract: mod.extract };
  }
  return null;
}
var HOSTS17 = Object.values(TABLE).flatMap((m) => m.HOSTS);

// src/site.js
var SITE = "https://latanime.org";
var HTTPS = /^https:\/\//;
var decode = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
var absolute2 = (href) => {
  const h = String(href || "").trim();
  if (h.startsWith("//")) return "https:" + h;
  if (h.startsWith("/")) return SITE + h;
  return h;
};
function parseAnime(html) {
  const t2 = String(html || "");
  const title = /<h2[^>]*>([^<]+)</.exec(t2);
  if (!title) return null;
  const poster = /class="serieimgficha"[\s\S]*?<img[^>]*?(?:data-src|src)="([^"]+)"/.exec(t2);
  const og = /<meta property="og:image" content="([^"]+)"/.exec(t2);
  const overview = /<p class="my-2 opacity-75">([\s\S]*?)<\/p>/.exec(t2);
  const genres = [...t2.matchAll(/href="[^"]*\/genero\/[\w-]+"[^>]*>\s*<div class="btn">([^<]+)</g)].map((m) => decode(m[1])).filter(Boolean);
  const episodes2 = [];
  const seen = /* @__PURE__ */ new Set();
  for (const m of t2.matchAll(/<a href="[^"]*\/ver\/([\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    const label = decode(m[2].replace(/<img[^>]*>/g, "").replace(/<[^>]+>/g, " "));
    const num = /(?:cap[ií]tulo|episodio)\s*(\d+(?:\.\d+)?)/i.exec(label) || /episodio-(\d+)/.exec(m[1]);
    const still = /data-src="([^"]+)"/.exec(m[2]);
    episodes2.push({
      ref: m[1],
      number: num ? Number(num[1]) : episodes2.length + 1,
      title: label.slice(0, 120),
      ...still && HTTPS.test(absolute2(still[1])) ? { still: absolute2(still[1]) } : {}
    });
  }
  const p = poster ? absolute2(poster[1]) : "";
  const b = og ? absolute2(og[1]) : "";
  return {
    title: decode(title[1]).slice(0, 120),
    overview: overview ? decode(overview[1].replace(/Ver menos/g, "")).slice(0, 1e3) : "",
    ...HTTPS.test(p) ? { poster: p } : {},
    ...HTTPS.test(b) ? { backdrop: b } : {},
    genres: genres.slice(0, 12),
    ongoing: /btn-estado estreno/.test(t2),
    episodes: episodes2
  };
}
function parsePlayers(html) {
  const out = [];
  for (const m of String(html || "").matchAll(/data-player="([^"]+)"[^>]*>([^<]*)</g)) {
    let link;
    try {
      link = atob(m[1]);
    } catch (_) {
      continue;
    }
    link = unwrap(link);
    if (HTTPS.test(link)) out.push({ name: decode(m[2]).slice(0, 30) || "servidor", link });
  }
  return out;
}
var WRAPPERS = ["https://monoschinos2.com/reproductor?url=", "https://mojon.latanime.org/aqua/fn?url="];
var MIRRORS = [["https://hglink.to", "https://streamwish.to"], ["https://swdyu.com", "https://streamwish.to"], ["https://mivalyo.com", "https://vidhidepro.com"], ["https://filemoon.link", "https://filemoon.sx"]];
function unwrap(link) {
  let l = String(link || "").trim();
  for (const w of WRAPPERS) if (l.startsWith(w)) l = l.slice(w.length);
  for (const [from, to] of MIRRORS) if (l.startsWith(from)) l = to + l.slice(from.length);
  return l;
}
var seriesOfEpisode = (ref) => String(ref || "").replace(/-(?:episodio|capitulo)-\d+(?:-\d+)?$/, "");

// src/ui/caps.js
var dp = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 400) : 0;
};
function caps(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const list = Array.isArray(c.caps) ? c.caps : [];
  const i = c.insets && typeof c.insets === "object" ? c.insets : {};
  return {
    immersive: list.includes("immersive"),
    focusDetails: list.includes("focusDetails"),
    searchHere: list.includes("searchHere"),
    focusLogo: list.includes("focusLogo"),
    insets: { top: dp(i.top), bottom: dp(i.bottom), left: dp(i.left), right: dp(i.right) }
  };
}

// src/ui/brand.js
var WORDMARK = "data:image/png;base64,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";
var WORDMARK_ASPECT = "45:16";
var wordmark = () => WORDMARK;
var SCRIM_DOWN = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABAAAAABACAYAAACECgX8AAABnUlEQVR42u3cQQ0AIQxFwQJdFCAB/xrRQMJh08xI4PjyS8u1AwAAAKgtI6J5BgAAABAAAAAAgAIBoHsGAAAAqB8AhmcAAAAACwAAAABAAAAAAACcAAAAAAACAAAAACAAAAAAAAIAAAAAIAAAAAAAAgAAAAAIAAAAAECpAJCeAQAAACwAAAAAAAEAAAAAcAIAAAAACAAAAACAEwAAAADAAgAAAAAQAAAAAAAnAAAAAGABAAAAAAgAAAAAgAAAAAAACAAAAACAAAAAAAAIAAAAAMB9APg8AwAAAFgAAAAAAAIAAAAAIAAAAAAA/gAAAAAALAAAAAAAAQAAAABwAgAAAABYAAAAAIAFAAAAAGABAAAAAFgAAAAAABYAAAAAgAUAAAAAIAAAAAAATgAAAAAACwAAAAAQAAAAAAABAAAAABAAAAAAAJ8AAgAAABYAAAAAgAAAAAAACAAAAACAAAAAAAACAAAAACAAAAAAAAIAAAAAIAAAAAAAfwgA0zMAAACABQAAAAAgAAAAAAACAAAAACAAAAAAAD4BBAAAAB44DBkCOYP3n3QAAAAASUVORK5CYII=";
var scrimDown = () => SCRIM_DOWN;

// src/ui/shell.js
var PILL_TOP = 8;
var PILL_H = 48;
var SEARCH_RIGHT = 56;
var TV_RIGHT = 96;
var SIZES = [16, 24, 32, 40, 48, 64, 80, 96, 120, 160, 200, 240, 320, 400, 480, 560, 640];
var SPACES = [0, 4, 8, 12, 16, 24, 32, 48];
var snap = (n) => SIZES.find((x) => x >= n) || SIZES[SIZES.length - 1];
var sp = (n) => {
  const v = SPACES.find((x) => x >= n);
  return v === void 0 ? SPACES[SPACES.length - 1] : v;
};
var SECTIONS = [
  { id: "inicio", label: "Inicio", labelEn: "Home" },
  { id: "envivo", label: "En Vivo", labelEn: "Live TV" },
  { id: "series", label: "Series", labelEn: "Series" },
  { id: "peliculas", label: "Pel\xEDculas", labelEn: "Movies" },
  { id: "generos", label: "G\xE9neros", labelEn: "Genres" }
];
var NAV_RE = /^nav\.(inicio|envivo|series|peliculas|generos|menu)$/;
var navSection = (name) => {
  const m = typeof name === "string" ? NAV_RE.exec(name) : null;
  return m ? m[1] : null;
};
var isSection = (id) => id === "menu" || SECTIONS.some((s) => s.id === id);
var searchGo = (c) => c.searchHere ? { go: { search: { q: "" } } } : { go: { searchScreen: true } };
var twin = (es, en, k = "labelText") => ({ [k]: es, [k + "En"]: en });
var mark = (h) => ({ type: "Image", key: "wordmark", url: wordmark(), aspect: WORDMARK_ASPECT, fit: "contain", h, alt: "Animax Latino", altEn: "Animax Latino" });
var iconButton = (key, icon, es, en, onPressed) => ({ type: "IconButton", key, icon, ...twin(es, en), ...twin(es, en, "tooltip"), onPressed });
function pill(top, left) {
  return {
    type: "Row",
    key: "menuPill",
    gap: 4,
    crossAxisAlignment: "center",
    padding: { top: 0, bottom: 0, start: 12, end: 8 },
    h: PILL_H,
    radius: "full",
    background: "surface",
    onTap: "nav.menu",
    ...twin("Men\xFA", "Menu", "tooltip"),
    positioned: { top, left },
    children: [mark(24), { type: "Icon", key: "pillChevron", name: "expand_more" }]
  };
}
function searchHolder(top, right, SEARCH) {
  return {
    type: "Stack",
    key: "searchHolder",
    w: PILL_H,
    h: PILL_H,
    radius: "full",
    background: "surface",
    positioned: { top, right },
    children: [iconButton("searchButton", "search", "Buscar", "Search", SEARCH)]
  };
}
function tvNav(section, SEARCH) {
  const item = (id, label, labelEn, onPressed) => ({ type: "TextButton", key: "nav-" + id, ...twin(label, labelEn), onPressed, ...id === section ? { selected: true } : {} });
  const s = (id) => SECTIONS.find((x) => x.id === id);
  const go = (id) => item(id, s(id).label, s(id).labelEn, "nav." + id);
  return { type: "Row", key: "tvNav", gap: 8, crossAxisAlignment: "center", children: [
    { ...mark(32), key: "tvWordmark" },
    go("inicio"),
    go("envivo"),
    go("series"),
    go("peliculas"),
    go("generos"),
    item("search", "Buscar", "Search", SEARCH),
    item("menu", "M\xE1s", "More", "nav.menu")
  ] };
}
function shell(ctx, { section = "inicio", body, root = {}, inset = true, back = [], leading } = {}) {
  const c = caps(ctx);
  const SEARCH = searchGo(c);
  const tv = ctx && ctx.device === "tv";
  const nodes = Array.isArray(body) ? body : [body];
  const { insets } = c;
  const top = insets.top + PILL_TOP;
  const fill = { top: 0, left: 0, right: 0, bottom: 0 };
  if (c.immersive) {
    const head = tv ? PILL_TOP + 56 : top + PILL_H + PILL_TOP;
    const content = inset ? [{ type: "Column", key: "cineBody", positioned: fill, children: [
      { type: "Spacer", key: "cineTop", h: snap(head) },
      { type: "Column", key: "cineContent", flex: 1, padding: { start: sp(insets.left), end: sp(insets.right), bottom: sp(insets.bottom) }, children: nodes }
    ] }] : nodes;
    const floating = tv ? [{ ...tvNav(section, SEARCH), positioned: { top: PILL_TOP + insets.top, left: 48 + insets.left, right: TV_RIGHT + insets.right } }] : [pill(top, insets.left + 12), searchHolder(top, insets.right + SEARCH_RIGHT, SEARCH)];
    return { type: "Scaffold", ...c.immersive ? { immersive: true } : {}, ...root, body: { type: "Stack", key: "cine", children: [...back, ...content, ...floating] } };
  }
  if (tv) {
    return { type: "Scaffold", ...root, body: { type: "Column", key: "cine", children: [tvNav(section, SEARCH), { type: "Column", key: "cineContent", flex: 1, children: nodes }] } };
  }
  const appBar = {
    type: "AppBar",
    mergeWithKinoBar: true,
    dense: true,
    divider: false,
    leading: { type: "IconButton", key: "close", icon: "arrow_back", ...twin("Atr\xE1s", "Back"), onPressed: leading || root.onBack || { go: { close: true } } },
    title: mark(32),
    actions: [
      iconButton("menuButton", "list", "Men\xFA", "Menu", "nav.menu"),
      iconButton("searchButton", "search", "Buscar", "Search", SEARCH),
      iconButton("settingsButton", "settings", "Ajustes", "Settings", "openSettings")
    ]
  };
  return { type: "Scaffold", ...root, appBar, body: { type: "Column", key: "cine", children: nodes } };
}

// src/ui/cine.js
var MAX_HERO = 5;
var HERO_H = 480;
var MAX_RAILS = 10;
var MAX_RAIL_ITEMS = 20;
var HTTPS2 = /^https:\/\//;
var twin2 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var slugKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, "_");
var titleGo = (c) => ({ ref: c.ref, kind: c.kind, id: c.id, title: c.title });
var KIND = { movie: ["Pel\xEDcula", "Movie"], series: ["Serie", "Series"] };
function lineOf(c) {
  const [kes, ken] = KIND[c.kind] || KIND.series;
  const g = Array.isArray(c.genres) && c.genres.length ? c.genres[0] : null;
  return {
    sub: [kes, c.year, g].filter(Boolean).join(" \xB7 "),
    subEn: [ken, c.year, g].filter(Boolean).join(" \xB7 ")
  };
}
function heroSlides(rows) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  rows.forEach((row) => row.items.forEach((c) => {
    if (out.length >= MAX_HERO || seen.has(c.id)) return;
    const image = c.backdrop && HTTPS2.test(c.backdrop) ? c.backdrop : c.poster && HTTPS2.test(c.poster) ? c.poster : null;
    if (!image) return;
    seen.add(c.id);
    const l = lineOf(c);
    out.push({
      id: c.id,
      ref: c.ref,
      kind: c.kind,
      title: c.title,
      backdrop: image,
      overview: c.overview,
      ...l,
      tag: out.length === 0 ? "DESTACADO" : "POPULAR",
      tagEn: out.length === 0 ? "FEATURED" : "POPULAR"
    });
  }));
  return out;
}
var FILL = { top: 0, left: 0, right: 0, bottom: 0 };
function slide(s, c) {
  const pad = (side) => 20 + c.insets[side];
  const text = typeof s.overview === "string" && s.overview.trim() ? s.overview.trim().slice(0, 160) : "";
  return { type: "Stack", key: "slide-" + s.id, h: HERO_H, onTap: { go: { title: titleGo(s) } }, children: [
    { type: "Image", key: "slideImage-" + s.id, url: s.backdrop, fit: "cover", h: HERO_H, alt: s.title, altEn: s.title, positioned: FILL },
    { type: "Image", key: "scrim-" + s.id, url: scrimDown(), fit: "cover", h: 240, alt: "", altEn: "", positioned: { left: 0, right: 0, bottom: 0, height: 240 } },
    { type: "Column", key: "slideText-" + s.id, gap: 12, positioned: { left: pad("left"), right: pad("right"), bottom: 16 }, children: [
      { type: "Row", key: "slideTagBox-" + s.id, alignSelf: "start", padding: { x: 8, y: 4 }, radius: "small", background: "primary", children: [
        { type: "Text", key: "slideTag-" + s.id, style: "label", bold: true, ...twin2(s.tag, s.tagEn) }
      ] },
      { type: "Text", key: "slideTitle-" + s.id, style: "h1", bold: true, maxLines: 2, text: s.title, textEn: s.title },
      { type: "Text", key: "slideSub-" + s.id, style: "caption", color: "muted", maxLines: 1, text: s.sub, textEn: s.subEn },
      ...text ? [{ type: "Text", key: "slideOv-" + s.id, style: "caption", color: "muted", maxLines: 2, text, textEn: text }] : [],
      { type: "Row", key: "slideButtons-" + s.id, gap: 8, crossAxisAlignment: "center", children: [
        { type: "ElevatedButton", key: "watch-" + s.id, flex: 1, icon: "play", ...twin2("Ver ahora", "Watch now", "labelText"), onPressed: { go: { play: titleGo(s) } } },
        { type: "TextButton", key: "info-" + s.id, ...twin2("M\xE1s info", "More info", "labelText"), onPressed: { go: { title: titleGo(s) } } }
      ] }
    ] }
  ] };
}
function heroView(ctx, slides) {
  const c = caps(ctx);
  const nodes = slides.map((s) => slide(s, c));
  return nodes.length === 1 ? nodes[0] : { type: "PageView", key: "hero" + nodes.length, autoPlayMs: 6e3, h: HERO_H, children: nodes };
}
var heroSkeleton = () => ({ type: "Skeleton", key: "heroSkeleton", shape: "block", height: HERO_H });
function railNode(row) {
  const items = row.items.slice(0, MAX_RAIL_ITEMS);
  const all = items.every((i) => i.backdrop);
  const shaped = items.map((i) => all || !i.backdrop ? i : (({ backdrop, ...rest }) => rest)(i));
  return { type: "titleRail", key: "rail-" + slugKey(row.id), title: row.title, titleEn: row.titleEn || row.title, ...row.ref ? { ref: row.ref } : {}, items: shaped };
}
var railSkeleton = (n) => ({ type: "Column", key: "skel" + n, gap: 8, children: [
  { type: "Skeleton", key: `skelT${n}`, shape: "line", width: 120 },
  { type: "Row", key: `skelR${n}`, gap: 12, children: [1, 2, 3].map((i) => ({ type: "Skeleton", key: `sk${n}c${i}`, shape: "card", flex: 1 })) }
] });
function sectionView(ctx, data, { section = "inicio", root = {}, failed = false } = {}) {
  const c = caps(ctx);
  const side = { top: 0, bottom: 0, start: sp(16 + c.insets.left), end: sp(16 + c.insets.right) };
  const rows = data && Array.isArray(data.rows) ? data.rows.filter((r) => r.items && r.items.length) : [];
  const slides = rows.length ? heroSlides(rows) : [];
  const head = slides.length ? heroView(ctx, slides) : data || failed ? { type: "Spacer", key: "heroGap", h: snap(c.insets.top + 56) } : heroSkeleton();
  const body = [];
  if (rows.length) body.push(...rows.slice(0, MAX_RAILS).map(railNode));
  else if (failed) body.push({ type: "MaterialBanner", key: "loadFailed", role: "error", ...twin2("No pudimos cargar el cat\xE1logo.", "We could not load the catalog."), action: { labelText: "Reintentar", labelTextEn: "Retry", onTap: "retry" } });
  else body.push(railSkeleton(1), railSkeleton(2));
  const scroll = {
    type: "SingleChildScrollView",
    key: "cine-scroll-" + section,
    ...c.immersive ? { positioned: { top: 0, left: 0, right: 0, bottom: 0 } } : { flex: 1 },
    children: [
      head,
      { type: "Column", key: "cineRows", gap: 24, padding: side, crossAxisAlignment: "stretch", children: body },
      { type: "Spacer", key: "cineEnd", h: snap(c.insets.bottom + 16) }
    ]
  };
  return shell(ctx, { section, body: scroll, root, inset: false });
}
var SUPPORT_URL = "https://ko-fi.com/xuperplugins";
function menuView(ctx) {
  const row = (s) => ({ type: "ListTile", key: "menu-" + s.id, ...twin2(s.label, s.labelEn, "title"), leadingIcon: iconOf(s.id), onTap: "nav." + s.id });
  const body = [
    { type: "Text", key: "menuHead", style: "h4", bold: true, ...twin2("Explorar", "Explore") },
    ...SECTIONS.map(row),
    { type: "Divider", key: "menuDiv" },
    { type: "ListTile", key: "menu-settings", ...twin2("Ajustes", "Settings", "title"), leadingIcon: "settings", onTap: "openSettings" },
    supportNode(ctx && ctx.device === "tv" ? "tv" : "phone")
  ];
  return shell(ctx, {
    section: "menu",
    body: { type: "Column", key: "menuCol", padding: { x: 16, top: 8 }, gap: 8, children: body },
    root: { onBack: "nav.inicio" },
    inset: true,
    leading: "nav.inicio"
  });
}
var iconOf = (id) => ({ inicio: "home", envivo: "tv", series: "video_library", peliculas: "movie", generos: "category" })[id] || "chevron_right";
function supportNode(device) {
  if (device === "tv") return { type: "QrImage", key: "donate", value: SUPPORT_URL, size: "large", labelText: "Ap\xF3yanos", labelTextEn: "Support us" };
  return { type: "ElevatedButton", key: "donate", icon: "heart", labelText: "Ap\xF3yanos", labelTextEn: "Support us", onPressed: { go: { url: { href: SUPPORT_URL } } } };
}
function settingsView(ctx) {
  return shell(ctx, { section: "inicio", body: { type: "Column", key: "settingsCol", padding: { x: 16, top: 8 }, gap: 16, children: [
    { type: "settings", key: "form" },
    { type: "Divider", key: "setDiv" },
    supportNode(ctx && ctx.device === "tv" ? "tv" : "phone")
  ] }, root: { onBack: "back" }, inset: true, leading: "back" });
}

// src/ui/live.js
var twin3 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var hasVideoNode = () => !!(typeof kino !== "undefined" && kino.screen && Array.isArray(kino.screen.widgets) && kino.screen.widgets.includes("video"));
var inlineSyncs = () => !!(typeof kino !== "undefined" && kino.screen && kino.screen.videoStartAtMs === true);
var playGo = (ch) => ({ go: { play: { ref: "live:" + ch.id, kind: "live", title: ch.title } } });
var nowOf = (guide, id) => {
  const t2 = Date.now();
  return (guide && guide.get(id) || []).find((p) => p.start <= t2 && t2 < p.end);
};
var onAirCard = (ch, now) => ({ type: "Card", key: "liveCard", variant: "outlined", children: [{ type: "Column", key: "liveCardIn", padding: 16, gap: 12, crossAxisAlignment: "stretch", children: [
  ...ch.logo ? [{ type: "Image", key: "liveCardLogo", url: ch.logo, fit: "contain", h: 80, alt: ch.title, altEn: ch.title }] : [],
  ...now ? [{ type: "Text", key: "liveCardNow", style: "p", textAlign: "center", maxLines: 2, text: "Ahora: " + now.title, textEn: "Now: " + now.title }] : [],
  { type: "ElevatedButton", key: "liveCardGo", icon: "play", ...twin3("Ver en vivo", "Watch live", "labelText"), onPressed: playGo(ch) }
] }] });
function tile(ch, current, inline, now) {
  const playing = ch.id === current;
  const onTap = inline ? { event: "pickLive", arg: ch.id } : playGo(ch);
  const leading = ch.logo ? { type: "CircleAvatar", key: "av-" + ch.id, image: ch.logo } : { type: "Icon", key: "av-" + ch.id, name: "tv" };
  return {
    type: "ListTile",
    key: "lc-" + ch.id,
    leading,
    title: ch.title,
    titleEn: ch.title,
    ...now ? { subtitle: now.title, subtitleEn: now.title } : playing && inline ? twin3("Reproduciendo", "Playing", "subtitle") : {},
    ...playing ? { selected: true } : {},
    onTap
  };
}
var PAGE = 100;
var liveSkeleton = () => ({ type: "Column", key: "liveSkel", gap: 12, children: [
  { type: "Skeleton", key: "liveSkelV", shape: "block", height: 200 },
  ...[1, 2, 3, 4].map((i) => ({ type: "Skeleton", key: "liveSkelR" + i, shape: "line", width: 240 }))
] });
function liveView(ctx, data, { section = "envivo", root = {}, failed = false, state = {} } = {}) {
  const c = caps(ctx);
  const channels = data && Array.isArray(data.channels) ? data.channels : null;
  const hasVideo = hasVideoNode();
  const body = [];
  if (!channels || !channels.length) {
    if (failed) body.push({ type: "MaterialBanner", key: "liveFail", role: "error", ...twin3("No pudimos cargar los canales.", "We could not load the channels."), action: { labelText: "Reintentar", labelTextEn: "Retry", onTap: "retry" } });
    else body.push(liveSkeleton());
  } else {
    const current = channels.some((x) => x.id === state.channel) ? state.channel : channels[0].id;
    const cur = channels.find((x) => x.id === current);
    const canInline = (ch) => hasVideo && (!ch.animax || inlineSyncs());
    if (cur.animax && !canInline(cur)) body.push(onAirCard(cur, nowOf(data.guide, cur.id)));
    else if (hasVideo) body.push({ type: "video", key: "liveVideo", source: { channel: current }, aspect: "16:9" });
    if (cur) body.push({ type: "Row", key: "liveNow", gap: 8, crossAxisAlignment: "center", children: [
      { type: "Badge", key: "liveTag", text: "EN VIVO", textEn: "LIVE", color: "error" },
      { type: "Text", key: "liveTitle", style: "h4", bold: true, maxLines: 1, text: cur.title, textEn: cur.title }
    ] });
    const cats = [...new Set(channels.map((x) => x.category))];
    const cat = cats.includes(state.liveCat) ? state.liveCat : cur.category;
    const inCat = channels.filter((x) => x.category === cat);
    const pages = Math.ceil(inCat.length / PAGE), page = Math.min(Math.max(0, Number(state.livePage) || 0), pages - 1);
    const turn = (key, es, en, to) => ({ type: "TextButton", key, ...twin3(es, en, "labelText"), onPressed: { event: "livePage", arg: String(to) } });
    body.push({ type: "SingleChildScrollView", key: "liveCatsS", direction: "horizontal", children: [
      { type: "Chips", key: "liveCats", value: cat, onChanged: "liveCat", options: cats.map((x) => ({ value: x, label: x })) }
    ] });
    inCat.slice(page * PAGE, (page + 1) * PAGE).forEach((ch) => body.push(tile(ch, current, canInline(ch), ch.animax && nowOf(data.guide, ch.id))));
    if (pages > 1) body.push({ type: "Row", key: "livePager", gap: 12, mainAxisAlignment: "center", crossAxisAlignment: "center", children: [
      ...page > 0 ? [turn("livePrev", "Anterior", "Previous", page - 1)] : [],
      { type: "Text", key: "livePageT", style: "caption", color: "muted", ...twin3(`P\xE1gina ${page + 1} de ${pages}`, `Page ${page + 1} of ${pages}`) },
      ...page + 1 < pages ? [turn("liveNext", "Siguiente", "Next", page + 1)] : []
    ] });
  }
  const scroll = {
    type: "SingleChildScrollView",
    key: "live-scroll",
    flex: 1,
    children: [{ type: "Column", key: "liveCol", gap: 12, padding: { start: sp(16 + c.insets.left), end: sp(16 + c.insets.right), bottom: sp(16 + c.insets.bottom) }, crossAxisAlignment: "stretch", children: body }]
  };
  return shell(ctx, { section, body: scroll, root, inset: true, leading: "nav.inicio" });
}

// src/paywall.js
var KOFI = "https://ko-fi.com/xuperplugins";
var CAFECITO = "https://cafecito.app/xuperpluginx";
var isSupporter = () => {
  try {
    return !!kino.storage.get("supporter");
  } catch {
    return false;
  }
};
var enter = () => {
  try {
    kino.storage.set("supporter", JSON.stringify({ at: Date.now() }));
  } catch {
  }
};
var twin4 = (es, en, k = "text") => ({ [k]: es, [k + "En"]: en });
var T = {
  title: ["Apoya Animax Latino", "Support Animax Latino"],
  pitch: [
    "Apoyar es voluntario: si Animax Latino te sirve, con lo que quieras, desde 1 d\xF3lar, nos ayudas a mantenerlo vivo para ti y para todos.",
    "Support is voluntary: if Animax Latino is useful to you, any amount from 1 dollar helps keep it alive for you and everyone."
  ],
  support: ["\xBFQuieres apoyar?", "Want to support?"],
  kofi: ["\u2615 Apoyar en Ko-fi", "\u2615 Support on Ko-fi"],
  cafecito: ["\u2615 Apoyar en Cafecito", "\u2615 Support on Cafecito"],
  scan: ["O escanea el c\xF3digo con tu celular:", "Or scan the code with your phone:"],
  enter: ["Ingresar", "Enter"],
  enterHint: ["Puedes entrar ahora, apoyes o no.", "You can come in now, whether you support or not."]
};
function paywallView(ctx) {
  const tv = ctx && ctx.device === "tv";
  const children = [
    { type: "Image", key: "pwMark", url: wordmark(), aspect: WORDMARK_ASPECT, fit: "contain", h: 64, alt: "Animax Latino", altEn: "Animax Latino" },
    { type: "Text", key: "pwTitle", style: "h2", bold: true, textAlign: "center", ...twin4(...T.title) },
    { type: "Card", key: "pwSupportCard", variant: "outlined", children: [{ type: "Column", key: "pwSupportIn", padding: 16, gap: 12, crossAxisAlignment: "center", children: [
      { type: "Text", key: "pwSupport", style: "h4", bold: true, textAlign: "center", ...twin4(...T.support) },
      { type: "Text", key: "pwPitch", style: "p", textAlign: "center", ...twin4(...T.pitch) },
      { type: "ElevatedButton", key: "pwKofi", ...twin4(...T.kofi, "labelText"), onPressed: "pwKofi" },
      { type: "ElevatedButton", key: "pwCafecito", ...twin4(...T.cafecito, "labelText"), onPressed: "pwCafecito" },
      ...tv ? [
        { type: "Text", key: "pwScan", style: "caption", color: "muted", textAlign: "center", ...twin4(...T.scan) },
        { type: "Row", key: "pwQrs", mainAxisAlignment: "center", gap: 24, children: [
          { type: "Column", key: "pwQrK", crossAxisAlignment: "center", gap: 4, children: [
            { type: "QrImage", key: "pwQr", value: KOFI, size: 140 },
            { type: "Text", key: "pwUrl", style: "caption", color: "muted", text: "Ko-fi" }
          ] },
          { type: "Column", key: "pwQrC", crossAxisAlignment: "center", gap: 4, children: [
            { type: "QrImage", key: "pwQr2", value: CAFECITO, size: 140 },
            { type: "Text", key: "pwUrl2", style: "caption", color: "muted", text: "Cafecito" }
          ] }
        ] }
      ] : []
    ] }] },
    { type: "ElevatedButton", key: "pwEnter", ...twin4(...T.enter, "labelText"), onPressed: "pwEnter" },
    { type: "Text", key: "pwEnterHint", style: "caption", color: "muted", textAlign: "center", ...twin4(...T.enterHint) }
  ];
  return {
    type: "Scaffold",
    // TV: no app bar of the plugin's (Kino's own bar, with its close, is shown instead). Kino < 1.1.2 drops the D-pad focus
    // when the enter button turns busy and it lands on the screen's first stop: with the plugin's X there a second OK closed it.
    ...tv ? {} : { appBar: {
      type: "AppBar",
      title: "Animax Latino",
      mergeWithKinoBar: true,
      dense: true,
      leading: { type: "IconButton", icon: "close", onPressed: "close_screen", labelText: "Cerrar", labelTextEn: "Close" }
    } },
    body: { type: "SingleChildScrollView", key: "paywall", children: [{ type: "Column", key: "pwCol", crossAxisAlignment: "center", padding: 24, gap: 16, children }] }
  };
}

// src/rank.js
var NEVER_OFFER = /waaw|netu|hqq\./i;
function offered(url, score) {
  if (NEVER_OFFER.test(String(url || ""))) return false;
  return !(typeof score === "number" && score < 0);
}
async function scoresFromResolver(kino2, urls) {
  if (!Array.isArray(urls) || urls.length === 0) return null;
  try {
    const r = await kino2.plugins.call("resolver", "rank", { urls: urls.slice(0, 64).map(String) });
    const s = r && Array.isArray(r.scores) ? r.scores : null;
    return s && s.length === Math.min(urls.length, 64) ? s : null;
  } catch (_) {
    return null;
  }
}
async function rankServers(kino2, list, urlOf, groupOf = () => 0) {
  const scores = await scoresFromResolver(kino2, list.map(urlOf));
  return list.map((x, i) => ({ x, i, g: groupOf(x), s: scores && i < scores.length ? scores[i] : 0 })).filter((o) => offered(urlOf(o.x), scores && o.i < scores.length ? scores[o.i] : null)).sort((a, b) => a.g - b.g || b.s - a.s || a.i - b.i).map((o) => o.x);
}

// src/live.js
var ANIMAX = "https://animaxlatino.ai.studio";
var CH_TTL = 5 * 60 * 1e3;
var chCache = null;
var chAt = 0;
var DEAD_TTL = 30 * 60 * 1e3;
var deadUntil = /* @__PURE__ */ new Map();
var isDead = (id) => (deadUntil.get(id) || 0) > Date.now();
var abs = (u) => /^https?:\/\//.test(u) ? u : ANIMAX + u;
var hlsMime = (u) => /\.mp4(\?|$)/i.test(u) || /\/api\/stream\?/.test(u) ? "video/mp4" : "application/x-mpegURL";
var logoUrl = (c) => {
  const l = String(c.logo || "");
  if (/^https:\/\//.test(l)) return l;
  if (l.startsWith("/")) return ANIMAX + l;
  return void 0;
};
var catSlug = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "otros";
var CAT_ORDER = ["Anime 24/7", "Doramas 24/7", "Caricaturas & Cl\xE1sicos", "Comedia Animada", "Infantil & Juvenil"];
async function fetchChannels({ stale = false } = {}) {
  if (!chCache || !stale && Date.now() - chAt >= CH_TTL) {
    const r = await kino.fetch(ANIMAX + "/api/tv-channels", { headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) throw kino.error("unavailable", "tv-channels " + r.status);
    const d = await r.json();
    chCache = (d.channels || []).filter((c) => c && c.id && c.verified !== false);
    chAt = Date.now();
  }
  return chCache.filter((c) => !isDead(c.id));
}
async function proxyState(url) {
  try {
    const r = await makeRequester(kino, { budget: 2, maxMs: 6e3 })(url);
    if (r.status === 404 || r.status === 410) return "gone";
    return r.ok && String(await r.text()).includes("#EXTM3U") ? "ok" : "bad";
  } catch (_) {
    return "bad";
  }
}
async function liveCategories() {
  const list = await fetchChannels();
  const present = [...new Set(list.map((c) => c.category).filter(Boolean))];
  const ordered = [...CAT_ORDER.filter((c) => present.includes(c)), ...present.filter((c) => !CAT_ORDER.includes(c))];
  return ordered.map((name) => ({ id: catSlug(name), title: name }));
}
async function liveChannels({ categoryId } = {}) {
  const list = await fetchChannels();
  const inCat = categoryId ? list.filter((c) => catSlug(c.category) === categoryId) : list;
  return inCat.map((c, i) => {
    const logo = logoUrl(c);
    return { id: c.id, title: String(c.name || c.id).slice(0, 120), ref: "live:" + c.id, number: i + 1, ...logo ? { logo } : {} };
  });
}
async function liveScreenChannels() {
  const list = await fetchChannels();
  return list.map((c) => ({ id: c.id, title: String(c.name || c.id).slice(0, 120), category: c.category || "Canales", logo: logoUrl(c), animax: !!c.isAnimaxChannel }));
}
async function fetchGuide() {
  try {
    const r = await kino.fetch(ANIMAX + "/api/animax-tv/schedule?all=1&hours=6", { headers: { Accept: "application/json", "User-Agent": UA } });
    const d = r.ok ? await r.json() : {};
    const skew = (Number(d.serverTimeMs) || Date.now()) - Date.now();
    return new Map((d.schedules || []).map((s) => [s.channelId, (s.items || []).map((i) => ({ start: i.startsAtMs - skew, end: i.endsAtMs - skew, title: String(i.itemTitle || i.showTitle || "").slice(0, 120) }))]));
  } catch (_) {
    return /* @__PURE__ */ new Map();
  }
}
function animaxStream(url, offsetSeconds) {
  const out = { url: abs(url), mime: hlsMime(url) };
  const ms = Math.min(864e5, Math.round(Number(offsetSeconds) * 1e3));
  if (typeof kino.pluginApiVersion === "number" && kino.pluginApiVersion >= 37 && ms > 0) out.startAtMs = ms;
  return out;
}
var END_MARGIN_MS = 15e3;
async function resolveLive(id) {
  const list = await fetchChannels({ stale: true });
  const c = list.find((x) => x.id === id);
  if (!c) throw kino.error("not_found", "no such channel");
  if (c.isAnimaxChannel) {
    const r = await kino.fetch(ANIMAX + "/api/animax-tv/now?channel=" + encodeURIComponent(id), { headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) throw kino.error("unavailable", "now " + r.status);
    const d = await r.json();
    if (d.nextPlaybackStreamUrl && d.endsAtMs - d.serverTimeMs < END_MARGIN_MS) return animaxStream(d.nextPlaybackStreamUrl, d.nextPlaybackStartOffsetSeconds);
    const url = d.streamUrl || Array.isArray(d.fallbackStreams) && d.fallbackStreams[0] && d.fallbackStreams[0].url;
    if (!url) throw kino.error("not_found", "no live stream");
    return animaxStream(url, d.startOffsetSeconds);
  }
  const proxied = c.proxyUrl && abs(c.proxyUrl);
  const direct = c.streamUrl && abs(c.streamUrl);
  if (!proxied && !direct) throw kino.error("not_found", "no stream");
  const pick = (u) => ({ url: u, mime: hlsMime(u) });
  if (!proxied || hlsMime(proxied) === "video/mp4") return pick(proxied || direct);
  const st = await proxyState(proxied);
  if (st === "ok") return pick(proxied);
  if (st === "gone") {
    deadUntil.set(id, Date.now() + DEAD_TTL);
    throw kino.error("not_found", "channel is down");
  }
  return pick(direct || proxied);
}

// src/i18n.js
var T2 = {
  brWatch: ["Ver ahora", "Watch now"],
  brInfo: ["M\xE1s informaci\xF3n", "More info"],
  brRecent: ["Continuar viendo", "Continue watching"],
  brEmpty: ["No hay t\xEDtulos para mostrar ahora.", "There is nothing to show right now."],
  brFailed: ["No se pudo cargar esta secci\xF3n. Revisa tu conexi\xF3n.", "This section could not be loaded. Check your connection."],
  brRetry: ["Reintentar", "Retry"],
  brClose: ["Cerrar", "Close"],
  brBack: ["Atr\xE1s", "Back"],
  brSearch: ["Buscar", "Search"],
  brSettings: ["Ajustes", "Settings"],
  brSearchHint: ["Escribe un t\xEDtulo", "Type a title"],
  brSearchTitle: ["Buscar", "Search"],
  brSearchFailed: ["La b\xFAsqueda no respondi\xF3. Intenta de nuevo.", "The search did not answer. Try again."],
  brNoResults: ["No encontramos nada con esas palabras.", "Nothing matched those words."],
  brSearchedBefore: ["Buscados antes", "Searched before"],
  noServer: ["Este episodio no tiene ahora un servidor que abra. Intenta de nuevo m\xE1s tarde.", "This episode has no server that opens right now. Try again later."],
  siteDown: ["El sitio no responde ahora. Intenta de nuevo en un rato.", "The site is not answering right now. Try again in a moment."]
};
function both(key, vars = {}) {
  const pair = T2[key] || [key, key];
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => k in vars ? String(vars[k]) : "");
  return { es: fill(pair[0]), en: fill(pair[1]) };
}
function t(kino2, key, vars) {
  const w = both(key, vars);
  return String(kino2 && kino2.lang || "").toLowerCase().startsWith("es") ? w.es : w.en;
}

// src/telegram.js
var CONFIG_URL = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/config.json";
var TG_URL = "https://t.me/Kinoapptv";
var IMG_TV = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-tv.jpg";
var IMG_PHONE = "https://raw.githubusercontent.com/xuper-plugin/kino-assets/main/telegram/welcome-phone.jpg";
var KEY = "tgSeen";
var CFG_KEY = "tgConfig";
var CFG_TTL_MS = 5 * 60 * 1e3;
var CFG_TIMEOUT_MS = 8e3;
var CFG_RETRY_MS = 60 * 1e3;
var host = (k) => k || globalThis.kino;
var isHttps = (s) => typeof s === "string" && s.length <= 2048 && /^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/.test(s);
var isTgUrl = (s) => isHttps(s) && (s.startsWith("https://t.me/") || s.startsWith("https://telegram.me/"));
function tgParse(t2) {
  if (!t2 || typeof t2 !== "object" || Array.isArray(t2)) return null;
  if (!isTgUrl(t2.url) || !isHttps(t2.imageTv) || !isHttps(t2.imagePhone)) return null;
  if (!Number.isInteger(t2.welcomeVersion) || t2.welcomeVersion < 1) return null;
  const exclude = t2.exclude === void 0 ? [] : t2.exclude;
  if (!Array.isArray(exclude) || !exclude.every((x) => typeof x === "string")) return null;
  return {
    enabled: t2.enabled === true,
    welcome: t2.welcome === true,
    button: t2.button === true,
    welcomeVersion: t2.welcomeVersion,
    url: t2.url,
    imageTv: t2.imageTv,
    imagePhone: t2.imagePhone,
    exclude
  };
}
var readCache = (k) => {
  try {
    const o = JSON.parse(host(k).storage.get(CFG_KEY) || "null");
    return o && typeof o === "object" && Number.isFinite(o.at) ? o : null;
  } catch (_) {
    return null;
  }
};
async function tgLoad(k) {
  const now = Date.now();
  const kept = readCache(k);
  if (kept && kept.cfg && now - kept.at >= 0 && now - kept.at < CFG_TTL_MS) return tgParse(kept.cfg);
  if (kept && Number.isFinite(kept.failAt) && now - kept.failAt >= 0 && now - kept.failAt < CFG_RETRY_MS) return kept.cfg ? tgParse(kept.cfg) : null;
  try {
    const r = await host(k).fetch(CONFIG_URL, { timeoutMs: CFG_TIMEOUT_MS });
    if (!r || !r.ok) throw new Error("config " + (r && r.status));
    let o = null;
    try {
      o = JSON.parse(await r.text());
    } catch (_) {
      o = null;
    }
    const cfg = tgParse(o && o.telegram);
    try {
      host(k).storage.set(CFG_KEY, JSON.stringify({ at: now, cfg }));
    } catch (_) {
    }
    return cfg;
  } catch (_) {
    const cfg = kept && kept.cfg ? tgParse(kept.cfg) : null;
    try {
      host(k).storage.set(CFG_KEY, JSON.stringify({ at: kept && kept.cfg ? kept.at : 0, cfg, failAt: now }));
    } catch (_2) {
    }
    return cfg;
  }
}
function tgShouldWelcome(cfg, k) {
  if (!cfg) return false;
  try {
    const o = JSON.parse(host(k).storage.get(KEY) || "null");
    const v = o && Number.isInteger(o.v) ? o.v : o ? 0 : -1;
    return v < cfg.welcomeVersion;
  } catch (_) {
    return false;
  }
}
function tgMarkWelcomed(v, k) {
  try {
    host(k).storage.set(KEY, JSON.stringify({ at: Date.now(), v }));
  } catch (_) {
  }
}
function tgPlainHome(ev) {
  const r = ev && ev.route;
  return !r || (r.name == null || r.name === "main") && !(r.args && typeof r.args === "object" && Object.keys(r.args).length);
}
async function tgOpen(answer, ev, { id, allowWelcome = true, kino: k } = {}) {
  const base = answer && typeof answer === "object" ? answer : {};
  let tg = null;
  try {
    const cfg = typeof id === "string" && id ? await tgLoad(k) : null;
    if (cfg && cfg.enabled && !cfg.exclude.includes(id)) {
      const welcome = !!allowWelcome && cfg.welcome && tgShouldWelcome(cfg, k);
      const tv = !!ev && ev.device === "tv";
      tg = { fab: cfg.button, welcome, url: cfg.url, img: tv ? cfg.imageTv : cfg.imagePhone };
    }
  } catch (_) {
    tg = null;
  }
  return { ...base, state: { ...base.state || {}, tg } };
}
var tgOf = (ctx) => {
  const t2 = ctx && ctx.state && ctx.state.tg;
  return t2 && typeof t2 === "object" && isTgUrl(t2.url) && isHttps(t2.img) ? t2 : null;
};
var LINK_TITLE = { es: "Vas a salir al grupo de Telegram oficial de Kino", en: "You will go to Kino's official Telegram group" };
var goUrl = (url, lang) => ({ go: { url: { href: url, title: lang === "en" ? LINK_TITLE.en : LINK_TITLE.es } } });
var JOIN = { event: "tgJoin", arg: "join" };
var CLOSE = { event: "tgJoin", arg: "close" };
function tgWelcomeView(ctx) {
  const tv = !!ctx && ctx.device === "tv";
  const t2 = tgOf(ctx);
  const image = {
    type: "Image",
    key: "tgWelcomeImage",
    url: t2 ? t2.img : tv ? IMG_TV : IMG_PHONE,
    aspect: tv ? "16:9" : "3:4",
    fit: "contain",
    alt: "\xDAnete a Kino en Telegram",
    altEn: "Join Kino on Telegram"
  };
  const picture = tv ? { ...image, maxWidth: 560 } : { type: "Card", key: "tgWelcomeCard", flush: true, maxWidth: 400, onTap: JOIN, children: [image] };
  const close = {
    type: tv ? "ElevatedButton" : "Button",
    ...tv ? {} : { variant: "secondary" },
    key: "tgClose",
    icon: "arrow_forward",
    labelText: "Continuar",
    labelTextEn: "Continue",
    onPressed: CLOSE,
    ...tv ? { autofocus: true } : {}
  };
  const corner = {
    type: "IconButton",
    key: "tgCloseX",
    icon: "close",
    labelText: "Cerrar",
    labelTextEn: "Close",
    onPressed: CLOSE,
    positioned: { top: 8, right: 8 }
  };
  const framed = { type: "Stack", key: "tgWelcomeFrame", children: [picture, corner] };
  const buttons = tv ? [close] : [{ type: "ElevatedButton", key: "tgJoinButton", icon: "send", labelText: "Unirme", labelTextEn: "Join", onPressed: JOIN }, close];
  return { type: "SingleChildScrollView", key: "tgWelcome", flex: 1, children: [{
    type: "Column",
    key: "tgWelcomeColumn",
    fill: true,
    padding: { compact: 16, expanded: 24 },
    gap: 16,
    crossAxisAlignment: "center",
    children: [
      framed,
      { type: "Row", key: "tgWelcomeButtons", gap: 12, mainAxisAlignment: "center", children: buttons }
    ]
  }] };
}
function tgFab(ctx) {
  const t2 = tgOf(ctx);
  return { type: "FloatingActionButton", key: "tgFab", icon: "send", labelText: "Telegram", labelTextEn: "Telegram", onPressed: goUrl(t2 ? t2.url : TG_URL, ctx && ctx.lang) };
}
function tgHandle(event, k) {
  const name = event && (event.name != null ? event.name : event.event);
  if (name !== "tgJoin") return null;
  const t2 = tgOf(event);
  if (!t2) return null;
  const closing = event.arg === "close";
  if (!closing && !t2.welcome) return goUrl(t2.url, event.lang);
  const kept = readCache(k);
  const cfg = kept && tgParse(kept.cfg);
  if (cfg) tgMarkWelcomed(cfg.welcomeVersion, k);
  const state = { state: { tg: { ...t2, welcome: false } } };
  return closing ? state : { ...goUrl(t2.url, event.lang), ...state };
}
function tgDecorate(tree, ctx) {
  const t2 = tgOf(ctx);
  if (!t2 || !t2.fab && !t2.welcome || !tree || typeof tree !== "object") return tree;
  if (!t2.welcome && ctx && ctx.device === "tv") return tree;
  if (t2.welcome) {
    return {
      type: "Scaffold",
      ...tree.type === "Scaffold" && tree.appBar ? { appBar: tree.appBar } : {},
      ...tree.every ? { every: tree.every } : {},
      ...tree.lifecycle ? { lifecycle: tree.lifecycle } : {},
      body: tgWelcomeView(ctx)
    };
  }
  if (tree.type !== "Scaffold") {
    if (Array.isArray(tree.children) && tree.children.some((n) => n && n.type === "FloatingActionButton")) return tree;
    const { every, lifecycle, layout, ...inner } = tree;
    return tgDecorate({ type: "Scaffold", ...every ? { every } : {}, ...lifecycle ? { lifecycle } : {}, ...layout ? { layout } : {}, body: inner }, ctx);
  }
  return tree.floatingActionButton ? tree : { ...tree, floatingActionButton: tgFab(ctx) };
}

// src/plugin.js
var ANIMAX2 = "https://animaxlatino.ai.studio";
var MAX_COPIES = 8;
var TRY_AT_ONCE = 3;
var CALL_MS = 16e3;
async function animaxGet(path) {
  const r = await kino.fetch(ANIMAX2 + path, { headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw kino.error("unavailable", "animax " + r.status, { userMessage: t(kino, "siteDown") });
  return r.json();
}
function animaxCard(a) {
  const movie = /pel[íi]cula/i.test(a.format || "") && !(Number(a.episodeCount) > 1);
  const c = { id: a.slug, ref: a.slug, title: String(a.title || "").slice(0, 120), kind: movie ? "movie" : "series" };
  if (a.poster) c.poster = a.poster;
  if (a.year) c.year = a.year;
  if (a.synopsis) c.overview = String(a.synopsis).trim().slice(0, 1e3);
  if (Array.isArray(a.genres) && a.genres.length) c.genres = a.genres.slice(0, 10);
  return c;
}
var TABS = [
  { id: "inicio", es: "Inicio", en: "Home", rows: [
    { id: "populares", es: "Populares", en: "Popular", q: "?sort=popular&limit=24" },
    { id: "recientes", es: "Recientes", en: "Recent", q: "?sort=recent&limit=24" },
    { id: "actualizadas", es: "Actualizadas", en: "Updated", q: "?sort=updated&limit=24" },
    { id: "peliculas", es: "Pel\xEDculas", en: "Movies", q: "?q=pelicula&limit=20" }
  ] },
  { id: "series", es: "Series", en: "Series", rows: [
    { id: "series-pop", es: "Series populares", en: "Popular series", q: "?sort=popular&limit=24" },
    { id: "series-rec", es: "Series recientes", en: "Recent series", q: "?sort=recent&limit=24" },
    { id: "series-upd", es: "Actualizadas", en: "Updated", q: "?sort=updated&limit=24" }
  ] },
  { id: "peliculas", es: "Pel\xEDculas", en: "Movies", rows: [
    { id: "movies-all", es: "Todas las pel\xEDculas", en: "All movies", q: "?q=pelicula&limit=40" }
  ] },
  { id: "generos", es: "G\xE9neros", en: "Genres", rows: [
    { id: "g-accion", es: "Acci\xF3n", en: "Action", q: "?genero=Acci%C3%B3n&limit=20" },
    { id: "g-aventura", es: "Aventura", en: "Adventure", q: "?genero=Aventura&limit=20" },
    { id: "g-comedia", es: "Comedia", en: "Comedy", q: "?genero=Comedia&limit=20" },
    { id: "g-drama", es: "Drama", en: "Drama", q: "?genero=Drama&limit=20" },
    { id: "g-fantasia", es: "Fantas\xEDa", en: "Fantasy", q: "?genero=Fantas%C3%ADa&limit=20" },
    { id: "g-romance", es: "Romance", en: "Romance", q: "?genero=Romance&limit=20" },
    { id: "g-shonen", es: "Shonen", en: "Shonen", q: "?genero=Shonen&limit=20" },
    { id: "g-sobrenatural", es: "Sobrenatural", en: "Supernatural", q: "?genero=Sobrenatural&limit=20" }
  ] }
];
async function rowOf(row) {
  try {
    const data = await animaxGet("/api/animes" + row.q);
    const items = (data.items || []).map(animaxCard);
    return items.length ? { id: row.id, title: row.es, titleEn: row.en, ref: row.id, items } : null;
  } catch (_) {
    return null;
  }
}
async function pageText2(url) {
  const r = await kino.fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" } });
  if (!r.ok) throw kino.error("unavailable", url + " answered " + r.status, { userMessage: t(kino, "siteDown") });
  return r.text();
}
async function home() {
  const rows = (await Promise.all(TABS[0].rows.map(rowOf))).filter(Boolean);
  if (!rows.length) throw kino.error("unavailable", "no content", { userMessage: t(kino, "siteDown") });
  return rows.map(({ titleEn, ...row }) => row);
}
async function browse(ref, cursor) {
  const page = Math.max(1, parseInt(cursor, 10) || 1);
  const data = await animaxGet("/api/animes?sort=popular&limit=24&page=" + page);
  const items = (data.items || []).map(animaxCard);
  return { items: items.slice(0, 100), next: (data.totalPages || 1) > page ? String(page + 1) : void 0 };
}
async function search(query) {
  const q = String(query && query.q || "").trim();
  if (!q) return [];
  try {
    const data = await animaxGet("/api/animes?q=" + encodeURIComponent(q) + "&limit=60");
    return (data.items || []).map(animaxCard).slice(0, 60);
  } catch (_) {
    return [];
  }
}
async function episodes(ref) {
  if (!/^[\w-]{1,160}$/.test(String(ref || ""))) throw kino.error("not_found");
  const info = parseAnime(await pageText2(SITE + "/anime/" + ref));
  if (!info) throw kino.error("not_found", "no such anime");
  const list = info.episodes.map((e) => ({ season: 1, number: Math.min(99999, Math.max(1, Math.floor(e.number))), ref: e.ref, title: e.title, ...e.still ? { still: e.still } : {} }));
  list.sort((a, b) => a.number - b.number);
  return {
    series: { title: info.title, overview: info.overview, poster: info.poster, backdrop: info.backdrop, genres: info.genres },
    episodes: list
  };
}
var PREFER = ["streamwish", "vidhide", "mp4upload", "mixdrop", "uqload", "hexload", "okru", "voe", "byse", "streamtape", "dood", "savefiles"];
var understood = (link) => extractorFor(link) !== null;
function rankOf(name) {
  const i = PREFER.indexOf(name);
  return i < 0 ? PREFER.length : i;
}
function serversOf(html, preferred = "") {
  const list = parsePlayers(html).filter((p) => understood(p.link)).map((p, n) => ({ ...p, n, kind: extractorFor(p.link).name }));
  const rank = (k) => k === preferred ? -1 : rankOf(k);
  return list.sort((a, b) => rank(a.kind) - rank(b.kind) || a.n - b.n).slice(0, MAX_COPIES);
}
var labelOf = (s) => (s.name + " \xB7 " + hostName(s.link)).slice(0, 48);
function hostName(link) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch (_) {
    return "servidor";
  }
}
async function videoPage(slug) {
  try {
    return await pageText2(SITE + "/ver/" + slug);
  } catch (e) {
    if (/-(?:episodio|capitulo)-\d/.test(slug)) throw e;
    const info = parseAnime(await pageText2(SITE + "/anime/" + slug));
    if (!info || !info.episodes.length) throw e;
    return pageText2(SITE + "/ver/" + info.episodes.reduce((a, b) => b.number < a.number ? b : a).ref);
  }
}
async function resolve(ref) {
  const r = String(ref || "");
  if (r.startsWith("live:")) return resolveLive(r.slice(5));
  const [slug, pick] = r.split("|");
  if (!/^[\w-]{1,160}$/.test(slug)) throw kino.error("not_found");
  let preferred = "";
  try {
    preferred = String(kino.config.get("server") || "");
  } catch (_) {
  }
  const base = serversOf(await videoPage(slug), preferred === "auto" ? "" : preferred);
  let servers = base;
  try {
    servers = await rankServers(kino, base, (s) => s.link);
  } catch (_) {
    servers = base;
  }
  if (!servers.length) throw kino.error("not_found", "no servers", { userMessage: t(kino, "noServer") });
  const pool = requestPool(54);
  const deadline = Date.now() + CALL_MS;
  const open = (s) => extractorFor(s.link).extract(s.link, makeRequester(kino, { budget: 6, deadline, pools: [pool], maxMs: 8e3 }), kino).catch(() => null);
  if (pick !== void 0) {
    const s = servers.find((x) => String(x.n) === pick);
    const stream = s && await open(s);
    if (!stream) throw kino.error("not_found", "that server did not open");
    return { ...stream, label: labelOf(s) };
  }
  const opened = new Array(servers.length).fill(null);
  let at = -1;
  for (let from = 0; from < servers.length && at < 0 && Date.now() < deadline - 1500; from += TRY_AT_ONCE) {
    const got = await Promise.all(servers.slice(from, from + TRY_AT_ONCE).map(open));
    got.forEach((g, i) => {
      opened[from + i] = g;
    });
    at = opened.findIndex(Boolean);
  }
  if (at < 0) throw kino.error("not_found", "no server opened", { userMessage: t(kino, "noServer") });
  const first = servers[at];
  const alternatives = servers.filter((s) => s !== first).map((s) => {
    const i = servers.indexOf(s);
    return opened[i] ? { ...opened[i], label: labelOf(s) } : { label: labelOf(s), ref: slug + "|" + s.n };
  }).slice(0, MAX_COPIES - 1);
  const out = { ...opened[at], label: labelOf(first), alternatives };
  try {
    notePlayed(seriesOfEpisode(slug));
  } catch (_) {
  }
  return out;
}
var SLIDE_DETAILS = 5;
async function loadTab(tabId) {
  const tab = TABS.find((x) => x.id === tabId);
  if (!tab) return { rows: [] };
  const rows = (await Promise.all(tab.rows.map(rowOf))).filter(Boolean);
  if (rows.length && tabId === "inicio") {
    const head = rows[0].items.slice(0, SLIDE_DETAILS);
    const details = await Promise.all(head.map(async (it) => {
      try {
        return parseAnime(await pageText2(SITE + "/anime/" + it.ref));
      } catch (_) {
        return null;
      }
    }));
    head.forEach((it, i) => {
      const d = details[i];
      if (d) {
        if (d.backdrop) it.backdrop = d.backdrop;
        if (!it.overview && d.overview) it.overview = d.overview;
      }
    });
  }
  return { rows };
}
function metaTitle(title) {
  return String(title || "").replace(/\s+(?:latino|castellano|subtitulado|japon[eé]s|sub espa[nñ]ol)\s*$/i, "").replace(/\s+\((?:\d{4}|latino|castellano)\)\s*$/i, "").replace(/\s+(?:S\d+|temporada\s*\d+|\d+(?:st|nd|rd|th)\s+season)\s*$/i, "").replace(/\s*[:\-–]?\s*(?:la\s+)?pel[ií]culas?\s*$/i, "").replace(/\s+(?:latino|castellano|subtitulado|japon[eé]s)\s*$/i, "").replace(/[\s,:;\-–]+$/, "").trim();
}
var metaType = (title) => /pel[ií]culas?/i.test(String(title || "")) ? "movie" : "series";
var SECTION_IDS = ["inicio", "envivo", "series", "peliculas", "generos"];
var sectionData = /* @__PURE__ */ new Map();
var DEFAULT_SECTION = "inicio";
var GUIDE_MS = 6e5;
var sectionOf = (state) => isSection(state && state.section) ? state.section : DEFAULT_SECTION;
var notePlayed = () => {
};
async function screen(arg) {
  await null;
  const ctx = arg && typeof arg === "object" ? arg : {};
  const state = ctx.state || {};
  const settings = ctx.route && ctx.route.name === "settings";
  if (!settings && !isSupporter()) return paywallView(ctx);
  if (settings) return settingsView(ctx);
  const section = sectionOf(state);
  if (section === "menu") return menuView(ctx);
  const data = sectionData.get(section) || null;
  const pending = Array.isArray(state.pending) && state.pending.length > 0 && !data;
  const failed = !!(state.failed && state.failed[section]) && !data;
  const root = {
    ...pending ? { every: { ms: 1200, event: "tick" } } : section === "envivo" && data ? { every: { ms: 6e4, event: "guideTick" } } : {},
    ...section === DEFAULT_SECTION ? {} : { onBack: "nav." + DEFAULT_SECTION }
  };
  if (section === "envivo") return liveView(ctx, data, { section, root, failed, state });
  const drawn = sectionView(ctx, data, { section, root, failed });
  return section === DEFAULT_SECTION ? tgDecorate(drawn, ctx) : drawn;
}
async function loadSection(section) {
  if (sectionData.has(section)) return true;
  try {
    if (section === "envivo") {
      const [channels, guide] = await Promise.all([liveScreenChannels(), fetchGuide()]);
      if (channels && channels.length) {
        sectionData.set(section, { channels, guide, guideAt: Date.now() });
        return true;
      }
      return false;
    }
    const page = await loadTab(section);
    if (page && page.rows && page.rows.length) {
      sectionData.set(section, page);
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}
async function screenEvent(ev) {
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
    case "pwCafecito":
      return { go: { url: { href: name === "pwKofi" ? KOFI : CAFECITO, title: "Animax Latino" } } };
    case "pwEnter":
      if (!isSupporter()) enter();
      return screenEvent({ ...e, name: "open", tgAfterPaywall: true });
    case "tgJoin":
      return tgHandle(e);
    case "close_screen":
      return { go: { close: true } };
    case "pickLive": {
      const id = String(e.arg || "");
      return { state: { section: "envivo", channel: id } };
    }
    case "liveCat": {
      const v = e.value != null ? e.value : e.arg;
      const cat = Array.isArray(v) ? v[0] : v;
      return cat ? { state: { liveCat: String(cat), livePage: 0 } } : null;
    }
    case "livePage":
      return { state: { livePage: Number(e.arg) || 0 } };
    case "guideTick": {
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
      if (!isSupporter()) return opened;
      return tgOpen(opened, e, { id: "animaxlatino", allowWelcome: !e.tgAfterPaywall && tgPlainHome(e) });
    }
    case "tick": {
      const pending = Array.isArray(state.pending) ? state.pending : [];
      if (!pending.length) return null;
      const [next, ...rest] = pending;
      const ok = SECTION_IDS.includes(next) ? await loadSection(next) : true;
      const failed = { ...state.failed || {} };
      if (ok) delete failed[next];
      else failed[next] = true;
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
export {
  TABS,
  browse,
  episodes,
  home,
  liveCategories,
  liveChannels,
  metaTitle,
  metaType,
  notePlayed,
  resolve,
  screen,
  screenEvent,
  search,
  serversOf
};
