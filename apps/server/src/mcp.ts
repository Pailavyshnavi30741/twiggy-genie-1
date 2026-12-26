// MCP layer: input/output schemas only. All rules come from services.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Express } from "express";
import { z } from "zod";
import { ApiError, type services } from "./services.ts";

const id = z.string().min(1).max(100), money = z.number().int(), opt = z.number().nonnegative().optional();
const restaurant = z.object({ id, name: z.string(), city: z.string(), cuisine: z.string(), rating: z.number(), open_hours: z.string(), is_open: z.boolean(), price_band: z.number() });
const dish = z.object({ id, restaurant_id: id, name: z.string(), veg_type: z.string(), jain_friendly: z.boolean(), spice_level: z.number(), allergens: z.array(z.string()), price: money, prep_minutes: z.number(), rating: z.number(), eta_minutes: z.number() });
const line = z.object({ dish_id: id, name: z.string(), price: money, quantity: z.number() });
const cart = { items: z.array(line.extend({ restaurant_id: id, line_total: money })), subtotal: money, total: money, requires_approval: z.boolean() };
const order = { order_id: id, status: z.string(), total: money, items: z.array(line), history: z.array(z.object({ status: z.string(), at: z.string() })) };

export function mountMcp(app: Express, s: ReturnType<typeof services>) {
  function build(user: string) {
    const server = new McpServer({ name: "twiggy", version: "1.0.0" });
    const tool = (name: string, description: string, input: z.ZodRawShape, output: z.ZodRawShape, run: (a: any) => Promise<unknown>) =>
      server.registerTool(name, { description, inputSchema: input, outputSchema: output }, async (args: any) => {
        try {
          // JSON round trip: dates become strings and dishId becomes dish_id
          const raw = JSON.parse(JSON.stringify(await run(args)).replaceAll('"dishId":', '"dish_id":'));
          const data = z.object(output).parse(raw); // also strips untrusted extras such as descriptions
          return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
        } catch (e: any) {
          if (!(e instanceof ApiError)) console.error(e.message);
          const err = e instanceof ApiError ? { error: e.code, message: e.message } : { error: "INTERNAL", message: "Something went wrong" };
          return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(err) }] };
        }
      });

    tool("search_restaurants", "Find open restaurants with dishes safe for you. max_price is in rupees, max_eta in minutes.",
      { city: z.string().optional(), cuisine: z.string().optional(), veg_only: z.boolean().optional(), min_rating: opt, max_price: opt, max_eta: opt },
      { restaurants: z.array(restaurant.extend({ eta_minutes: z.number(), matching_dishes: z.number() })) },
      async (a) => ({ restaurants: await s.search(user, a) }));
    tool("get_menu", "Menu filtered to dishes safe for you. Prices are in paise; max_price is in rupees.",
      { restaurant_id: id, veg_only: z.boolean().optional(), max_price: opt, max_spice: opt },
      { restaurant: restaurant.extend({ open_now: z.boolean() }), dishes: z.array(dish) },
      (a) => s.menu(user, a.restaurant_id, a));
    tool("add_to_cart", "Add a dish. mode 'set' replaces the quantity; set 0 removes it.",
      { dish_id: id, quantity: z.number().int().min(0).max(50).default(1), mode: z.enum(["add", "set"]).default("add") }, cart,
      async (a) => {
        if (a.quantity === 0) {
          if (a.mode !== "set") throw new ApiError(400, "BAD_REQUEST", "Quantity 0 needs mode 'set'");
          return s.removeItem(user, a.dish_id);
        }
        return s.setItem(user, a.dish_id, a.quantity, a.mode);
      });
    tool("view_cart", "Show your cart. Amounts are in paise.", {}, cart, () => s.cart(user));
    tool("preview_order", "Validate the cart and get a confirmation ID. Show the result to the user and wait for their explicit yes.", {},
      { ...cart, over_default_budget: z.boolean(), confirmation_id: id, expires_at: z.string() }, () => s.preview(user));
    tool("place_order", "Place the order ONLY after the user explicitly confirmed the preview. approve_high_value may be true only after the user separately approved a total above ₹2,000 or their budget.",
      { confirmation_id: id, approve_high_value: z.boolean().default(false) }, { order_id: id, status: z.string(), total: money },
      (a) => s.place(user, a.confirmation_id, a.approve_high_value));
    tool("track_order", "Status and history of your order.", { order_id: id }, order, (a) => s.track(user, a.order_id));
    tool("cancel_order", "Cancel an order that is PLACED or ACCEPTED.", { order_id: id }, order, (a) => s.cancel(user, a.order_id));
    return server;
  }

  // Stateless: a fresh server per request, so users never share state
  app.post("/mcp", async (req, res) => {
    const server = build(res.locals.user);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all("/mcp", (_req, res) => { res.set("Allow", "POST").status(405).end(); });
}
