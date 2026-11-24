// A wrong password must not keep hammering the server (OpenList locks the IP
// out after 5 failures). node test/lockout.mjs <server> <user>
import { makeHost } from "./host.mjs";
import { stats } from "./count.mjs";
const [server, username] = process.argv.slice(2);
makeHost({ server, username, password: "wrong" });
const p = await import("../index.js");
const run = async (name, f) => {
  try { await f(); console.log(name, "→ ok"); } catch (e) { console.log(name, "→", e.code, e.message); }
};
for (let i = 0; i < 4; i++) {
  await run("account", () => p.account());
  await run("search", () => p.search({ query: "a" }));
  await run("library", () => p.library({ kind: "tracks" }));
}
console.log("requests sent:", stats.requests);
for (let i = 0; i < 6; i++) await run(`test ${i + 1}`, () => p.testConnection({ settings: { server, username, password: "wrong" } }));
console.log("requests sent:", stats.requests);
process.exit(0);
