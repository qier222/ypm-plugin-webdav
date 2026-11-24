// Talking to the WebDAV server: settings, PROPFIND listings and ranged reads.
//
// Paths inside the plugin are decoded and relative to the address in the
// settings, always starting with "/": "/Artist/Album/01 Song.flac".

const t = (s) => host.t(s);

export function fail(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

// A file that the server sends somewhere else (OpenList's 302 to a cloud
// drive). The plugin may only talk to the server itself, so it can't read it.
export class Redirected extends Error {
  constructor(location) {
    super("redirected");
    this.location = location;
  }
}

// ── Settings ──

// `settings`: values to use instead of the saved ones (Test Connection).
export function config(settings = null) {
  const get = (k) => String((settings ? settings[k] : host.setting(k)) || "");
  let s = get("server").trim();
  if (!s) throw fail("setup", t("Fill in the WebDAV address in the plugin's settings"));
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw fail("setup", t("The WebDAV address isn't a valid address"));
  }
  // Not every URL implementation percent-encodes the path, so do it here.
  const basePath = decodePath(u.pathname.replace(/\/+$/, ""));
  const base = u.origin + encodePath(basePath);
  const user = get("username");
  const pass = get("password");
  return { base, origin: u.origin, basePath, user, auth: user || pass ? basic(user, pass) : "", trial: !!settings };
}

function basic(user, pass) {
  const bytes = new TextEncoder().encode(`${user}:${pass}`);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return `Basic ${btoa(s)}`;
}

function decodePath(p) {
  return p
    .split("/")
    .map((x) => {
      try {
        return decodeURIComponent(x);
      } catch {
        return x;
      }
    })
    .join("/");
}

const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

export function urlOf(c, path) {
  return c.base + encodePath(path);
}

// ── Requests ──

// Credentials the server turned down, and until when not to try them again.
// OpenList locks an address out for 5 minutes after 5 failed sign-ins, and
// every request during the lock starts the 5 minutes over. So after a 401 or
// 429 the plugin stops asking with the same credentials (scans, page loads…).
// Test Connection still goes through; a success clears the block.
const blocked = new Map();
const keyOf = (c) => `${c.origin}\n${c.auth}`;

function guard(c) {
  if (c.trial) return;
  const b = blocked.get(keyOf(c));
  if (b && b.until > Date.now()) throw b.error;
}

function checkAuth(c, res) {
  let error = null, ms = 0;
  if (res.status === 401) {
    error = fail("setup", t("Wrong user name or password"));
    ms = 10 * 60e3;
  } else if (res.status === 429) {
    error = fail("setup", t("Too many failed sign-ins: the server is refusing this computer for a while. Check the user name and password, then try again in 5 minutes"));
    ms = 6 * 60e3;
  }
  if (!error) {
    if (res.ok || res.status === 207) blocked.delete(keyOf(c));
    return;
  }
  blocked.set(keyOf(c), { error, until: Date.now() + ms });
  throw error;
}

async function request(c, path, init = {}) {
  guard(c);
  const headers = { ...(init.headers || {}) };
  if (c.auth) headers.Authorization = c.auth;
  let res;
  try {
    res = await fetch(urlOf(c, path), { ...init, headers, signal: AbortSignal.timeout(init.timeout || 45000) });
  } catch (e) {
    if (e.code) throw e;
    throw new Error(`${t("Can't reach the server")}: ${e.message || e}`);
  }
  checkAuth(c, res);
  if (res.status === 403) throw fail("setup", t("This account isn't allowed to read that folder over WebDAV"));
  return res;
}

const propfindBody =
  '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop>' +
  "<d:resourcetype/><d:getcontentlength/><d:getlastmodified/><d:getetag/>" +
  "</d:prop></d:propfind>";

// Lists a folder: [{ path, name, dir, size, modified }], without the folder itself.
export async function list(c, path, depth = 1) {
  const dirPath = path.endsWith("/") ? path : `${path}/`;
  const res = await request(c, dirPath, {
    method: "PROPFIND",
    headers: { Depth: String(depth), "Content-Type": "application/xml; charset=utf-8" },
    body: propfindBody,
  });
  if (res.status === 404) {
    if (path === "/") throw fail("setup", t("The WebDAV address points to a folder that doesn't exist"));
    throw new Error(`${t("Folder not found")}: ${path}`);
  }
  const text = await res.text();
  if (res.status !== 207 || !/multistatus/i.test(text)) {
    if (path === "/") {
      throw fail("setup", t("That address doesn't answer as a WebDAV server. For OpenList or AList, add /dav after the address"));
    }
    throw new Error(`PROPFIND ${path}: HTTP ${res.status}`);
  }
  const self = dirPath.replace(/\/+$/, "") || "/";
  return parseMultistatus(text, c).filter((e) => e.path !== self);
}

const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function unescapeXml(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (entities[e] ?? m),
    );
}

// The text inside the first <prefix:name> element, or null (empty elements give "").
function element(xml, name) {
  const m = new RegExp(`<(?:[\\w.-]+:)?${name}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}\\s*>)`, "i").exec(xml);
  return m ? (m[1] ?? "") : null;
}

