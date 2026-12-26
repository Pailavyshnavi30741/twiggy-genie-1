import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { db } from "../src/db.ts";
import { createApp } from "../src/app.ts";

process.env.JWT_SECRET ??= "test-only-secret-".repeat(3);
const skip = !process.env.DATABASE_URL && "DATABASE_URL not set";
const prisma = skip ? null! : db();
let clock = new Date("2026-01-05T07:30:00Z"), base = "", server: any, rest: any, cheap: any;
const made: string[] = [], clients: Client[] = [];

async function connect(extra = {}) {
  const r = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: [], city: rest.city, budget: 500, ...extra }) });
  const { token } = (await r.json()) as any;
  made.push(JSON.parse(atob(token.split(".")[1])).sub);
  const c = new Client({ name: "test", version: "1" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  await c.listTools(); // makes the client validate outputs against the schemas
  clients.push(c);
  return async (name: string, args: any = {}) => {
    const out: any = await c.callTool({ name, arguments: args });
    let data = out.structuredContent;
    if (!data) try { data = JSON.parse(out.content[0].text); } catch { data = { error: out.content[0].text }; }
    return { error: !!out.isError, data };
  };
}
before(async () => {
  if (skip) return;
  rest = await prisma.restaurant.findFirst({ where: { is_open: true, open_hours: "10:00-23:00" }, include: { dishes: { where: { veg_type: "veg" }, orderBy: { price: "asc" } } }, orderBy: { id: "asc" } });
  cheap = rest.dishes[0];
  server = createApp(prisma, () => clock).app.listen(0); base = `http://localhost:${server.address().port}`;
});
after(async () => {
  if (skip) return;
  await Promise.all(clients.map((c) => c.close()));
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

test("missing and invalid tokens get 401", { skip }, async () => {
  for (const headers of [{}, { authorization: "Bearer nonsense" }] as Record<string, string>[])
    assert.equal((await fetch(`${base}/mcp`, { method: "POST", headers })).status, 401);
});
test("exactly eight tools with schemas", { skip }, async () => {
  await connect();
  const { tools } = await clients.at(-1)!.listTools();
  assert.deepEqual(tools.map((t) => t.name), ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"]);
  assert.ok(tools.every((t) => t.inputSchema && t.outputSchema));
});
test("all eight tools, end to end", { skip }, async () => {
  const call = await connect({ budget: 2000 });
  assert.ok((await call("search_restaurants", { max_eta: 90 })).data.restaurants.length);
  const menu = await call("get_menu", { restaurant_id: rest.id });
  assert.ok(menu.data.dishes.every((d: any) => d.veg_type === "veg"));
  assert.equal(menu.data.restaurant.description, undefined);
  await call("add_to_cart", { dish_id: cheap.id });
  assert.equal((await call("add_to_cart", { dish_id: cheap.id, quantity: 3, mode: "set" })).data.total, cheap.price * 3);
  assert.equal((await call("view_cart")).data.items[0].dish_id, cheap.id);
  const p = await call("preview_order");
  const o = await call("place_order", { confirmation_id: p.data.confirmation_id });
  assert.equal(o.data.status, "PLACED");
  assert.equal((await call("place_order", { confirmation_id: p.data.confirmation_id })).data.error, "CONFIRMATION_USED");
  assert.equal((await call("track_order", { order_id: o.data.order_id })).data.items.length, 1);
  assert.equal((await call("cancel_order", { order_id: o.data.order_id })).data.status, "CANCELLED");
});
test("invalid input, diet, allergen", { skip }, async () => {
  const call = await connect();
  assert.ok((await call("add_to_cart", { dish_id: cheap.id, quantity: -1 })).error);
  const meat = await prisma.dish.findFirst({ where: { veg_type: "nonveg", restaurant: { city: rest.city, is_open: true, open_hours: "10:00-23:00" } } });
  assert.equal((await call("add_to_cart", { dish_id: meat!.id })).data.error, "UNSAFE_DISH");
  const bad = rest.dishes.find((d: any) => d.allergens.length);
  const allergic = await connect({ allergens: [bad.allergens[0]] });
  assert.equal((await allergic("add_to_cart", { dish_id: bad.id })).data.error, "UNSAFE_DISH");
});
test("cross-user, changed cart, expiry, high value", { skip }, async () => {
  const a = await connect(), b = await connect();
  await a("add_to_cart", { dish_id: cheap.id }); await b("add_to_cart", { dish_id: cheap.id });
  const id = (await a("preview_order")).data.confirmation_id;
  assert.equal((await b("place_order", { confirmation_id: id })).data.error, "INVALID_CONFIRMATION");
  await a("add_to_cart", { dish_id: cheap.id });
  assert.equal((await a("place_order", { confirmation_id: id })).data.error, "CART_CHANGED");
  const old = (await a("preview_order")).data.confirmation_id, t0 = clock;
  clock = new Date(t0.getTime() + 6 * 60_000);
  assert.equal((await a("place_order", { confirmation_id: old })).data.error, "CONFIRMATION_EXPIRED");
  clock = t0;
  const o = await a("place_order", { confirmation_id: (await a("preview_order")).data.confirmation_id });
  for (const tool of ["track_order", "cancel_order"]) assert.equal((await b(tool, { order_id: o.data.order_id })).data.error, "NOT_FOUND");
  assert.equal((await b("view_cart")).data.items[0].quantity, 1);
  await b("add_to_cart", { dish_id: cheap.id, quantity: 50, mode: "set" });
  const big = await b("preview_order");
  assert.equal(big.data.requires_approval, true);
  assert.equal((await b("place_order", { confirmation_id: big.data.confirmation_id })).data.error, "APPROVAL_REQUIRED");
  assert.equal(big.data.over_default_budget, true);
});
