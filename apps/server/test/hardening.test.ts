import { test, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { unsafeReason } from "../src/guardrails.ts";

process.env.JWT_SECRET ??= "test-only-secret-".repeat(3);
const skip = !process.env.DATABASE_URL && "DATABASE_URL not set";
const prisma = skip ? null! : db();
after(() => prisma?.$disconnect());
const safe = (allergens: string[], avoid: string) => unsafeReason({ isVeg: true, isEgg: false, isJain: true, allergens }, "veg", [avoid]);

test("allergen synonyms", () => {
  for (const [has, avoid] of [["peanut", "Groundnuts"], ["tree_nut", "nuts"], ["tree_nut", "Tree Nuts"], ["dairy", "lactose"], ["gluten", "wheat"]]) assert.ok(safe([has], avoid), avoid);
  assert.match(safe([], "sesame")!, /cannot verify/);
});

test("budget approval, natural yes, restart memory, chat allergy at add", { skip }, async (t) => {
  const rest = await prisma.restaurant.findFirstOrThrow({ where: { is_open: true, open_hours: "10:00-23:00" }, include: { dishes: { where: { veg_type: "veg", allergens: { isEmpty: false } }, orderBy: { price: "asc" } } }, orderBy: { id: "asc" } });
  const dish = rest.dishes[0];
  let script: any[] = [], userId = "";
  const fc = (name: string, args = {}) => ({ role: "model", parts: [{ functionCall: { name, args } }] });
  const start = () => createApp(prisma, () => new Date("2026-01-05T07:30:00Z"), async () => script.shift() ?? { role: "model", parts: [{ text: "ok" }] }).app.listen(0);
  let server = start();
  const post = async (path: string, body: unknown, token?: string) =>
    (await fetch(`http://localhost:${(server.address() as any).port}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })).json() as any;
  t.after(async () => {
    const w = { userId };
    await prisma.orderItem.deleteMany({ where: { order: w } }); await prisma.orderStatusHistory.deleteMany({ where: { order: w } });
    await prisma.order.deleteMany({ where: w }); await prisma.confirmation.deleteMany({ where: w });
    await prisma.cartItem.deleteMany({ where: { cart: w } }); await prisma.cart.deleteMany({ where: w });
    await prisma.userProfile.deleteMany({ where: w }); await prisma.user.delete({ where: { id: userId } });
    server.close();
  });
  const { token } = await post("/api/eval/token", { diet: "veg", allergens: [], city: rest.city, budget: 1 });
  userId = JSON.parse(atob(token.split(".")[1])).sub;
  const chat = (message: string, ...r: any[]) => { script = r; return post("/api/chat", { message }, token); };

  await chat("add it", fc("add_to_cart", { dish_id: dish.id }));
  const p = await post("/api/orders/preview", {}, token);
  assert.equal(p.requires_approval, true);
  assert.equal((await post("/api/orders", { confirmation_id: p.confirmation_id }, token)).error, "APPROVAL_REQUIRED");
  await chat("preview order");
  assert.doesNotMatch((await chat("yes")).reply, /Order placed/); // over budget: a bare yes is not enough
  await chat("preview order");
  assert.match((await chat("confirm order over budget")).reply, /Order placed/);

  await chat(`I have a ${dish.allergens[0].replace("_", " ")} allergy`);
  server.close(); server = start(); // restart: memory must come from the database
  const r = await chat("add it again", fc("add_to_cart", { dish_id: dish.id }));
  assert.equal(r.trace.length, 0); assert.equal(r.cart.items.length, 0);
});
test("plain yes places a within-budget previewed order", { skip }, async (t) => {
  const d = await prisma.dish.findFirstOrThrow({ where: { restaurant: { is_open: true, open_hours: "10:00-23:00" } }, include: { restaurant: true }, orderBy: { price: "asc" } });
  const server = createApp(prisma, () => new Date("2026-01-05T07:30:00Z"), async () => ({ role: "model", parts: [{ text: "ok" }] })).app.listen(0);
  const post = async (path: string, body: unknown, token?: string) =>
    (await fetch(`http://localhost:${(server.address() as any).port}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })).json() as any;
  const { token } = await post("/api/eval/token", { diet: "nonveg", allergens: [], city: d.restaurant.city, budget: 1900 });
  const userId = JSON.parse(atob(token.split(".")[1])).sub, w = { userId };
  t.after(async () => {
    await prisma.orderItem.deleteMany({ where: { order: w } }); await prisma.orderStatusHistory.deleteMany({ where: { order: w } });
    await prisma.order.deleteMany({ where: w }); await prisma.confirmation.deleteMany({ where: w });
    await prisma.cart.deleteMany({ where: w }); await prisma.userProfile.deleteMany({ where: w }); await prisma.user.delete({ where: { id: userId } });
    server.close();
  });
  await post("/api/cart/items", { dish_id: d.id }, token);
  await post("/api/chat", { message: "preview order" }, token);
  assert.match((await post("/api/chat", { message: "yes" }, token)).reply, /Order placed/);
});
