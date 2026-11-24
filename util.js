// Small helpers shared by the plugin's modules.

export const audioTypes = {
  mp3: "mp3", flac: "flac", m4a: "m4a", mp4: "m4a", aac: "aac", ogg: "ogg", opus: "opus",
  wav: "wav", aif: "aiff", aiff: "aiff", aifc: "aiff", ape: "ape", wv: "wv",
};
export const coverNames = ["cover", "folder", "front", "album", "albumart"];
export const coverExts = ["jpg", "jpeg", "png", "webp"];
export const skipDirs = /^(\.|@eaDir$|#recycle$|#snapshot$|\$RECYCLE\.BIN$|System Volume Information$|lost\+found$)/i;

export const fold = (s) => String(s || "").toLowerCase().trim().replace(/\s+/g, " ");
export const extOf = (name) => (/\.([^./]+)$/.exec(name)?.[1] || "").toLowerCase();
export const dirOf = (path) => path.slice(0, path.lastIndexOf("/")) || "/";
export const baseOf = (path) => path.slice(path.lastIndexOf("/") + 1);
export const stem = (name) => name.replace(/\.[^.]+$/, "");

// The folder an album lives in: CD1 / Disc 2 sub-folders count as their parent.
export function albumDir(path) {
  const dir = dirOf(path);
  return /^(cd|disc|disk)\s*\d+$/i.test(baseOf(dir)) ? dirOf(dir) : dir;
}

// No tags: "01. Artist - Title" → [artist, title].
export function fromFilename(name) {
  const n = stem(name).replace(/^\d{1,3}[\s.\-_]+/, "");
  const i = n.indexOf(" - ");
  return i <= 0 ? ["", n.trim()] : [n.slice(0, i).trim(), n.slice(i + 3).trim()];
}
