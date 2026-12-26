"use client";
import { useEffect, useRef, useState } from "react";
import { api, rupees, token } from "../lib/api";
import { Menu, Restaurants } from "../components/Cards";

const IDEAS = ["Find vegetarian biryani under ₹500", "Something spicy that arrives in 30 minutes", "A light Jain lunch"];
type Msg = { me?: boolean; text: string; trace?: any[] };

export default function Home() {
  const [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [cart, setCart] = useState<any>({ items: [], total: 0, subtotal: 0 }), [confirm, setConfirm] = useState<string>(), [drawer, setDrawer] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (token()) api("/cart").then(setCart).catch((e) => setError(e.message)); }, []);
  useEffect(() => { if (msgs.length) end.current?.scrollIntoView({ block: "nearest" }); }, [msgs]);

  async function run(job: () => Promise<void>) {
    if (!token()) { location.href = "/login"; return; }
    setBusy(true); setError("");
    try { await job(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  const send = (message: string) => run(async () => {
    setText(""); setConfirm(undefined); setMsgs((m) => [...m, { me: true, text: message }]);
    const r = await api("/chat", "POST", { message });
    setMsgs((m) => [...m, { text: r.reply, trace: r.trace }]); setCart(r.cart);
    if (r.awaiting_confirmation) { setDrawer(false); setConfirm(r.reply); }
  });
  const change = (path: string, method: string, body?: unknown) => run(async () => { setConfirm(undefined); setCart(await api(path, method, body)); });
  const menu = (id: string) => run(async () => { const result = await api(`/restaurants/${id}/menu`); setMsgs((m) => [...m, { text: "", trace: [{ result, direct: true }] }]); });

  const count = cart.items.reduce((n: number, i: any) => n + i.quantity, 0);
  return (
    <main className="mx-auto grid max-w-6xl gap-6 p-4 pb-24 lg:grid-cols-[1fr_20rem]">
      <section className="min-w-0">
        {!msgs.length && <div className="py-8">
          <h1 className="text-4xl sm:text-6xl">What would you like to eat today?</h1>
          <p className="mt-3 max-w-prose">Tell Genie your craving, budget and allergies. Nothing is ordered until you confirm.</p>
          <div className="mt-4 flex flex-wrap gap-2">{IDEAS.map((i) => <button key={i} className="btn2" onClick={() => send(i)}>{i}</button>)}</div>
        </div>}
        <div aria-live="polite" className="grid gap-3">{msgs.map((m, n) => <div key={n} className="grid gap-3">
          {m.trace?.some((t) => !t.direct) && <details className="text-sm" open><summary>Tool activity</summary>{m.trace.map((t, k) => <div key={k}>{t.result?.error ? "✗ failed" : "✓ done"}: <code>{t.tool}</code>{t.result?.message && ` (${t.result.message})`}</div>)}</details>}
          {m.trace?.map((t, k) => t.result?.restaurants ? <Restaurants key={k} list={t.result.restaurants} onMenu={menu} /> : t.result?.dishes && <Menu key={k} data={t.result} onAdd={(id) => change("/cart/items", "POST", { dish_id: id })} />)}
          {m.text && <p className={`max-w-prose whitespace-pre-wrap rounded-2xl p-3 ${m.me ? "justify-self-end bg-leaf" : "bg-white"}`}>{m.text}</p>}
        </div>)}</div>
        {busy && <p role="status" className="animate-pulse py-2">Working on it…</p>}
        {error && <p role="alert" className="py-2 text-red-700">{error}</p>}
        <div ref={end} />
        <form className="sticky bottom-2 mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) send(text.trim()); }}>
          <input aria-label="Message Genie" className="field" maxLength={1000} placeholder="What would you like to eat today?" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn" disabled={busy}>Send</button>
        </form>
      </section>

      <button className="btn fixed bottom-4 right-4 z-20 lg:hidden" onClick={() => setDrawer(!drawer)}>{drawer ? "Close cart" : `Cart (${count})`}</button>
      <aside aria-label="Cart" className={`card h-fit lg:sticky lg:top-4 lg:block ${drawer ? "fixed inset-x-2 bottom-20 z-10 max-h-[70vh] overflow-auto shadow-xl" : "hidden"}`}>
        <h2 className="text-2xl">Your cart</h2>
        {!cart.items.length && <p>Your cart is empty. Add a dish from a menu.</p>}
        {cart.items.map((i: any) => <div key={i.dishId ?? i.dish_id} className="border-b border-leaf py-2">
          <p>{i.name}</p>
          <div className="flex items-center gap-2">
            <button className="btn2" aria-label={`Less ${i.name}`} disabled={busy || i.quantity < 2} onClick={() => change(`/cart/items/${i.dishId ?? i.dish_id}`, "PATCH", { quantity: i.quantity - 1 })}>−</button>
            <span data-testid="qty">{i.quantity}</span>
            <button className="btn2" aria-label={`More ${i.name}`} disabled={busy} onClick={() => change(`/cart/items/${i.dishId ?? i.dish_id}`, "PATCH", { quantity: i.quantity + 1 })}>+</button>
            <button className="underline" disabled={busy} onClick={() => change(`/cart/items/${i.dishId ?? i.dish_id}`, "DELETE")}>Remove</button>
            <span className="ml-auto">{rupees(i.price * i.quantity)}</span>
          </div>
        </div>)}
        <p className="mt-3 flex justify-between"><span>Subtotal</span><span>{rupees(cart.subtotal)}</span></p>
        <p className="flex justify-between text-lg font-semibold"><span>Total</span><span data-testid="total">{rupees(cart.total)}</span></p>
        <button className="btn mt-3 w-full" disabled={busy || !cart.items.length} onClick={() => send("preview order")}>Review order</button>
      </aside>

      {confirm && <div role="dialog" aria-modal="true" aria-label="Confirm order" className="fixed inset-0 z-30 grid place-items-center bg-forest/60 p-4">
        <div className="card w-full max-w-md">
          <h2 className="text-2xl">Check your order</h2>
          <p className="my-3 whitespace-pre-wrap">{confirm.replace(/\nReply .*$/, "")}</p>
          <button className="btn mr-2" disabled={busy} onClick={() => send(confirm.match(/Reply "([^"]+)"/)![1])}>{confirm.includes("above 2000") ? "Approve and place order above ₹2,000" : confirm.includes("over budget") ? "Approve and place order over budget" : "Place order"}</button>
          <button className="btn2" onClick={() => setConfirm(undefined)}>Go back</button>
        </div>
      </div>}
    </main>
  );
}
