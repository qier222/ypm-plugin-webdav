// Reading tags from audio files through a Reader (random access by ranges):
// ID3v2 / ID3v1, FLAC, Ogg Vorbis / Opus, MP4 / M4A, WAV, AIFF and APEv2.
//
// readTags(reader, ext, { lyrics }) gives
//   { title, artists[], album, albumArtist, year, disc, number, duration (ms),
//     lyrics, picture: { offset, length, mime } | { bytes, mime } }
// with missing things left out. It never needs the whole file: big parts
// (pictures, audio) are skipped by their sizes.

import { decodeGbk } from "./gbk.js";

const utf8 = new TextDecoder();

// ── Text ──

function isUtf8(b) {
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c < 0x80) continue;
    const n = c >= 0xf0 && c < 0xf8 ? 3 : c >= 0xe0 ? 2 : c >= 0xc2 && c < 0xe0 ? 1 : -1;
    if (n < 0 || (c >= 0xf8)) return false;
    for (let k = 1; k <= n; k++) if ((b[i + k] & 0xc0) !== 0x80) return false;
    i += n;
  }
  return true;
}

// Bytes as Latin-1, in chunks (spreading a big array overflows the stack).
function latin1(b) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x2000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x2000));
  return s;
}

// Text that should be Latin-1 but in practice is often UTF-8 or GBK (Chinese
// tags written by old tools). Guess by the shape of the high bytes.
export function legacyText(b) {
  let high = false;
  for (const c of b) if (c >= 0x80) { high = true; break; }
  if (!high) return latin1(b);
  if (isUtf8(b)) return utf8.decode(b);
  let pairs = 0, lone = 0;
  for (let i = 0; i < b.length; i++) {
    if (b[i] < 0x80) continue;
    if (b[i] >= 0x81 && b[i] <= 0xfe && b[i + 1] >= 0x40 && b[i + 1] <= 0xfe && b[i + 1] !== 0x7f) {
      pairs++;
      i++;
    } else lone++;
  }
  if (pairs && !lone) return decodeGbk(b);
  return latin1(b);
}

function utf16(b, bigEndian) {
  let s = "";
  for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(bigEndian ? (b[i] << 8) | b[i + 1] : b[i] | (b[i + 1] << 8));
  return s;
}

// Text files (lyrics): BOMs, UTF-8, else GBK / Latin-1.
export function decodeText(b) {
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return utf8.decode(b.subarray(3));
  if (b[0] === 0xff && b[1] === 0xfe) return utf16(b.subarray(2), false);
  if (b[0] === 0xfe && b[1] === 0xff) return utf16(b.subarray(2), true);
  return legacyText(b);
}

const clean = (s) => String(s ?? "").replace(/\0+$/, "").trim();
const be32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000;
const be16 = (b, o) => (b[o] << 8) | b[o + 1];
const le16 = (b, o) => b[o] | (b[o + 1] << 8);
const ascii = (b, o, n) => latin1(b.subarray(o, o + n));
const synchsafe = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3];

// "3/12" → 3
const num = (s) => parseInt(String(s || ""), 10) || 0;
const year = (s) => {
  const m = /(\d{4})/.exec(String(s || ""));
  return m ? Number(m[1]) : 0;
};

// Collects fields, keeping the first value seen for each.
class Out {
  constructor() {
    this.tags = {};
  }
  set(k, v) {
    if (v === undefined || v === null || v === "" || v === 0) return;
    if (k === "artists") {
      if (!this.tags.artists) this.tags.artists = [];
      for (const a of Array.isArray(v) ? v : [v]) {
        const x = clean(a);
        if (x && !this.tags.artists.includes(x)) this.tags.artists.push(x);
      }
      return;
    }
    if (this.tags[k] === undefined) this.tags[k] = typeof v === "string" ? clean(v) : v;
  }
}

// ── ID3v2 ──

