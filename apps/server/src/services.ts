// All business rules live here so the REST API and MCP server share them
import { unsafeReason, dishSafety, isOpen, needsHighValueApproval, newConfirmationId, cartHash } from "./guardrails.ts";

export class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
const fail = (status: number, code: string, msg: string): never => { throw new ApiError(status, code, msg); };

export const open = (r: any, now: Date) => r.is_open && isOpen(...(r.open_hours.split("-") as [string, string]), now);

export function services(db: any, now: () => Date = () => new Date()) {
  let placed = 0, idleAt = -1; // placed counts new orders
  const profile = async (userId: string, tx = db) =>
    (await tx.userProfile.findUnique({ where: { userId } })) ?? fail(401, "UNAUTHORIZED", "Unknown user");

  // Travel: straight-line distance at 20 km/h. The user is placed at the average of their city's restaurants.
  async function travel(city: string) {
    const { _avg: c } = await db.restaurant.aggregate({ where: { city }, _avg: { lat: true, lng: true } });
    return (r: { lat: number; lng: number }) => {
      const rad = Math.PI / 180;
      const h = Math.sin(((r.lat - c.lat) * rad) / 2) ** 2 +
        Math.cos(c.lat * rad) * Math.cos(r.lat * rad) * Math.sin(((r.lng - c.lng) * rad) / 2) ** 2;
      return Math.ceil(12742 * Math.asin(Math.sqrt(h)) * 3);
    };
  }

  function check(dish: any, p: any) {
    const r = dish.restaurant;
    if (r.city !== p.city) fail(422, "OUT_OF_CITY", "Restaurant is not in your city");
    if (!open(r, now())) fail(422, "RESTAURANT_CLOSED", `${r.name} is closed`);
    const why = unsafeReason(dishSafety(dish), p.diet, p.allergens);
    if (why) fail(422, "UNSAFE_DISH", `${dish.name}: ${why}`);
  }

  async function search(userId: string, f: any) {
    const p = await profile(userId), city = f.city ?? p.city, minutes = await travel(city);
    const rows = await db.restaurant.findMany({
      where: { city, is_open: true, ...(f.cuisine && { cuisine: { equals: f.cuisine, mode: "insensitive" } }), ...(f.min_rating && { rating: { gte: f.min_rating } }) },
      include: { dishes: true },
    });
    return rows.filter((r: any) => open(r, now())).flatMap((r: any) => {
      const t = minutes(r);
      const dishes = r.dishes.filter((d: any) =>
        !unsafeReason(dishSafety(d), p.diet, p.allergens) && (!f.veg_only || d.veg_type === "veg") &&
        (f.max_price === undefined || d.price <= f.max_price * 100) && (f.max_eta === undefined || d.prep_minutes + t <= f.max_eta));
      if (!dishes.length) return [];
      const { dishes: _, description, ...info } = r; // untrusted description is not returned in lists
      return [{ ...info, eta_minutes: Math.min(...dishes.map((d: any) => d.prep_minutes)) + t, matching_dishes: dishes.length }];
    }).sort((a: any, b: any) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
  }

  async function menu(userId: string, id: string, f: any = {}) {
    const p = await profile(userId);
    const r = (await db.restaurant.findUnique({ where: { id }, include: { dishes: { orderBy: { id: "asc" } } } })) ?? fail(404, "NOT_FOUND", "No such restaurant");
    const t = (await travel(r.city))(r);
    const { dishes, ...info } = r;
    return {
      restaurant: { ...info, open_now: open(r, now()) },
      dishes: dishes.filter((d: any) => !unsafeReason(dishSafety(d), p.diet, p.allergens) && (!f.veg_only || d.veg_type === "veg") &&
        (f.max_price === undefined || d.price <= f.max_price * 100) && (f.max_spice === undefined || d.spice_level <= f.max_spice))
        .map((d: any) => ({ ...d, eta_minutes: d.prep_minutes + t })),
    };
  }

  async function summary(userId: string, tx = db) {
    const cart = await tx.cart.findUnique({ where: { userId }, include: { items: { include: { dish: { include: { restaurant: true } } }, orderBy: { dishId: "asc" } } } });
    const rows = cart?.items ?? [];
    const items = rows.map((i: any) => ({ dishId: i.dishId, name: i.dish.name, restaurant_id: i.dish.restaurant_id, price: i.dish.price, quantity: i.quantity, line_total: i.dish.price * i.quantity }));
    const subtotal = items.reduce((s: number, i: any) => s + i.line_total, 0);
    return { rows, view: { items, subtotal, total: subtotal, requires_approval: needsHighValueApproval(subtotal) } };
  }

  // Row lock: one change or order at a time per user
  const locked = <T>(userId: string, fn: (tx: any, cartId: string) => Promise<T>): Promise<T> =>
    db.$transaction(async (tx: any) => {
      const cart = await tx.cart.upsert({ where: { userId }, create: { userId }, update: {} });
      await tx.$queryRaw`SELECT id FROM "Cart" WHERE id = ${cart.id} FOR UPDATE`;
      return fn(tx, cart.id);
    });

  const setItem = (userId: string, dishId: string, quantity: number, mode: "add" | "set") =>
    locked(userId, async (tx, cartId) => {
      const dish = (await tx.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } })) ?? fail(404, "NOT_FOUND", "No such dish");
      const { rows } = await summary(userId, tx);
      const current = rows.find((i: any) => i.dishId === dishId);
      if (mode === "set" && !current) fail(404, "NOT_IN_CART", "Dish is not in your cart");
      check(dish, await profile(userId, tx));
      if (rows.some((i: any) => i.dish.restaurant_id !== dish.restaurant_id)) fail(409, "DIFFERENT_RESTAURANT", "A cart can hold one restaurant only");
      const q = mode === "add" ? (current?.quantity ?? 0) + quantity : quantity;
      if (q > 50) fail(422, "TOO_MANY", "Maximum 50 per dish");
      await tx.cartItem.upsert({ where: { cartId_dishId: { cartId, dishId } }, create: { cartId, dishId, quantity: q }, update: { quantity: q } });
      return (await summary(userId, tx)).view;
    });

  const removeItem = (userId: string, dishId: string) => locked(userId, async (tx, cartId) => {
    const { count } = await tx.cartItem.deleteMany({ where: { cartId, dishId } });
    if (!count) fail(404, "NOT_IN_CART", "Dish is not in your cart");
    return (await summary(userId, tx)).view;
  });

  async function validated(userId: string, tx: any) {
    const s = await summary(userId, tx), p = await profile(userId, tx);
    if (!s.rows.length) fail(422, "EMPTY_CART", "Cart is empty");
    s.rows.forEach((i: any) => check(i.dish, p));
    return s;
  }

  const preview = (userId: string) => locked(userId, async (tx) => {
    const { view } = await validated(userId, tx);
    const { budget } = await profile(userId, tx);
    view.requires_approval ||= view.total > budget;
    const c = await tx.confirmation.create({ data: { id: newConfirmationId(), userId, cartHash: cartHash(view.items), total: view.total, expiresAt: new Date(now().getTime() + 5 * 60_000) } });
    return { ...view, over_default_budget: view.total > budget, confirmation_id: c.id, expires_at: c.expiresAt };
  });

  const place = (userId: string, id: string, approved: boolean) => locked(userId, async (tx, cartId) => {
    const c = await tx.confirmation.findFirst({ where: { id, userId } });
    if (!c) fail(403, "INVALID_CONFIRMATION", "Invalid confirmation ID");
    if (c.usedAt) fail(409, "CONFIRMATION_USED", "Confirmation already used");
    if (c.expiresAt <= now()) fail(410, "CONFIRMATION_EXPIRED", "Confirmation expired, preview again");
    const { view } = await validated(userId, tx);
    if (cartHash(view.items) !== c.cartHash) fail(409, "CART_CHANGED", "Cart changed, preview again");
    if ((view.requires_approval || view.total > (await profile(userId, tx)).budget) && !approved) fail(422, "APPROVAL_REQUIRED", "Total is above ₹2,000 or your budget: explicit approval needed");
    const used = await tx.confirmation.updateMany({ where: { id, usedAt: null }, data: { usedAt: now() } });
    if (used.count !== 1) fail(409, "CONFIRMATION_USED", "Confirmation already used");
    const order = await tx.order.create({ data: {
      userId, confirmationId: id, total: view.total,
      items: { create: view.items.map((i: any) => ({ dishId: i.dishId, name: i.name, price: i.price, quantity: i.quantity })) },
      history: { create: { status: "PLACED", at: now() } } } });
    placed++;
    await tx.cartItem.deleteMany({ where: { cartId } });
    return { order_id: order.id, status: order.status, total: order.total };
  });

  async function track(userId: string, id: string) {
    const o = (await db.order.findFirst({ where: { id, userId }, include: { items: true, history: { orderBy: { at: "asc" } } } })) ?? fail(404, "NOT_FOUND", "No such order");
    return { order_id: o.id, status: o.status, total: o.total,
      items: o.items.map((i: any) => ({ dishId: i.dishId, name: i.name, price: i.price, quantity: i.quantity })),
      history: o.history.map((h: any) => ({ status: h.status, at: h.at })) };
  }

  async function cancel(userId: string, id: string) {
    await track(userId, id);
    await db.$transaction(async (tx: any) => {
      const r = await tx.order.updateMany({ where: { id, userId, status: { in: ["PLACED", "ACCEPTED"] } }, data: { status: "CANCELLED" } });
      if (!r.count) fail(409, "NOT_CANCELLABLE", "Order can no longer be cancelled");
      await tx.orderStatusHistory.create({ data: { orderId: id, status: "CANCELLED", at: now() } });
    });
    return track(userId, id);
  }

  // Moves each order one step once it has waited stepMs
  async function advance(stepMs: number) {
    const seen = placed;
    if (seen === idleAt) return;
    const flow = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
    const orders = await db.order.findMany({ where: { status: { in: flow.slice(0, 4) } }, include: { history: { orderBy: { at: "desc" }, take: 1 } } });
    if (!orders.length) idleAt = seen;
    for (const o of orders) {
      if (now().getTime() - o.history[0].at.getTime() < stepMs) continue;
      const next = flow[flow.indexOf(o.status) + 1];
      await db.$transaction(async (tx: any) => {
        const r = await tx.order.updateMany({ where: { id: o.id, status: o.status }, data: { status: next } });
        if (r.count) await tx.orderStatusHistory.create({ data: { orderId: o.id, status: next, at: now() } });
      });
    }
  }

  return { search, menu, cart: async (u: string) => (await summary(u)).view, setItem, removeItem, preview, place, track, cancel, advance };
}