export function parseMultistatus(xml, c) {
  const out = [];
  for (const chunk of xml.split(/<(?:[\w.-]+:)?response(?:\s[^>]*)?>/i).slice(1)) {
    const href = element(chunk, "href");
    if (href === null) continue;
    let pathname;
    try {
      pathname = new URL(unescapeXml(href).trim(), c.origin + "/").pathname;
    } catch {
      continue;
    }
    let path = decodePath(pathname);
    if (!path.startsWith(c.basePath)) continue;
    path = path.slice(c.basePath.length).replace(/\/+$/, "") || "/";
    if (!path.startsWith("/")) path = `/${path}`;
    // Only the properties the server found (status 200).
    let props = "";
    for (const ps of chunk.split(/<(?:[\w.-]+:)?propstat(?:\s[^>]*)?>/i).slice(1)) {
      const status = element(ps, "status");
      if (status === null || /\s2\d\d\s/.test(` ${status} `)) props += ps;
    }
    if (!props) props = chunk;
    const type = element(props, "resourcetype") || "";
    const dir = /<(?:[\w.-]+:)?collection\b/i.test(type);
    const name = path.slice(path.lastIndexOf("/") + 1);
    out.push({
      path,
      name,
      dir,
      size: Number(element(props, "getcontentlength")) || 0,
      modified: unescapeXml(element(props, "getlastmodified") || element(props, "getetag") || "").trim(),
    });
  }
  return out;
}

// Where a file plays from: the server itself, or the address it redirects to
// (another host gets no credentials).
export async function locate(c, path) {
  guard(c);
  if (!c.auth) return { url: urlOf(c, path) };
  let target = urlOf(c, path);
  for (let i = 0; i < 5; i++) {
    let res;
    try {
      res = await fetch(target, {
        headers: { Authorization: c.auth, Range: "bytes=0-0" },
        redirect: "manual",
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) {
      throw new Error(`${t("Can't reach the server")}: ${e.message || e}`);
    }
    checkAuth(c, res);
    if (res.status === 404) throw fail("unavailable", t("The file is no longer on the server"));
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      const next = new URL(loc, target);
      if (next.origin !== c.origin) return { url: next.href };
      target = next.href;
      continue;
    }
    return { url: target, headers: { Authorization: c.auth } };
  }
  return { url: target, headers: { Authorization: c.auth } };
}

// Reads whole small files (lyrics, cover images). Follows redirects on the
// server itself; elsewhere throws Redirected.
export async function readFile(c, path, limit = 16 << 20) {
  const r = await ranged(c, path, null);
  if (r.bytes.length > limit) throw new Error("file too large");
  return r.bytes;
}

// GET with an optional Range [start, end] (inclusive). Returns { bytes, whole }:
// whole is true when the server sent the entire file instead of the range.
export async function ranged(c, path, range) {
  guard(c);
  let target = urlOf(c, path);
  for (let i = 0; i < 5; i++) {
    const headers = {};
    if (c.auth) headers.Authorization = c.auth;
    if (range) headers.Range = `bytes=${range[0]}-${range[1]}`;
    let res;
    try {
      res = await fetch(target, { headers, redirect: "manual", signal: AbortSignal.timeout(45000) });
    } catch (e) {
      throw new Error(`${t("Can't reach the server")}: ${e.message || e}`);
    }
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      const next = new URL(loc, target);
      if (next.origin !== c.origin) throw new Redirected(next.href);
      target = next.href;
      continue;
    }
    checkAuth(c, res);
    if (res.status === 416) return { bytes: new Uint8Array(0), whole: false };
    if (!res.ok) throw new Error(`GET ${path}: HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { bytes, whole: res.status === 200 };
  }
  throw new Error(`GET ${path}: too many redirects`);
}

// Random access to a file through ranged reads, in 16 KB blocks, with a cap on
// how much one file may cost.
export class Reader {
  constructor(c, path, size, budget = 8 << 20) {
    this.c = c;
    this.path = path;
    this.size = size;
    this.budget = budget;
    this.blocks = new Map();
    this.whole = null;
  }

  static block = 16 << 10;

  async read(offset, length) {
    if (offset < 0) offset = Math.max(0, this.size + offset);
    if (this.size) length = Math.min(length, this.size - offset);
    if (length <= 0) return new Uint8Array(0);
    if (this.whole) return this.whole.subarray(offset, offset + length);
    const B = Reader.block;
    const first = Math.floor(offset / B), last = Math.floor((offset + length - 1) / B);
    let missing = -1;
    for (let b = first; b <= last; b++) {
      if (!this.blocks.has(b)) {
        missing = b;
        break;
      }
    }
    if (missing >= 0) {
      let end = last;
      while (end > missing && this.blocks.has(end)) end--;
      const from = missing * B, to = (end + 1) * B - 1;
      this.budget -= to - from + 1;
      if (this.budget < 0) throw new Error("read budget exceeded");
      const r = await ranged(this.c, this.path, [from, this.size ? Math.min(to, this.size - 1) : to]);
      if (r.whole) {
        this.whole = r.bytes;
        if (!this.size) this.size = r.bytes.length;
        return this.whole.subarray(offset, offset + length);
      }
      for (let b = missing; b <= end; b++) this.blocks.set(b, r.bytes.subarray((b - missing) * B, (b - missing + 1) * B));
    }
    const out = new Uint8Array(length);
    let at = 0;
    for (let b = first; b <= last && at < length; b++) {
      const blk = this.blocks.get(b) || new Uint8Array(0);
      const start = b === first ? offset - b * B : 0;
      const part = blk.subarray(start, start + (length - at));
      out.set(part, at);
      at += part.length;
      if (part.length < Math.min(B - start, length - (at - part.length))) break; // end of file
    }
    return out.subarray(0, at);
  }
}
