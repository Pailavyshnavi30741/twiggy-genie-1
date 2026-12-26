import express from "express";
import { z } from "zod";
import { services, ApiError } from "./services.ts";
import { createAgent } from "./agent.ts";
import { gemini, type Llm } from "./gemini.ts";
import { mountMcp } from "./mcp.ts";
import { sign, verify, hashPassword, checkPassword } from "./auth.ts";

const Profile = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().max(30)).max(20),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]),
  budget: z.number().positive(),
  address: z.string().max(200).optional(),
});
const Creds = z.object({ email: z.string().email().toLowerCase(), password: z.string().min(8).max(100) });
const num = z.coerce.number().nonnegative().optional();
const Filters = z.object({
  city: z.string().optional(), cuisine: z.string().optional(), veg_only: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  min_rating: num, max_price: num, max_eta: num, max_spice: num,
});
const Qty = z.number().int().min(1).max(50);

export function createApp(db: any, now?: () => Date, llm: Llm = gemini) {
  const s = services(db, now), app = express();
  app.use(express.json({ limit: "20kb" }));
  const newUser = (p: z.infer<typeof Profile>, extra = {}) =>
    db.user.create({ data: { ...extra, profile: { create: { ...p, budget: Math.round(p.budget * 100) } } } });

  app.get("/health", (_q, res) => { res.json({ ok: true }); }); // no database query: uptime pings stay cheap
  app.get("/health/db", async (_q, res) => { await db.$queryRaw`SELECT 1`; res.json({ ok: true }); });
  app.post("/api/eval/token", async (req, res) => { res.json({ token: sign((await newUser(Profile.extend({ allergens: Profile.shape.allergens.default([]), budget: z.number().positive().default(2000) }).parse(req.body))).id) }); });
  app.post("/api/auth/signup", async (req, res) => {
    const { email, password } = Creds.parse(req.body), p = Profile.parse(req.body);
    if (await db.user.findUnique({ where: { email } })) throw new ApiError(409, "EMAIL_TAKEN", "Email already registered");
    res.status(201).json({ token: sign((await newUser(p, { email, passwordHash: hashPassword(password) })).id) });
  });
  app.post("/api/auth/login", async (req, res) => {
    const { email, password } = Creds.parse(req.body);
    const u = await db.user.findUnique({ where: { email } });
    if (!u?.passwordHash || !checkPassword(password, u.passwordHash)) throw new ApiError(401, "BAD_LOGIN", "Wrong email or password");
    res.json({ token: sign(u.id) });
  });

  app.use(["/api", "/mcp"], async (req, res, next) => {
    let id: string;
    try { id = verify(req.headers.authorization?.replace(/^Bearer /, "") ?? ""); }
    catch { res.set("WWW-Authenticate", "Bearer"); throw new ApiError(401, "UNAUTHORIZED", "Valid bearer token required"); }
    if (!(await db.user.findUnique({ where: { id } }))) throw new ApiError(401, "UNAUTHORIZED", "Unknown user");
    res.locals.user = id; next();
  });
  const u = (res: express.Response) => res.locals.user as string;
  const p = (v: unknown) => z.string().parse(v);

  app.get("/api/restaurants", async (req, res) => { res.json(await s.search(u(res), Filters.parse(req.query))); });
  app.get("/api/restaurants/:id/menu", async (req, res) => { res.json(await s.menu(u(res), p(req.params.id), Filters.parse(req.query))); });
  app.get("/api/cart", async (_q, res) => { res.json(await s.cart(u(res))); });
  app.post("/api/cart/items", async (req, res) => {
    const b = z.object({ dish_id: z.string(), quantity: Qty.default(1) }).parse(req.body);
    res.status(201).json(await s.setItem(u(res), b.dish_id, b.quantity, "add"));
  });
  app.patch("/api/cart/items/:dishId", async (req, res) => { res.json(await s.setItem(u(res), p(req.params.dishId), z.object({ quantity: Qty }).parse(req.body).quantity, "set")); });
  app.delete("/api/cart/items/:dishId", async (req, res) => { res.json(await s.removeItem(u(res), p(req.params.dishId))); });
  app.post("/api/orders/preview", async (_q, res) => { res.json(await s.preview(u(res))); });
  app.post("/api/orders", async (req, res) => {
    const b = z.object({ confirmation_id: z.string().min(1), approve_high_value: z.boolean().default(false) }).parse(req.body);
    res.status(201).json(await s.place(u(res), b.confirmation_id, b.approve_high_value));
  });
  app.get("/api/orders/:id", async (req, res) => { res.json(await s.track(u(res), p(req.params.id))); });
  app.post("/api/orders/:id/cancel", async (req, res) => { res.json(await s.cancel(u(res), p(req.params.id))); });

  app.get("/api/profile", async (_q, res) => {
    const { userId, budget, ...rest } = await db.userProfile.findUnique({ where: { userId: u(res) } });
    res.json({ ...rest, budget: budget / 100 });
  });
  app.put("/api/profile", async (req, res) => {
    const b = Profile.parse(req.body);
    await db.userProfile.update({ where: { userId: u(res) }, data: { ...b, budget: Math.round(b.budget * 100) } });
    res.json(b);
  });
  app.get("/api/orders", async (_q, res) => {
    const list = await db.order.findMany({ where: { userId: u(res) }, orderBy: { id: "desc" }, take: 20 });
    res.json(await Promise.all(list.map((o: any) => s.track(u(res), o.id))));
  });
  const chat = createAgent(llm, db);
  app.post("/api/chat", async (req, res) => {
    const { message } = z.object({ message: z.string().trim().min(1).max(1000) }).parse(req.body);
    const { userId, ...profile } = await db.userProfile.findUnique({ where: { userId: u(res) } });
    res.json(await chat(userId, message, `http://127.0.0.1:${req.socket.localPort}/mcp`, req.headers.authorization!, profile));
  });
  mountMcp(app, s);

  app.use((e: any, _q: express.Request, res: express.Response, _n: express.NextFunction) => {
    if (e instanceof ApiError) return void res.status(e.status).json({ error: e.code, message: e.message });
    if (e instanceof z.ZodError || e.type === "entity.parse.failed") return void res.status(400).json({ error: "BAD_REQUEST", message: "Invalid input" });
    console.error(e.message);
    res.status(500).json({ error: "INTERNAL", message: "Something went wrong" });
  });
  return { app, services: s };
}
