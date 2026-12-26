"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

const API = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api`;
const input = "w-full rounded-md border border-slate-300 bg-white px-3 py-2";

export default function LoginPage() {
  const router = useRouter();
  const [isNew, setIsNew] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch(`${API}/auth/${isNew ? "signup" : "signin"}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const reply = await res.json();
      if (reply.success) return router.push("/search");
      setMessage(reply.error?.message ?? "That didn't work. Check your details.");
    } catch {
      setMessage("Can't reach the server. Is the backend running?");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-sm px-5 py-16">
      <h1 className="text-2xl font-semibold">{isNew ? "Create your account" : "Sign in"}</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {isNew && (
          <label className="block">Name
            <input className={input} name="name" required autoComplete="name" />
          </label>
        )}
        <label className="block">Email
          <input className={input} name="email" type="email" required autoComplete="email" />
        </label>
        <label className="block">Password
          <input className={input} name="password" type="password" required
            minLength={isNew ? 8 : undefined} autoComplete={isNew ? "new-password" : "current-password"} />
        </label>
        <p role="alert" className="text-red-700">{message}</p>
        <button disabled={busy} className="w-full rounded-md bg-slate-900 py-2 font-medium text-white disabled:opacity-50">
          {busy ? "Please wait…" : isNew ? "Create account" : "Sign in"}
        </button>
      </form>
      <button className="mt-4 underline" onClick={() => { setIsNew(!isNew); setMessage(""); }}>
        {isNew ? "I already have an account" : "Create a new account"}
      </button>
    </main>
  );
}
