// Terminal chat against a running server
import { createInterface } from "node:readline/promises";
const B = process.env.API_URL ?? "http://localhost:4000";
const post = async (path: string, body: unknown, token?: string) =>
  (await fetch(B + path, { method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })).json() as any;
const { token } = await post("/api/eval/token", { diet: "veg", allergens: [], city: "Hyderabad", budget: 500 });
const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.on("close", () => process.exit(0));
console.log("Genie test chat (vegetarian, Hyderabad). Ctrl+C to quit.");
for (;;) {
  const message = (await rl.question("\nYou: ")).trim();
  if (!message) continue;
  const r = await post("/api/chat", { message }, token);
  for (const t of r.trace ?? []) console.log(`  [tool] ${t.tool} ${JSON.stringify(t.args)}`);
  console.log(`Genie: ${r.reply ?? r.message}`);
}
