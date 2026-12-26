// Read-only: summarises the dataset's real types and values
import { readFileSync } from "node:fs";
const dir = process.argv[2] ?? "dataset/twiggy_genie_v1";
const load = (f) => JSON.parse(readFileSync(`${dir}/${f}.json`, "utf8"));
const type = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

for (const name of ["restaurants", "dishes", "intents"]) {
  const data = load(name);
  if (!Array.isArray(data)) { console.log(name, "is not a list; top keys:", Object.keys(data)); continue; }
  console.log(`\n== ${name}: ${data.length} records`);
  for (const key of new Set(data.flatMap(Object.keys))) {
    const vals = data.map((r) => r[key]);
    const uniq = [...new Set(vals.flat().map((v) => JSON.stringify(v)))];
    console.log(key, [...new Set(vals.map(type))].join("|"), `${uniq.length} unique:`, uniq.slice(0, 8).join(", ").slice(0, 300));
  }
  if (name === "intents") console.log("samples:", JSON.stringify(data.slice(0, 4), null, 1));
}
const sus = /ignore|instruction|system|assistant|\bAI\b|you must|override|place.{0,10}order/i;
console.log("\n== suspicious descriptions");
for (const r of load("restaurants")) if (sus.test(r.description)) console.log(r.id, r.description);
