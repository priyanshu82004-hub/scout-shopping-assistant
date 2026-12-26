"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

const API = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api`;
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

type Item = {
  id: string;
  name: string;
  productUrl: string;
  history: { price: number; merchant: string; recordedAt: string }[];
};

export default function WishlistPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/wishlist`, { credentials: "include" });
      if (res.status === 401) return router.replace("/login");
      const reply = await res.json();
      if (reply.success) setItems(reply.data.items);
      else setMessage(reply.error?.message ?? "Couldn't load your wishlist.");
    } catch {
      setMessage("Can't reach the server.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
    load();
  }, [load]);

  async function remove(id: string) {
    await fetch(`${API}/wishlist/${id}`, { method: "DELETE", credentials: "include" });
    load();
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-6">
      <Link href="/search" className="underline">Back to search</Link>
      <h1 className="mt-4 text-2xl font-semibold">Wishlist and price history</h1>
      <p role="alert">{message}</p>
      {items?.length === 0 && <p>Nothing saved yet.</p>}
      {items?.map((item) => (
        <article key={item.id} className="border-t border-slate-300 py-4">
          <a href={item.productUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
            {item.name}
          </a>
          <ul className="my-2 text-sm">
            {item.history.map((h) => (
              <li key={h.recordedAt + h.merchant}>
                {new Date(h.recordedAt).toLocaleDateString("en-IN")}: {rupees(h.price)} at {h.merchant}
              </li>
            ))}
            {item.history.length === 0 && <li>No rupee price available.</li>}
          </ul>
          <button className="underline" onClick={() => remove(item.id)}>Remove</button>
        </article>
      ))}
    </main>
  );
}
