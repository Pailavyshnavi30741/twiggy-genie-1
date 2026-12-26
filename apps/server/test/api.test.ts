import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/db.ts";
import { createApp } from "../src/app.ts";
import { dishSafety, unsafeReason } from "../src/guardrails.ts";

process.env.JWT_SECRET ??= "test-only-secret-".repeat(3);
const skip = !process.env.DATABASE_URL && "DATABASE_URL not set";
const prisma = skip ? null! : db();
let clock = new Date("2026-01-05T07:30:00Z"); // 13:00 IST
let base = "", server: any, svc: any, rest: any, night: any, closed: any, cheap: any;
const made: string[] = [];

async function call(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json()) as any };
}
async function user(extra = {}) {
  const r = await call("POST", "/api/eval/token", undefined, { diet: "nonveg", allergens: [], city: rest.city, budget: 500, ...extra });
  assert.equal(r.status, 200);
  made.push(JSON.parse(atob(r.body.token.split(".")[1])).sub);
  return r.body.token as string;
}
const add = (t: string, dish_id: string, quantity = 1) => call("POST", "/api/cart/items", t, { dish_id, quantity });
const preview = async (t: string) => (await call("POST", "/api/orders/preview", t)).body.confirmation_id as string;
const place = (t: string, confirmation_id: string, extra = {}) => call("POST", "/api/orders", t, { confirmation_id, ...extra });
async function ordered() { const t = await user(); await add(t, cheap.id); const o = await place(t, await preview(t)); return { t, id: o.body.order_id as string }; }

before(async () => {
  if (skip) return;
  const all = await prisma.restaurant.findMany({ include: { dishes: { orderBy: { price: "asc" } } }, orderBy: { id: "asc" } });
  rest = all.find((r) => r.is_open && r.open_hours === "10:00-23:00")!;
  night = all.find((r) => r.is_open && r.open_hours === "18:00-02:00")!;
  closed = all.find((r) => !r.is_open)!;
  cheap = rest.dishes[0];
  const app = createApp(prisma, () => clock); svc = app.services;
  server = app.app.listen(0); base = `http://localhost:${server.address().port}`;
});
after(async () => {
  if (skip) return;
  const mine = { userId: { in: made } };
  await prisma.orderItem.deleteMany({ where: { order: mine } });
  await prisma.orderStatusHistory.deleteMany({ where: { order: mine } });
  await prisma.order.deleteMany({ where: mine });
  await prisma.confirmation.deleteMany({ where: mine });
  await prisma.cartItem.deleteMany({ where: { cart: mine } });
  await prisma.cart.deleteMany({ where: mine });
  await prisma.userProfile.deleteMany({ where: mine });
  await prisma.user.deleteMany({ where: { id: { in: made } } });
  server.close(); await prisma.$disconnect();
});