const id3Names = {
  TIT2: "title", TT2: "title",
  TPE1: "artists", TP1: "artists",
  TALB: "album", TAL: "album",
  TPE2: "albumArtist", TP2: "albumArtist",
  TRCK: "number", TRK: "number",
  TPOS: "disc", TPA: "disc",
  TYER: "year", TYE: "year", TDRC: "year", TORY: "year", TDOR: "year",
  TLEN: "duration", TLE: "duration",
};

// An ID3 text frame: the encoding byte, then one or more values split by NULs.
function id3Text(b) {
  const enc = b[0];
  const d = b.subarray(1);
  let vals;
  if (enc === 1 || enc === 2) {
    // UTF-16: each value may start with its own byte order mark.
    const be = enc === 2 || (d[0] === 0xfe && d[1] === 0xff);
    vals = utf16(d, be).split("\0").map((x) => x.replace(/^[\ufeff\ufffe]/, ""));
  } else {
    vals = [];
    let start = 0;
    for (let i = 0; i <= d.length; i++) {
      if (i === d.length || d[i] === 0) {
        const part = d.subarray(start, i);
        vals.push(enc === 3 ? utf8.decode(part) : legacyText(part));
        start = i + 1;
      }
    }
  }
  return vals.map((x) => x.trim()).filter(Boolean);
}

// Skips a terminated string in an ID3 frame; returns the offset after it.
function skipString(b, at, enc) {
  if (enc === 1 || enc === 2) {
    for (let i = at; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i + 2;
  } else {
    for (let i = at; i < b.length; i++) if (b[i] === 0) return i + 1;
  }
  return b.length;
}

function unsync(b) {
  const out = [];
  for (let i = 0; i < b.length; i++) {
    out.push(b[i]);
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return new Uint8Array(out);
}

// Parses an ID3v2 tag at `start`. Returns its total length (0 when none).
async function id3v2(r, start, out, want) {
  const h = await r.read(start, 10);
  if (h.length < 10 || ascii(h, 0, 3) !== "ID3") return 0;
  const ver = h[3], flags = h[5];
  const size = synchsafe(h, 6);
  const total = 10 + size + (flags & 0x10 ? 10 : 0);
  if (ver < 2 || ver > 4) return total;
  let at = start + 10;
  const end = start + 10 + size;
  if (flags & 0x40 && ver >= 3) {
    const x = await r.read(at, 4);
    at += ver === 4 ? synchsafe(x, 0) : be32(x, 0) + 4;
  }
  const idLen = ver === 2 ? 3 : 4, hdrLen = ver === 2 ? 6 : 10;
  while (at + hdrLen <= end) {
    const fh = await r.read(at, hdrLen);
    if (fh.length < hdrLen || fh[0] === 0) break;
    const id = ascii(fh, 0, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const len = ver === 2 ? (fh[3] << 16) | (fh[4] << 8) | fh[5] : ver === 4 ? synchsafe(fh, 4) : be32(fh, 4);
    const fflags = ver === 2 ? 0 : be16(fh, 8);
    const body = at + hdrLen;
    at = body + len;
    if (len <= 0 || at > end + 1) break;
    const name = id3Names[id];
    const isLyrics = id === "USLT" || id === "ULT";
    const isPic = id === "APIC" || id === "PIC";
    if (!name && !(isLyrics && want.lyrics) && !isPic) continue;
    if (ver === 4 && fflags & 0x000c) continue; // compressed or encrypted
    let skip = ver === 4 && fflags & 0x0001 ? 4 : 0; // data length indicator
    if (isPic) {
      // Only the small header; remember where the image is.
      let ph = await r.read(body + skip, Math.min(len - skip, 512));
      if (ver === 4 && fflags & 0x0002) ph = unsync(ph);
      const enc = ph[0];
      let p = 1, mime;
      if (id === "PIC") {
        mime = ascii(ph, 1, 3).toLowerCase() === "png" ? "image/png" : "image/jpeg";
        p = 4;
      } else {
        const z = ph.indexOf(0, 1);
        mime = ascii(ph, 1, z - 1).toLowerCase();
        p = z + 1;
      }
      const type = ph[p];
      p = skipString(ph, p + 1, enc);
      if (p >= ph.length && len - skip > 512) continue;
      const pic = { offset: body + skip + p, length: len - skip - p, mime: mime.includes("/") ? mime : `image/${mime || "jpeg"}` };
      if (ver === 4 && fflags & 0x0002) continue; // offsets would be wrong
      if (!out.tags.picture || (type === 3 && out.tags.pictureType !== 3)) {
        out.tags.picture = pic;
        out.tags.pictureType = type;
      }
      continue;
    }
    if (len - skip > 1 << 20) continue;
    let d = await r.read(body + skip, len - skip);
    if ((ver === 4 && fflags & 0x0002) || (ver === 3 && flags & 0x80)) d = unsync(d);
    if (isLyrics) {
      const enc = d[0];
      const p = skipString(d, 4, enc);
      const text = id3Text(new Uint8Array([enc, ...d.subarray(p)])).join("\n");
      out.set("lyrics", text);
      continue;
    }
    const vals = id3Text(d);
    if (!vals.length) continue;
    if (name === "artists") out.set("artists", vals.flatMap(splitArtists));
    else if (name === "number" || name === "disc") out.set(name, num(vals[0]));
    else if (name === "year") out.set("year", year(vals[0]));
    else if (name === "duration") out.set("duration", num(vals[0]));
    else out.set(name, vals[0]);
  }
  return total;
}

async function id3v1(r, out) {
  if (!r.size || r.size < 128) return;
  const b = await r.read(r.size - 128, 128);
  if (ascii(b, 0, 3) !== "TAG") return;
  const f = (o, n) => {
    const x = b.subarray(o, o + n);
    const z = x.indexOf(0);
    return clean(legacyText(z >= 0 ? x.subarray(0, z) : x));
  };
  out.set("title", f(3, 30));
  out.set("artists", splitArtists(f(33, 30)));
  out.set("album", f(63, 30));
  out.set("year", year(f(93, 4)));
  if (b[125] === 0 && b[126]) out.set("number", b[126]);
}

// ── MPEG audio: duration ──

const mpegRates = {
  // [version][layer] → kbps by index
  1: { 1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448], 2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384], 3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] },
  2: { 1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], 3: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] },
};
const mpegSampleRates = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 2.5: [11025, 12000, 8000] };

