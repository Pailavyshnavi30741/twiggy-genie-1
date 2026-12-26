"use client";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import ProfileFields, { readProfile } from "../../components/ProfileFields";

export default function Profile() {
  const [p, setP] = useState<any>(), [note, setNote] = useState("");
  useEffect(() => { api("/profile").then(setP).catch((e) => setNote(e.message)); }, []);
  return (
    <main className="mx-auto max-w-md p-4">
      <h1 className="text-3xl">Your preferences</h1>
      {p && <form className="card mt-4 grid gap-3" onSubmit={async (e) => { e.preventDefault(); try { await api("/profile", "PUT", readProfile(new FormData(e.currentTarget))); setNote("Saved"); } catch (x: any) { setNote(x.message); } }}>
        <ProfileFields value={p} /><button className="btn">Save</button></form>}
      <p role="status">{note}</p>
    </main>
  );
}