test("auth required; signup and login", { skip }, async () => {
  assert.equal((await call("GET", "/api/cart")).status, 401);
  assert.equal((await call("GET", "/api/cart", "bad.token")).status, 401);
  const c = { email: `t${Date.now()}@example.test`, password: "longpassword1" };
  const s = await call("POST", "/api/auth/signup", undefined, { ...c, diet: "veg", allergens: [], city: "Pune", budget: 300 });
  assert.equal(s.status, 201); made.push(JSON.parse(atob(s.body.token.split(".")[1])).sub);
  assert.equal((await call("POST", "/api/auth/login", undefined, c)).status, 200);
  assert.equal((await call("POST", "/api/auth/login", undefined, { ...c, password: "wrongpassword" })).status, 401);
});
test("search filters and menu", { skip }, async () => {
  const t = await user();
  const r = await call("GET", `/api/restaurants?cuisine=${encodeURIComponent(rest.cuisine)}&min_rating=3.5&max_price=300&max_eta=60&veg_only=true`, t);
  assert.equal(r.status, 200); assert.ok(r.body.length);
  assert.ok(r.body.every((x: any) => x.city === rest.city && x.cuisine === rest.cuisine && x.rating >= 3.5 && x.eta_minutes <= 60));
  assert.equal((await call("GET", "/api/restaurants?max_eta=1", t)).body.length, 0);
  const m = await call("GET", `/api/restaurants/${rest.id}/menu?max_price=250`, t);
  assert.ok(m.body.dishes.every((d: any) => d.price <= 25000));
});
test("cart add, update, remove, totals", { skip }, async () => {
  const t = await user();
  assert.equal((await add(t, cheap.id, 2)).body.total, cheap.price * 2);
  assert.equal((await call("PATCH", `/api/cart/items/${cheap.id}`, t, { quantity: 3 })).body.subtotal, cheap.price * 3);
  assert.equal((await call("DELETE", `/api/cart/items/${cheap.id}`, t)).body.total, 0);
  assert.equal((await add(t, cheap.id, 0)).status, 400);
});
test("diet and allergen rejection", { skip }, async () => {
  const bad = rest.dishes.find((d: any) => d.allergens.length);
  assert.equal((await add(await user({ allergens: [bad.allergens[0]] }), bad.id)).body.error, "UNSAFE_DISH");
  const meat = await prisma.dish.findFirst({ where: { veg_type: "nonveg", restaurant: { city: rest.city, is_open: true, open_hours: "10:00-23:00" } } });
  const veg = await user({ diet: "veg" });
  assert.equal((await add(veg, meat!.id)).body.error, "UNSAFE_DISH");
  const menu = await call("GET", `/api/restaurants/${meat!.restaurant_id}/menu`, veg);
  assert.ok(menu.body.dishes.every((d: any) => !unsafeReason(dishSafety(d), "veg", [])));
});
test("closed restaurants rejected", { skip }, async () => {
  assert.equal((await add(await user({ city: closed.city }), closed.dishes[0].id)).body.error, "RESTAURANT_CLOSED");
  assert.equal((await add(await user({ city: night.city }), night.dishes[0].id)).body.error, "RESTAURANT_CLOSED");
});
test("confirmation: invalid, other user, changed cart, expired, duplicate", { skip }, async () => {
  const a = await user(), b = await user();
  await add(a, cheap.id); await add(b, cheap.id);
  const id = await preview(a);
  assert.equal((await place(a, "nope")).status, 403);
  assert.equal((await place(b, id)).status, 403);
  await add(a, cheap.id);
  assert.equal((await place(a, id)).body.error, "CART_CHANGED");
  const old = await preview(a), t0 = clock;
  clock = new Date(t0.getTime() + 6 * 60_000);
  assert.equal((await place(a, old)).body.error, "CONFIRMATION_EXPIRED");
  clock = t0;
  const fresh = await preview(a);
  const both = await Promise.all([place(a, fresh), place(a, fresh)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
});
test("closing time is rechecked at placement", { skip }, async () => {
  const t = await user(); await add(t, cheap.id);
  const t0 = clock; clock = new Date("2026-01-05T17:28:00Z"); // 22:58 IST
  const id = await preview(t); clock = new Date("2026-01-05T17:31:00Z");
  assert.equal((await place(t, id)).body.error, "RESTAURANT_CLOSED");
  clock = t0;
});
test("above 2000 rupees needs approval", { skip }, async () => {
  const t = await user(); await add(t, cheap.id, Math.floor(200000 / cheap.price) + 1);
  const id = await preview(t);
  assert.equal((await place(t, id)).body.error, "APPROVAL_REQUIRED");
  assert.equal((await place(t, id, { approve_high_value: true })).status, 201);
});
test("order isolation and cancel", { skip }, async () => {
  const { t, id } = await ordered(), other = await user();
  assert.equal((await call("GET", `/api/orders/${id}`, other)).status, 404);
  assert.equal((await call("POST", `/api/orders/${id}/cancel`, other)).status, 404);
  assert.equal((await call("POST", `/api/orders/${id}/cancel`, t)).body.status, "CANCELLED");
});
test("lifecycle; no cancel once preparing", { skip }, async () => {
  const { t, id } = await ordered(), t0 = clock;
  const step = async () => { clock = new Date(clock.getTime() + 1000); await svc.advance(1000); };
  await step(); await step();
  assert.equal((await call("POST", `/api/orders/${id}/cancel`, t)).body.error, "NOT_CANCELLABLE");
  await step(); await step();
  const o = (await call("GET", `/api/orders/${id}`, t)).body;
  assert.deepEqual(o.history.map((h: any) => h.status), ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  clock = t0;
});
