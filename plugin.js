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
  version: "1.1.0",
  apiVersion: 9,
  entry: "plugin.js",
  icon: "icon.png",
  description: "Anime en espa\xF1ol latino desde Animax Latino: series, pel\xEDculas y \xFAltimos episodios. Cat\xE1logo propio con g\xE9neros, buscador y pantalla dedicada.",
  author: "xuper-plugin",
  color: "#0da1b5",
  categories: [
    "anime"
  ],
  theme: {
    accent: "#0da1b5",
    onAccent: "#061219",
    background: "#050e14",
    surface: "#0b1e26",
    highlight: "#7fe6f4"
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
    "*.wishembed.pro"
  ],
  streamHosts: "any",
  capabilities: [
    "search",
    "home",
    "browse",
    "episodes",
    "resolve"
  ],
  enhancements: {
    "14": {
      capabilities: [
        "screen"
      ],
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
      }
    },
    "19": {
      capabilities: [
        "screen"
      ]
    }
  },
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
  discoverable: false,
  signature: {
    authorKey: "6693946bd5c56196960959c4b9665fad5094374bcb85ddb282f8bf762c835263",
    value: "0feb157a25365758e68e97efadd25aaeeaa500752254f3cfa5379a2d6916de1f2210102d3c9941665a8d08ec645c910910a417790efc0208cbbc28a2b1b9c205"
  }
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
  return (host) => {
    const h = String(host || "").toLowerCase();
    return exact.has(h) || suffixes.some((s) => h.length > s.length && h.endsWith(s));
  };
}
var hostDeclared = hostMatcher(kino_plugin_default.hosts);
function urlDeclared(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch (_) {
    return false;
  }
  return hostDeclared(host);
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
  let host;
  try {
    host = new URL(embedUrl).hostname.replace(/^www\./, "");
  } catch (_) {
    return null;
  }
  for (const [name, mod] of Object.entries(TABLE)) {
    if (mod.HOSTS.some((h) => host === h || host.endsWith("." + h))) return { name, extract: mod.extract };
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
var WORDMARK_ASPECT = "79:16";
var wordmark = () => WORDMARK;
var SCRIM_DOWN = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABAAAAABACAYAAACECgX8AAAB00lEQVR4nO3cMQ7CQBAEwTPYhET8/63Ij1id5K6SiLm4Nevj+v4WAAAA8GznWuvY/QgAAABglgAAAAAAkQDw2v0IAAAAYD4AvIf/AwAAANjMAgAAAAACBAAAAAAIcAIAAAAAAQIAAAAABAgAAAAAECAAAAAAQIAAAAAAAAECAAAAAAQIAAAAABAJAPcPAAAAeDALAAAAAAgQAAAAACDACQAAAAAECAAAAAAQ4AQAAAAAAiwAAAAAIEAAAAAAgAAnAAAAABBgAQAAAAABAgAAAAAECAAAAAAQIAAAAABAgAAAAAAAAQIAAAAARALAtfsRAAAAwCwLAAAAAAgQAAAAACBAAAAAAIAA3wAAAACAAAsAAAAACBAAAAAAIMAJAAAAAARYAAAAAECABQAAAAAEWAAAAABAgAUAAAAABFgAAAAAQIAFAAAAAAQIAAAAABDgBAAAAAACLAAAAAAgQAAAAACAAAEAAAAAAgQAAAAACPARQAAAAAiwAAAAAIAAAQAAAAACBAAAAAAIEAAAAAAgQAAAAACAAAEAAAAAAgQAAAAACBAAAAAAIBIAPrsfAQAAAMyyAAAAAIAAAQAAAAACBAAAAAAIEAAAAAAgwEcAAQAAIOAPAigCJOWI5XAAAAAASUVORK5CYII=";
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
  { id: "series", label: "Series", labelEn: "Series" },
  { id: "peliculas", label: "Pel\xEDculas", labelEn: "Movies" },
  { id: "generos", label: "G\xE9neros", labelEn: "Genres" }
];
var NAV_RE = /^nav\.(inicio|series|peliculas|generos|menu)$/;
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
  if (c.immersive || tv && !inset) {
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
    ...c.immersive || ctx && ctx.device === "tv" ? { positioned: { top: 0, left: 0, right: 0, bottom: 0 } } : { flex: 1 },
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
var iconOf = (id) => ({ inicio: "home", series: "live_tv", peliculas: "movie", generos: "category" })[id] || "chevron_right";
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

// src/i18n.js
var T = {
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
  const pair = T[key] || [key, key];
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => k in vars ? String(vars[k]) : "");
  return { es: fill(pair[0]), en: fill(pair[1]) };
}
function t(kino2, key, vars) {
  const w = both(key, vars);
  return String(kino2 && kino2.lang || "").toLowerCase().startsWith("es") ? w.es : w.en;
}

// src/plugin.js
var ANIMAX = "https://animaxlatino.ai.studio";
var MAX_COPIES = 8;
var TRY_AT_ONCE = 3;
var CALL_MS = 16e3;
async function animaxGet(path) {
  const r = await kino.fetch(ANIMAX + path, { headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw kino.error("unavailable", "animax " + r.status, { userMessage: t(kino, "siteDown") });
  return r.json();
}
function animaxCard(a) {
  const movie = /pel[íi]cula/i.test(a.format || "");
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
async function resolve(ref) {
  const [slug, pick] = String(ref || "").split("|");
  if (!/^[\w-]{1,160}$/.test(slug)) throw kino.error("not_found");
  let preferred = "";
  try {
    preferred = String(kino.config.get("server") || "");
  } catch (_) {
  }
  const servers = serversOf(await pageText2(SITE + "/ver/" + slug), preferred === "auto" ? "" : preferred);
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
var SECTION_IDS = ["inicio", "series", "peliculas", "generos"];
var sectionData = /* @__PURE__ */ new Map();
var DEFAULT_SECTION = "inicio";
var sectionOf = (state) => isSection(state && state.section) ? state.section : DEFAULT_SECTION;
var notePlayed = () => {
};
async function screen(arg) {
  await null;
  const ctx = arg && typeof arg === "object" ? arg : {};
  const state = ctx.state || {};
  if (ctx.route && ctx.route.name === "settings") return settingsView(ctx);
  const section = sectionOf(state);
  if (section === "menu") return menuView(ctx);
  const data = sectionData.get(section) || null;
  const pending = Array.isArray(state.pending) && state.pending.length > 0 && !data;
  const failed = !!(state.failed && state.failed[section]) && !data;
  const root = {
    ...pending ? { every: { ms: 1200, event: "tick" } } : {},
    ...section === DEFAULT_SECTION ? {} : { onBack: "nav." + DEFAULT_SECTION }
  };
  return sectionView(ctx, data, { section, root, failed });
}
async function loadSection(section) {
  if (sectionData.has(section)) return true;
  try {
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
    case "open": {
      const section = sectionOf(state);
      return { state: { section, pending: sectionData.has(section) ? [] : [section], failed: null } };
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
  metaTitle,
  metaType,
  notePlayed,
  resolve,
  screen,
  screenEvent,
  search,
  serversOf
};
