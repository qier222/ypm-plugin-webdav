// Scans twice with the same data folder: node test/rescan.mjs <server> <user> <pass>
import { makeHost } from "./host.mjs";
import { stats } from "./count.mjs";
const [server, username = "", password = ""] = process.argv.slice(2);
const dir = makeHost({ server, username, password });
let p = await import("../index.js");
await p.account();
await p._scanning();
console.log("first scan", JSON.stringify(stats));
const n1 = (await p.library({ kind: "tracks" })).tracks.length;
Object.assign(stats, { requests: 0, bytes: 0, byMethod: {} });
// Test Connection with the saved settings starts the rescan.
console.log((await p.testConnection({ settings: { server, username, password } })).message);
await p._scanning();
console.log("rescan", JSON.stringify(stats), "tracks", n1, (await p.library({ kind: "tracks" })).tracks.length);
const wv = (await p.library({ kind: "tracks" })).tracks.find((t) => t.name === "WV Song");
console.log("wv duration", wv.duration);