async function mpegDuration(r, start, out) {
  const b = await r.read(start, 8192);
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue;
    const v = (b[i + 1] >> 3) & 3, l = (b[i + 1] >> 1) & 3, bi = b[i + 2] >> 4, si = (b[i + 2] >> 2) & 3;
    if (v === 1 || l === 0 || bi === 0 || bi === 15 || si === 3) continue;
    const version = v === 3 ? 1 : v === 2 ? 2 : 2.5;
    const layer = 4 - l;
    const kbps = mpegRates[version === 1 ? 1 : 2][layer][bi];
    const rate = mpegSampleRates[version][si];
    const mono = (b[i + 3] >> 6) === 3;
    const spf = layer === 1 ? 384 : layer === 3 && version !== 1 ? 576 : 1152;
    // Xing / Info (VBR) header.
    const side = version === 1 ? (mono ? 17 : 32) : mono ? 9 : 17;
    const x = i + 4 + side;
    const tag = ascii(b, x, 4);
    if ((tag === "Xing" || tag === "Info") && b[x + 7] & 1) {
      return out.set("duration", Math.round((be32(b, x + 8) * spf * 1000) / rate));
    }
    if (ascii(b, i + 36, 4) === "VBRI") return out.set("duration", Math.round((be32(b, i + 36 + 14) * spf * 1000) / rate));
    if (r.size) out.set("duration", Math.round(((r.size - start - i) * 8) / kbps));
    return;
  }
}

// ── Vorbis comments (FLAC, Ogg) ──

