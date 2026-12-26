import { readFileSync } from "node:fs";
import { z } from "zod";
import { db } from "../src/db.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../dataset/twiggy_genie_v1/${f}.json`, import.meta.url), "utf8"));
const restaurants = z.array(z.object({
  id: z.string().regex(/^R\d{3}$/), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(),
  lat: z.number(), lng: z.number(), rating: z.number(), open_hours: z.string().regex(/^\d\d:\d\d-\d\d:\d\d$/),
  is_open: z.boolean(), price_band: z.number().int(),
}).strict()).parse(read("restaurants"));
const dishes = z.array(z.object({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: z.string(), name: z.string(), veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.number().int().min(0).max(5), allergens: z.array(z.string()),
  price: z.number().positive(), prep_minutes: z.number().int(), rating: z.number(),
}).strict()).parse(read("dishes"));

const prisma = db();
// Two bulk inserts instead of 3,120 single writes. Safe to run again: existing IDs are skipped.
await prisma.restaurant.createMany({ data: restaurants, skipDuplicates: true });
await prisma.dish.createMany({ data: dishes.map((d) => ({ ...d, price: Math.round(d.price * 100) })), skipDuplicates: true });
console.log("Imported. Restaurants:", await prisma.restaurant.count(), "Dishes:", await prisma.dish.count());
await prisma.$disconnect();