// What account() says for common setup mistakes:
// node test/errors.mjs <working server> <user> <pass>
import { makeHost } from "./host.mjs";
const [server, username, password] = process.argv.slice(2);
const cases = [
  ["works", { server, username, password }],
  ["wrong password", { server, username, password: `${password}-wrong` }],
  ["missing folder", { server: `${server}/no-such-folder`, username, password }],
  ["without /dav (OpenList)", { server: server.replace(/\/dav(\/.*)?$/, ""), username, password }],
  ["no scheme", { server: server.replace(/^https?:\/\//, ""), username, password }],
  ["unreachable", { server: "http://127.0.0.1:1", username, password }],
  ["empty", { server: "" }],
];
const settings = {};
makeHost(settings);
const p = await import("../index.js");
for (const [name, s] of cases) {
  for (const k of Object.keys(settings)) delete settings[k];
  Object.assign(settings, s);
  try {
    console.log(`${name} → ok`, JSON.stringify(await p.account()));
  } catch (e) {
    console.log(`${name} → ${e.code || "-"}: ${e.message}`);
  }
}
process.exit(0);
