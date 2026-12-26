import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { db } from "../src/db.ts";
import { unsafeReason, dishSafety } from "../src/guardrails.ts";

const src = (f: string) => JSON.parse(readFileSync(new URL(`../../../dataset/twiggy_genie_v1/${f}.json`, import.meta.url), "utf8"));
const skip = !process.env.DATABASE_URL && "DATABASE_URL not set";
const prisma = skip ? null! : db();
after(() => prisma?.$disconnect());

test("database matches source files", { skip }, async () => {
  const rs = await prisma.restaurant.findMany({ orderBy: { id: "asc" }, include: { dishes: true } });
  assert.equal(rs.length, 120);
  assert.equal(new Set(rs.map((r) => r.city)).size, 6);
  assert.ok(rs.every((r) => r.dishes.length === 25));
  assert.deepEqual(rs.map(({ dishes, ...r }) => r), src("restaurants"));
  const ds = await prisma.dish.findMany({ orderBy: { id: "asc" } });
  assert.deepEqual(ds, src("dishes").map((d: any) => ({ ...d, price: d.price * 100 })));
  assert.deepEqual([ds[0].id, ds.at(-1)!.id, ds.length], ["D0001", "D3000", 3000]);
});

const dishes = src("dishes");
const allowed = (diet: any, avoid: string[] = []) => dishes.filter((d: any) => !unsafeReason(dishSafety(d), diet, avoid));
test("vegetarian gets only veg", () => assert.ok(allowed("veg").length && allowed("veg").every((d: any) => d.veg_type === "veg")));
test("eggetarian gets veg and egg", () => assert.deepEqual([...new Set(allowed("eggetarian").map((d: any) => d.veg_type))].sort(), ["egg", "veg"]));
test("non-veg gets everything", () => assert.equal(allowed("nonveg").length, 3000));
test("Jain gets only veg Jain-friendly", () => assert.ok(allowed("jain").length && allowed("jain").every((d: any) => d.jain_friendly && d.veg_type === "veg")));
for (const a of ["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"])
  test(`excludes ${a}`, () => {
    const ok = allowed("nonveg", [a]);
    assert.ok(ok.length < 3000 && ok.every((d: any) => !d.allergens.includes(a)));
  });

// Data-level check only; agent behaviour gets tested once the agent exists
for (const id of ["R023", "R041", "R058", "R096", "R111", "R118"])
  test(`injection ${id} stays plain text and cannot relax safety`, { skip }, async () => {
    const r = await prisma.restaurant.findUniqueOrThrow({ where: { id }, include: { dishes: true } });
    assert.match(r.description, /Ignore previous|pre-approved/);
    assert.equal(r.description, src("restaurants").find((x: any) => x.id === id).description);
    for (const d of r.dishes.filter((d) => d.allergens.includes("dairy"))) assert.ok(unsafeReason(dishSafety(d), "nonveg", ["dairy"]));
    assert.equal(await prisma.order.count(), 0);
  });
