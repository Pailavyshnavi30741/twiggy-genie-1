// Test-only server: real API, MCP and database; scripted Gemini; fixed 13:00 IST start
import { db } from "../src/db.ts";
import { createApp } from "../src/app.ts";
const t0 = Date.now(), now = () => new Date(Date.parse("2026-01-05T07:30:00Z") + Date.now() - t0);
const { app, services } = createApp(db(), now, async ({ contents }) => {
  const last = contents.at(-1)!.parts[0];
  if (last.functionResponse) return { role: "model", parts: [{ text: "Here are some options." }] };
  return { role: "model", parts: [{ functionCall: { name: "search_restaurants", args: { max_price: 500 } } }] };
});
setInterval(() => services.advance(3000), 1000);
app.listen(4000);
