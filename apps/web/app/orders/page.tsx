"use client";
import { useEffect, useState } from "react";
import { api, rupees, token } from "../../lib/api";
const FLOW = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function Orders() {
  const [orders, setOrders] = useState<any[]>(), [error, setError] = useState("");
  const load = () => api("/orders").then((o) => { setOrders(o); setError(""); }).catch((e) => setError(e.message));
  useEffect(() => { if (!token()) { location.href = "/login"; return; } load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []);
  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-3xl">Your orders</h1>
      <p role="alert" className="text-red-700">{error}</p>
      {orders?.length === 0 && <p>No orders yet. Ask Genie for something to eat.</p>}
      {orders?.map((o) => (
        <section key={o.order_id} className="card mt-4">
          <h2 className="break-all">Order {o.order_id}</h2>
          <p>{o.items.map((i: any) => `${i.quantity} × ${i.name}`).join(", ")}. Total {rupees(o.total)}</p>
          <p data-testid="status" className="font-semibold text-tangerine">{o.status.replaceAll("_", " ")}</p>
          {o.status !== "CANCELLED" && <ol className="my-2 grid gap-1 sm:grid-cols-5">{FLOW.map((s, n) => <li key={s} className={`border-t-4 pt-1 text-xs ${n <= FLOW.indexOf(o.status) ? "border-forest font-semibold" : "border-leaf"}`}>{s.replaceAll("_", " ")}</li>)}</ol>}
          {["PLACED", "ACCEPTED"].includes(o.status) && <button className="btn2" onClick={() => api(`/orders/${o.order_id}/cancel`, "POST").then(load).catch((e) => setError(e.message))}>Cancel order</button>}
        </section>
      ))}
    </main>
  );
}
