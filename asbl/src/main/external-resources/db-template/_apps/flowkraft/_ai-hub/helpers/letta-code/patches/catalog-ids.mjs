// Letta Code's model list stays whole whatever providers are connected (see README.md). One change to the bundle letta.js of the
// pinned Letta Code:
// refreshRuntimeModelCatalog builds the local model catalog (one entry per model and thinking level, with its context window and
// level) from the connected providers' models, and applyCatalogModels keeps it only when every entry's id is unique. The ids come
// from uniqueLocalModelIds: a model's own id when no other provider has the same one, else its handle. Those can still meet: with
// OpenAI, OpenCode Go and OpenRouter connected, OpenAI's gpt-6-luna takes its handle "openai/gpt-6-luna" (OpenCode Go has a gpt-6-luna
// too) and OpenRouter's openrouter/openai/gpt-6-luna keeps its own id, "openai/gpt-6-luna". One such pair and the whole catalog is
// dropped: `letta model list` prints [] and the App Server's model list loses every thinking level and context window.
// The change: before applyCatalogModels, an id that several entries share becomes the entry's handle (plus "-<level>"); an entry
// with the same handle and level as one already kept is dropped (the same model twice); a clash left after that gets "~2", "~3".
// Entries whose id was unique keep it. The hub reads a model's levels by handle and updateArgs.reasoning_effort, never by id.
// usage: node catalog-ids.mjs <letta.js>. Run at image build (the Dockerfile). Idempotent on a bundle it patched itself; exits 1 (the
// build stops) when an anchor is not found exactly once (e.g. after an upgrade: find the same code in the new letta.js and adjust
// that anchor here, or drop this patch when Letta Code fixed it) or the bundle was patched by another catalog-ids.mjs.
import { readFileSync, writeFileSync } from "node:fs";
const file = process.argv[2];
if (!file) { console.error("catalog-ids: usage: node catalog-ids.mjs <letta.js>"); process.exit(1); }
let s = readFileSync(file, "utf8");
const count = (x) => s.split(x).length - 1;
const once = (x) => { const n = count(x); if (n !== 1) { console.error(`catalog-ids: expected 1 x, found ${n} x: ${x.slice(0, 80)}`); process.exit(1); } };
const swap = (from, to) => { once(from); s = s.split(from).join(to); };

const CODE = `function catalogIdsUnique(list) {
  const n = new Map();
  for (const m of list) n.set(m.id, (n.get(m.id) || 0) + 1);
  const used = new Set();
  const out = [];
  for (const m of list) {
    const level = m.updateArgs ? m.updateArgs.reasoning_effort : undefined;
    let id = n.get(m.id) > 1 ? (level ? m.handle + "-" + level : m.handle) : m.id;
    if (used.has(id)) {
      if (out.some((o) => o.handle === m.handle && (o.updateArgs ? o.updateArgs.reasoning_effort : undefined) === level)) continue;
      let k = 2;
      while (used.has(id + "~" + k)) k++;
      id = id + "~" + k;
    }
    used.add(id);
    out.push(id === m.id ? m : { ...m, id });
  }
  return out;
}
`;
const AT = `\nfunction toRuntimeCatalogModels(entries2) {\n`;
const FROM = `    return applyCatalogModels(toRuntimeCatalogModels(available.models), {`;
const TO = `    return applyCatalogModels(catalogIdsUnique(toRuntimeCatalogModels(available.models)), {`;

if (count(CODE) === 1 && count(TO) === 1) { console.log("catalog-ids: already patched"); process.exit(0); }
if (count("\nfunction catalogIdsUnique(")) { console.error("catalog-ids: the bundle was patched by another catalog-ids.mjs: start from a fresh one"); process.exit(1); }
for (const f of ["function applyCatalogModels(", "function uniqueLocalModelIds(", "async function refreshRuntimeModelCatalog("]) once(`\n${f}`);
swap(AT, `\n// catalog-ids.mjs: unique catalog ids (see /patches/catalog-ids.mjs)\n${CODE}function toRuntimeCatalogModels(entries2) {\n`);
swap(FROM, TO);
writeFileSync(file, s);
console.log("catalog-ids: patched (the model catalog's ids made unique, so no provider set empties it)");
