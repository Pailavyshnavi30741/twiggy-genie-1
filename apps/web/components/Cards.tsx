import { rupees } from "../lib/api";
const MARK: Record<string, string> = { veg: "bg-green-700", nonveg: "bg-red-700", egg: "bg-yellow-600" };

export function Restaurants({ list, onMenu }: { list: any[]; onMenu: (id: string) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2">{list.slice(0, 6).map((r) => (
    <article key={r.id} className="card">
      <h3 className="text-lg">{r.name}</h3>
      <p>{r.cuisine}, rated {r.rating}</p><p>About {r.eta_minutes} min. <span className="text-green-700">Open</span></p>
      <button className="btn2 mt-2" onClick={() => onMenu(r.id)}>View menu</button>
    </article>))}</div>;
}

export function Menu({ data, onAdd }: { data: any; onAdd: (id: string) => void }) {
  const open = data.restaurant.open_now;
  return <section>
    <h3 className="text-xl">{data.restaurant.name} <span className="text-sm">{open ? "Open" : "Closed"}</span></h3>
    <div className="mt-2 grid gap-3 sm:grid-cols-2">{data.dishes.slice(0, 10).map((d: any) => (
      <article key={d.id} className="card flex flex-col gap-1">
        <h4 className="font-semibold"><span className={`mr-2 inline-block size-3 rounded-sm ${MARK[d.veg_type]}`} />{d.name}</h4>
        <p className="text-sm">{d.veg_type === "nonveg" ? "Non-veg" : d.veg_type === "egg" ? "Contains egg" : "Veg"}{d.jain_friendly && ", Jain-friendly"}. About {d.eta_minutes} min</p>
        <p className="mt-auto flex items-center justify-between">{rupees(d.price)}<button className="btn" disabled={!open} onClick={() => onAdd(d.id)}>Add</button></p>
      </article>))}</div>
  </section>;
}
