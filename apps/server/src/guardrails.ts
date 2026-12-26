import { createHash, randomBytes } from "node:crypto";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
// null means "the data does not say", which is treated as unsafe
export type SafetyInfo = { isVeg: boolean | null; isJain: boolean | null; isEgg: boolean | null; allergens: string[] | null };

export const SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut", "groundnut", "ground nut", "monkey nut"], tree_nut: ["tree_nut", "tree nut", "almond", "cashew", "walnut", "pistachio"],
  dairy: ["dairy", "milk", "lactose"], gluten: ["gluten", "wheat"], soy: ["soy", "soya"], egg: ["egg"], shellfish: ["shellfish", "prawn", "shrimp", "crab", "lobster"],
};
export function canonical(a: string): string[] {
  const x = a.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/s$/, "");
  if (x === "nut") return ["peanut", "tree_nut"];
  return [Object.keys(SYNONYMS).find((k) => SYNONYMS[k].some((w) => w.replace("_", " ") === x)) ?? x];
}

export function unsafeReason(d: SafetyInfo, diet: Diet, avoid: string[]): string | null {
  if (avoid.length) {
    if (d.allergens === null) return "allergen information missing";
    const has = new Set(d.allergens.flatMap(canonical));
    for (const a of avoid)
      for (const c of canonical(a)) {
        if (!SYNONYMS[c]) return `cannot verify ${a}: the menu data does not track it`;
        if (has.has(c)) return `contains ${a}`;
      }
  }
  if (diet === "veg" && !(d.isVeg === true && d.isEgg !== true)) return "not confirmed vegetarian";
  if (diet === "jain" && !(d.isJain === true && d.isVeg === true && d.isEgg !== true)) return "not confirmed Jain";
  if (diet === "eggetarian" && !(d.isVeg === true || d.isEgg === true)) return "not confirmed eggetarian";
  return null;
}

// Times are "HH:MM" in India time; handles hours that cross midnight
export function isOpen(open: string, close: string, now = new Date()): boolean {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  return open <= close ? t >= open && t < close : t >= open || t < close;
}

export const needsHighValueApproval = (totalPaise: number) => totalPaise > 200_000;
export const newConfirmationId = () => randomBytes(32).toString("base64url");

export function cartHash(items: { dishId: string; quantity: number; price: number }[]): string {
  const rows = items.map((i) => [i.dishId, i.quantity, i.price]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

// Maps a dataset dish onto the safety check
export function dishSafety(d: { veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; allergens: string[] }): SafetyInfo {
  return { isVeg: d.veg_type === "veg", isEgg: d.veg_type === "egg", isJain: d.jain_friendly, allergens: d.allergens };
}
