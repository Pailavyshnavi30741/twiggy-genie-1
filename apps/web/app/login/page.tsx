"use client";
import { useState } from "react";
import { api } from "../../lib/api";
import ProfileFields, { readProfile } from "../../components/ProfileFields";

export default function Login() {
  const [signup, setSignup] = useState(false), [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    try {
      const { token } = await api(`/auth/${signup ? "signup" : "login"}`, "POST", { email: f.get("email"), password: f.get("password"), ...(signup && readProfile(f)) });
      localStorage.setItem("token", token); location.href = "/";
    } catch (x: any) { setError(x.message); }
  }
  return (
    <main className="mx-auto max-w-md p-4">
      <h1 className="text-3xl">{signup ? "Create your account" : "Log in"}</h1>
      <form onSubmit={submit} className="card mt-4 grid gap-3">
        <label>Email<input name="email" type="email" required className="field" /></label>
        <label>Password<input name="password" type="password" minLength={8} required className="field" /></label>
        {signup && <ProfileFields />}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button className="btn">{signup ? "Sign up" : "Log in"}</button>
      </form>
      <button className="btn2 mt-3" onClick={() => setSignup(!signup)}>{signup ? "I already have an account" : "Create an account"}</button>
      <button className="btn2 ml-2 mt-3" onClick={() => { localStorage.removeItem("token"); location.href = "/login"; }}>Log out</button>
    </main>
  );
}