const vorbisNames = {
  TITLE: "title", ARTIST: "artists", ALBUM: "album", ALBUMARTIST: "albumArtist", "ALBUM ARTIST": "albumArtist",
  TRACKNUMBER: "number", DISCNUMBER: "disc", DATE: "year", YEAR: "year", ORIGINALDATE: "year",
  LYRICS: "lyrics", UNSYNCEDLYRICS: "lyrics",
};

function vorbisComments(b, out, want) {
  let p = 0;
  const vendor = le32(b, p);
  p += 4 + vendor;
  const n = le32(b, p);
  p += 4;
  for (let i = 0; i < n && p + 4 <= b.length; i++) {
    const len = le32(b, p);
    p += 4;
    if (p + len > b.length) break;
    const s = utf8.decode(b.subarray(p, p + len));
    p += len;
    const eq = s.indexOf("=");
    if (eq <= 0) continue;
    const key = s.slice(0, eq).toUpperCase(), val = s.slice(eq + 1);
    if (key === "METADATA_BLOCK_PICTURE" && !out.tags.picture) {
      try {
        const raw = Uint8Array.from(atob(val.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
        const pic = flacPicture(raw, 0);
        if (pic) out.tags.picture = { bytes: raw.subarray(pic.offset, pic.offset + pic.length), mime: pic.mime };
      } catch {}
      continue;
    }
    const name = vorbisNames[key];
    if (!name || (name === "lyrics" && !want.lyrics)) continue;
    if (name === "artists") out.set("artists", splitArtists(val));
    else if (name === "number" || name === "disc") out.set(name, num(val));
    else if (name === "year") out.set("year", year(val));
    else out.set(name, val);
  }
}

// A FLAC PICTURE block (also inside METADATA_BLOCK_PICTURE): where the image is.
function flacPicture(b, at) {
  let p = at + 4;
  const ml = be32(b, p);
  const mime = ascii(b, p + 4, ml).toLowerCase();
  p += 4 + ml;
  const dl = be32(b, p);
  p += 4 + dl + 16;
  const len = be32(b, p);
  return { type: be32(b, at), offset: p + 4, length: len, mime: mime || "image/jpeg" };
}

async function flac(r, start, out, want) {
  let at = start + 4;
  for (let i = 0; i < 64; i++) {
    const h = await r.read(at, 4);
    if (h.length < 4) return;
    const last = h[0] & 0x80, type = h[0] & 0x7f, len = (h[1] << 16) | (h[2] << 8) | h[3];
    const body = at + 4;
    if (type === 0) {
      const s = await r.read(body, 18);
      const rate = (s[10] << 12) | (s[11] << 4) | (s[12] >> 4);
      const samples = (s[13] & 0x0f) * 2 ** 32 + be32(s, 14);
      if (rate && samples) out.set("duration", Math.round((samples * 1000) / rate));
    } else if (type === 4 && len < 4 << 20) {
      vorbisComments(await r.read(body, len), out, want);
    } else if (type === 6) {
      const ph = await r.read(body, Math.min(len, 1024));
      const pic = flacPicture(ph, 0);
      if (pic.offset < ph.length && (!out.tags.picture || pic.type === 3)) {
        out.tags.picture = { offset: body + pic.offset, length: pic.length, mime: pic.mime };
      }
    }
    at = body + len;
    if (last) return;
  }
}

// ── Ogg ──

async function ogg(r, out, want) {
  // Gather the first packets (identification, comments) page by page.
  const packets = [];
  let cur = [], at = 0, size = 0;
  for (let page = 0; page < 512 && packets.length < 2; page++) {
    const h = await r.read(at, 27);
    if (h.length < 27 || ascii(h, 0, 4) !== "OggS") break;
    const n = h[26];
    const segs = await r.read(at + 27, n);
    let body = at + 27 + n;
    for (let i = 0; i < n; i++) {
      const len = segs[i];
      if (size < 4 << 20) cur.push(await r.read(body, len));
      size += len;
      body += len;
      if (len < 255) {
        const all = new Uint8Array(cur.reduce((s, x) => s + x.length, 0));
        let o = 0;
        for (const x of cur) {
          all.set(x, o);
          o += x.length;
        }
        packets.push(all);
        cur = [];
        size = 0;
        if (packets.length >= 2) break;
      }
    }
    at = body;
  }
  const [id, comments] = packets;
  if (!id) return;
  let rate = 0, preskip = 0;
  if (ascii(id, 1, 6) === "vorbis") rate = le32(id, 12);
  else if (ascii(id, 0, 8) === "OpusHead") {
    rate = 48000;
    preskip = le16(id, 10);
  } else if (ascii(id, 1, 4) === "FLAC") {
    // Ogg FLAC: STREAMINFO follows the 13-byte mapping header.
    const s = id.subarray(13 + 4);
    rate = (s[10] << 12) | (s[11] << 4) | (s[12] >> 4);
  }
  if (comments) {
    if (ascii(comments, 1, 6) === "vorbis") vorbisComments(comments.subarray(7), out, want);
    else if (ascii(comments, 0, 8) === "OpusTags") vorbisComments(comments.subarray(8), out, want);
    else if ((comments[0] & 0x7f) === 4) vorbisComments(comments.subarray(4), out, want);
  }
  // Duration: the granule position of the last page.
  if (rate && r.size) {
    const tail = await r.read(Math.max(0, r.size - 65536), 65536);
    for (let i = tail.length - 27; i >= 0; i--) {
      if (tail[i] === 0x4f && ascii(tail, i, 4) === "OggS") {
        const g = le32(tail, i + 6) + le32(tail, i + 10) * 2 ** 32;
        if (g > preskip) out.set("duration", Math.round(((g - preskip) * 1000) / rate));
        break;
      }
    }
  }
}

// ── MP4 / M4A ──

const mp4Names = {
  "©nam": "title", "©ART": "artists", "©alb": "album", aART: "albumArtist", "©day": "year",
  trkn: "number", disk: "disc", "©lyr": "lyrics", covr: "picture",
};

async function boxes(r, from, to, fn) {
  let at = from;
  for (let i = 0; i < 4096 && at + 8 <= to; i++) {
    const h = await r.read(at, 16);
    if (h.length < 8) return;
    let size = be32(h, 0), head = 8;
    const type = String.fromCharCode(...h.subarray(4, 8));
    if (size === 1) {
      size = be32(h, 8) * 2 ** 32 + be32(h, 12);
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head) return;
    if ((await fn(type, at + head, at + size)) === false) return;
    at += size;
  }
}

async function mp4(r, out, want) {
  const end = r.size || 2 ** 40;
  await boxes(r, 0, end, async (type, s, e) => {
    if (type !== "moov") return;
    await boxes(r, s, e, async (type, s, e) => {
      if (type === "mvhd") {
        const b = await r.read(s, 32);
        const v1 = b[0] === 1;
        const scale = be32(b, v1 ? 20 : 12);
        const dur = v1 ? be32(b, 24) * 2 ** 32 + be32(b, 28) : be32(b, 16);
        if (scale) out.set("duration", Math.round((dur * 1000) / scale));
      }
      if (type !== "udta") return;
      await boxes(r, s, e, async (type, s, e) => {
        if (type !== "meta") return;
        // A full box (version + flags) in MP4; plain in old QuickTime files.
        const peek = await r.read(s, 8);
        const start = be32(peek, 0) === 0 ? s + 4 : s;
        await boxes(r, start, e, async (type, s, e) => {
          if (type !== "ilst") return;
          await boxes(r, s, e, async (item, s, e) => {
            const name = mp4Names[item];
            if (!name || (name === "lyrics" && !want.lyrics)) return;
            await boxes(r, s, e, async (type, s, e) => {
              if (type !== "data") return;
              const kind = (await r.read(s, 4))[3];
              const v = s + 8, len = e - v;
              if (name === "picture") {
                if (!out.tags.picture) out.tags.picture = { offset: v, length: len, mime: kind === 14 ? "image/png" : "image/jpeg" };
                return false;
              }
              if (len > 1 << 20) return false;
              const d = await r.read(v, len);
              if (name === "number" || name === "disc") out.set(name, be16(d, 2));
              else if (name === "year") out.set("year", year(utf8.decode(d)));
              else if (name === "artists") out.set("artists", splitArtists(utf8.decode(d)));
              else out.set(name, utf8.decode(d));
              return false;
            });
          });
          return false;
        });
        return false;
      });
    });
    return false;
  });
}

// ── WAV / AIFF ──

async function riff(r, out, want) {
  const h = await r.read(0, 12);
  let byteRate = 0, dataSize = 0;
  let at = 12;
  for (let i = 0; i < 64 && at + 8 <= (r.size || 2 ** 40); i++) {
    const c = await r.read(at, 8);
    if (c.length < 8) break;
    const id = ascii(c, 0, 4), len = le32(c, 4), body = at + 8;
    if (id === "fmt ") byteRate = le32(await r.read(body, 16), 8);
    else if (id === "data") dataSize = len;
    else if (id.toLowerCase() === "id3 ") await id3v2(r, body, out, want);
    else if (id === "LIST" && len < 1 << 20) {
      const b = await r.read(body, len);
      if (ascii(b, 0, 4) === "INFO") {
        for (let p = 4; p + 8 <= b.length; ) {
          const k = ascii(b, p, 4), n = le32(b, p + 4);
          const v = clean(legacyText(b.subarray(p + 8, p + 8 + n)));
          if (k === "INAM") out.set("title", v);
          else if (k === "IART") out.set("artists", splitArtists(v));
          else if (k === "IPRD") out.set("album", v);
          else if (k === "ICRD") out.set("year", year(v));
          else if (k === "ITRK" || k === "IPRT") out.set("number", num(v));
          p += 8 + n + (n & 1);
        }
      }
    }
    at = body + len + (len & 1);
  }
  if (byteRate && dataSize) out.set("duration", Math.round((dataSize * 1000) / byteRate));
  void h;
}

// 80-bit IEEE extended → number
function extended(b, o) {
  const exp = ((b[o] & 0x7f) << 8) | b[o + 1];
  const mant = be32(b, o + 2) * 2 ** 32 + be32(b, o + 6);
  return exp === 0 && mant === 0 ? 0 : mant * 2 ** (exp - 16383 - 63);
}

async function aiff(r, out, want) {
  let at = 12;
  for (let i = 0; i < 64 && at + 8 <= (r.size || 2 ** 40); i++) {
    const c = await r.read(at, 8);
    if (c.length < 8) break;
    const id = ascii(c, 0, 4), len = be32(c, 4), body = at + 8;
    if (id === "COMM") {
      const b = await r.read(body, 18);
      const frames = be32(b, 2), rate = extended(b, 8);
      if (rate) out.set("duration", Math.round((frames * 1000) / rate));
    } else if (id === "ID3 " || id === "id3 ") await id3v2(r, body, out, want);
    else if (id === "NAME") out.set("title", legacyText(await r.read(body, Math.min(len, 1024))));
    at = body + len + (len & 1);
  }
}

// ── APEv2 (Monkey's Audio, WavPack, sometimes MP3) ──

const apeNames = {
  TITLE: "title", ARTIST: "artists", ALBUM: "album", "ALBUM ARTIST": "albumArtist", ALBUMARTIST: "albumArtist",
  TRACK: "number", DISC: "disc", YEAR: "year", LYRICS: "lyrics",
};

async function apev2(r, out, want) {
  if (!r.size || r.size < 64) return;
  // The footer sits at the end, or before an ID3v1 tag.
  for (const end of [r.size, r.size - 128]) {
    const f = await r.read(end - 32, 32);
    if (ascii(f, 0, 8) !== "APETAGEX") continue;
    const size = le32(f, 12), count = le32(f, 16);
    if (size > 8 << 20) return;
    const start = end - size;
    const b = await r.read(start, size - 32);
    for (let p = 0, i = 0; i < count && p + 8 < b.length; i++) {
      const len = le32(b, p), flags = le32(b, p + 4);
      const z = b.indexOf(0, p + 8);
      if (z < 0) break;
      const key = ascii(b, p + 8, z - p - 8).toUpperCase();
      const v0 = z + 1;
      if (key === "COVER ART (FRONT)" && (flags & 6) === 2 && !out.tags.picture) {
        const zz = b.indexOf(0, v0);
        const name = ascii(b, v0, zz - v0).toLowerCase();
        out.tags.picture = { offset: start + zz + 1, length: len - (zz + 1 - v0), mime: name.endsWith(".png") ? "image/png" : "image/jpeg" };
      } else if ((flags & 6) === 0) {
        const name = apeNames[key];
        const v = utf8.decode(b.subarray(v0, v0 + len));
        if (name && (name !== "lyrics" || want.lyrics)) {
          if (name === "artists") out.set("artists", splitArtists(v.replace(/\0/g, ";")));
          else if (name === "number" || name === "disc") out.set(name, num(v));
          else if (name === "year") out.set("year", year(v));
          else out.set(name, v);
        }
      }
      p = v0 + len;
    }
    return;
  }
}

// Monkey's Audio header (3.98+): duration.
async function apeDuration(r, out) {
  const d = await r.read(0, 64);
  if (ascii(d, 0, 4) !== "MAC " || le16(d, 4) < 3980) return;
  const h = await r.read(le32(d, 8), 24);
  const blocksPerFrame = le32(h, 4), finalBlocks = le32(h, 8), frames = le32(h, 12), rate = le32(h, 20);
  if (rate && frames) out.set("duration", Math.round((((frames - 1) * blocksPerFrame + finalBlocks) * 1000) / rate));
}

// WavPack: total samples and the sample rate from the first block header.
const wvRates = [6000, 8000, 9600, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000, 64000, 88200, 96000, 192000];
async function wvDuration(r, start, out) {
  const h = await r.read(start, 32);
  if (ascii(h, 0, 4) !== "wvpk") return;
  const total = le32(h, 12), flags = le32(h, 24);
  const rate = wvRates[(flags >>> 23) & 0xf];
  if (rate && total !== 0xffffffff) out.set("duration", Math.round((total * 1000) / rate));
}

// ── Entry point ──

export async function readTags(r, ext, want = {}) {
  const out = new Out();
  const head = await r.read(0, 12);
  const magic = ascii(head, 0, 4);
  let start = 0;
  if (ascii(head, 0, 3) === "ID3") start = await id3v2(r, 0, out, want);
  const after = start ? await r.read(start, 12) : head;
  const m = ascii(after, 0, 4);
  if (m === "fLaC") await flac(r, start, out, want);
  else if (magic === "OggS") await ogg(r, out, want);
  else if (ascii(head, 4, 4) === "ftyp") await mp4(r, out, want);
  else if (magic === "RIFF" && ascii(head, 8, 4) === "WAVE") await riff(r, out, want);
  else if (magic === "FORM" && /^AIF[FC]$/.test(ascii(head, 8, 4))) await aiff(r, out, want);
  else if (m === "MAC ") {
    await apev2(r, out, want);
    await apeDuration(r, out);
  } else if (m === "wvpk") {
    await apev2(r, out, want);
    await wvDuration(r, start, out);
  }
  else if (ext === "mp3" || ext === "aac" || (after[0] === 0xff && (after[1] & 0xe0) === 0xe0)) {
    if (!out.tags.title) await apev2(r, out, want);
    if (!out.tags.title) await id3v1(r, out);
    if (!out.tags.duration && ext !== "aac") await mpegDuration(r, start, out);
  }
  const t = out.tags;
  delete t.pictureType;
  return t;
}

// Several artists in one field. Only clear separators, never "&" or "and"
// (too many band names have them). Same rule as the app's local music.
export function splitArtists(s) {
  return String(s || "")
    .split(/\s*(?:;|\/|、|\0)\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
}
