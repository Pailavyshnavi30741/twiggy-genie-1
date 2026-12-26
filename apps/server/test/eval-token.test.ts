import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/db.ts";
import { createApp } from "../src/app.ts";

process.env.JWT_SECRET ??= "test-only-secret-".repeat(3);
const skip = !process.env.DATABASE_URL && "DATABASE_URL not set";
test("eval token works with no budget, as in the sample intents", { skip }, async () => {
  const prisma = db(), server = createApp(prisma).app.listen(0);
  const res = await fetch(`http://localhost:${(server.address() as any).port}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Pune" }) });
  const { token } = (await res.json()) as any;
  assert.ok(token);
  const id = JSON.parse(atob(token.split(".")[1])).sub;
  assert.equal((await prisma.userProfile.findUnique({ where: { userId: id } }))!.budget, 200_000);
  await prisma.userProfile.delete({ where: { userId: id } }); await prisma.user.delete({ where: { id } });
  server.close(); await prisma.$disconnect();
});
