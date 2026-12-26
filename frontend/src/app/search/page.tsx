"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

const API = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api`;

type Product = {
  externalId: string;
  name: string;
  merchant: string | null;
  price: number | null;
  currency: string | null;
  productUrl: string | null;
  condition: string | null;
  imageUrl: string | null;
};

type Reply<T> = { success: boolean; data?: T; error?: { code?: string; message?: string } };

async function call<T>(path: string, body?: unknown): Promise<Reply<T>> {
  try {
    const res = await fetch(API + path, {
      method: body ? "POST" : "GET",
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    return (await res.json()) as Reply<T>;
  } catch {
    return { success: false, error: { message: "Can't reach the server. Is the backend running?" } };
  }
}

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function median(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function warningFor(p: Product, mid: number | null) {
  if (p.price === null) return null;
  if (mid !== null && p.price < mid * 0.4) return "Far cheaper than the other results. Check the listing.";
  return null;
}

function conditionLabel(p: Product) {
  if (p.condition) return p.condition;
  return /\b(used|refurbished|renewed|pre-?owned)\b/i.test(p.name)
    ? "used or refurbished"
    : "condition unknown";
}

// Specs are read from the title, because search results have no spec fields.
const SPECS: [string, RegExp][] = [
  ["Processor", /\b((?:core )?ultra [579][ -]?\w*|(?:core )?i[3579](?:-\w+)?|ryzen [3579](?: \d{4}\w*)?)/i],
  ["RAM", /\b((?:4|8|12|16|24|32|64) ?gb)(?= ?(?:ram|ddr|lpddr|\/ ?\d))/i],
  ["Storage", /\b((?:128|256|512) ?gb(?= ?(?:pcie |nvme )?ssd)|[124] ?tb)/i],
  ["Graphics", /\b((?:rtx|gtx) ?\d{4}(?: ti)?|\d{4}(?: ti| max)?(?= gpu)|radeon(?: rx)? ?\w+)/i],
];

const spec = (name: string, pattern: RegExp) => name.match(pattern)?.[1] ?? "Unavailable";

const safeLink = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

export default function SearchPage() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [query, setQuery] = useState("gaming laptop");
  const [maxPrice, setMaxPrice] = useState("70000");
  const [sort, setSort] = useState("relevance");
  const [hideSuspicious, setHideSuspicious] = useState(false);
  const [results, setResults] = useState<Product[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [need, setNeed] = useState("");
  const [picks, setPicks] = useState<{ id: string; reason: string }[]>([]);
  const [picked, setPicked] = useState<Product[]>([]);

  useEffect(() => {
    call("/auth/me").then((r) => {
      if (r.success) setSignedIn(true);
      else router.replace("/login");
    });
  }, [router]);

  async function ask(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const reply = await call<{ query: string; minPrice: number | null; maxPrice: number | null }>(
      "/assistant",
      { message: need },
    );
    if (reply.success && reply.data) {
      const { query: q, minPrice, maxPrice: max } = reply.data;
      setQuery(q);
      setMaxPrice(max ? String(max) : "");
      await runSearch(q, max ? String(max) : "", minPrice);
    } else {
      setMessage(reply.error?.message ?? "The assistant failed. Use the search box instead.");
      setBusy(false);
    }
  }

  async function recommend() {
    setBusy(true);
    setMessage("");
    const items = (results ?? [])
      .filter((p) => !warningFor(p, mid))
      .slice(0, 20)
      .map((p) => ({ id: p.externalId, name: p.name.slice(0, 300), price: p.price }));
    if (items.length === 0) {
      setMessage("Every result has a suspicious price, so there is nothing to recommend.");
      setBusy(false);
      return;
    }
    const reply = await call<{ picks: { id: string; reason: string }[] }>("/assistant/recommend", {
      need: need.trim().length >= 3 ? need : query,
      items,
    });
    if (reply.success && reply.data) {
      setPicks(reply.data.picks);
      if (reply.data.picks.length === 0) setMessage("The AI found no good match in these results.");
    } else {
      setMessage(reply.error?.message ?? "Couldn't get recommendations.");
    }
    setBusy(false);
  }

  async function save(externalId: string) {
    const reply = await call("/wishlist", { externalId });
    setMessage(reply.success ? "Saved to your wishlist." : (reply.error?.message ?? "Couldn't save."));
  }

  function togglePick(p: Product) {
    setPicked((list) =>
      list.some((x) => x.externalId === p.externalId)
        ? list.filter((x) => x.externalId !== p.externalId)
        : [...list, p].slice(0, 3),
    );
  }

  function search(e: FormEvent) {
    e.preventDefault();
    runSearch(query, maxPrice);
  }

  async function runSearch(q: string, max: string, min?: number | null) {
    setBusy(true);
    setMessage("");
    setPicks([]);
    const params = new URLSearchParams({ q: q.trim() });
    if (max) params.set("maxPrice", max);
    if (min) params.set("minPrice", String(min));
    const reply = await call<{ results: Product[] }>(`/products?${params}`);
    if (reply.success && reply.data) {
      setResults(reply.data.results);
    } else {
      setResults(null);
      setMessage(reply.error?.message ?? "Search failed. Sign in again and retry.");
    }
    setBusy(false);
  }

  // Restore the last search after visiting another page. Storage can be unavailable or stale.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("lastSearch") ?? "null");
      if (!saved) return;
      /* eslint-disable react-hooks/set-state-in-effect -- browser storage exists only after mount */
      setResults(saved.results);
      setQuery(saved.query);
      setMaxPrice(saved.maxPrice);
      setNeed(saved.need);
      setPicks(saved.picks);
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {}
  }, []);

  useEffect(() => {
    if (!results) return;
    try {
      sessionStorage.setItem("lastSearch", JSON.stringify({ results, query, maxPrice, need, picks }));
    } catch {}
  }, [results, query, maxPrice, need, picks]);

  async function signOut() {
    try {
      sessionStorage.removeItem("lastSearch");
    } catch {}
    await call("/auth/logout", {});
    router.push("/login");
  }

  const prices = (results ?? []).flatMap((p) => (p.price === null ? [] : [p.price]));
  const mid = prices.length >= 3 ? median(prices) : null;
  const shown = (results ?? []).filter((p) => !hideSuspicious || !warningFor(p, mid));
  if (sort !== "relevance") {
    const dir = sort === "low" ? 1 : -1;
    // Listings without a price always go last.
    shown.sort((a, b) =>
      a.price === null ? 1 : b.price === null ? -1 : (a.price - b.price) * dir,
    );
  }

  const field = {};
  const row = { display: "flex", flexWrap: "wrap" as const, gap: 8, margin: "16px 0" };

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 20 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 className="text-2xl font-semibold">Find a product</h1>
        {signedIn && (
          <nav style={{ display: "flex", gap: 16 }}>
            <button className="underline" onClick={signOut}>Sign out</button>
          </nav>
        )}
      </header>

      {signedIn && (
        <>
          <form style={row} onSubmit={ask}>
            <input style={{ ...field, flex: 1 }} required minLength={3} maxLength={500}
              aria-label="Describe what you need" placeholder="Describe it: gaming laptop under 70k for coding"
              value={need} onChange={(e) => setNeed(e.target.value)} />
            <button className="primary" disabled={busy}>Ask AI</button>
          </form>
          <form style={row} onSubmit={search}>
            <input style={{ ...field, flex: 1 }} required aria-label="Search"
              value={query} onChange={(e) => setQuery(e.target.value)} />
            <input style={{ ...field, width: 140 }} type="number" min="0" placeholder="Max ₹"
              aria-label="Maximum price in rupees"
              value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
            <button style={field} disabled={busy}>{busy ? "Searching…" : "Search"}</button>
          </form>
          <div style={row}>
            <select style={field} aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="relevance">Most relevant</option>
              <option value="low">Price: low to high</option>
              <option value="high">Price: high to low</option>
            </select>
            <label style={{ alignSelf: "center" }}>
              <input type="checkbox" checked={hideSuspicious}
                onChange={(e) => setHideSuspicious(e.target.checked)} />{" "}
              Hide suspicious prices
            </label>
          </div>
        </>
      )}

      <p role="alert">{message}</p>

      {results && results.length > 0 && (
        <button style={field} type="button" disabled={busy} onClick={recommend}>
          Recommend for me
        </button>
      )}
      {picks.length > 0 && (
        <section style={{ margin: "16px 0" }}>
          <h2 className="my-2 text-lg font-semibold">AI picks</h2>
          <ol>
            {picks.map((pick) => {
              const p = results?.find((x) => x.externalId === pick.id);
              return p ? (
                <li key={pick.id} style={{ margin: "8px 0" }}>
                  <strong>{p.name}</strong> ({p.price === null ? "price unavailable" : rupees.format(p.price)})
                  <div>{pick.reason}</div>
                </li>
              ) : null;
            })}
          </ol>
          <small>AI opinion based only on titles and prices. Check the listing before buying.</small>
        </section>
      )}

      {picked.length > 0 && (
        <section style={{ margin: "16px 0", overflowX: "auto" }}>
          <h2 className="my-2 text-lg font-semibold">Compare ({picked.length} of 3)</h2>
          {picked.length < 2 ? (
            <p>Tick one more product to compare.</p>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {[
                  ["Product", ...picked.map((p) => p.name)],
                  ["Price", ...picked.map((p) => (p.price === null ? "Unavailable" : rupees.format(p.price)))],
                  ["Seller", ...picked.map((p) => p.merchant ?? "Unavailable")],
                  ["Condition", ...picked.map(conditionLabel)],
                  ...SPECS.filter(([, pattern]) => picked.some((p) => pattern.test(p.name))).map(([label, pattern]) => [label, ...picked.map((p) => spec(p.name, pattern))]),
                  ["Warning", ...picked.map((p) => warningFor(p, mid) ?? "None")],
                ].map(([label, ...values]) => (
                  <tr key={label} style={{ borderTop: "1px solid #8886", verticalAlign: "top" }}>
                    <th style={{ textAlign: "left", padding: 8 }}>{label}</th>
                    {values.map((v, i) => (
                      <td key={picked[i].externalId} style={{ padding: 8 }}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button style={field} type="button" onClick={() => setPicked([])}>Clear</button>
        </section>
      )}
      {results && shown.length === 0 && <p>No listings to show. Try a higher price or other words.</p>}

      <ul style={{ listStyle: "none", padding: 0 }}>
        {shown.map((p) => {
          const warning = warningFor(p, mid);
          const link = safeLink(p.productUrl);
          return (
            <li key={p.externalId}
              style={{ display: "flex", gap: 16, padding: "16px 0", borderTop: "1px solid #8886" }}>
              {p.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.imageUrl} alt="" width={96} height={96} style={{ objectFit: "contain" }} />
              )}
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 22 }}>
                  {p.price === null ? "Price unavailable" : rupees.format(p.price)}
                </strong>
                <div>{link ? <a href={link} target="_blank" rel="noopener noreferrer">{p.name}</a> : p.name}</div>
                <small>{p.merchant ?? "Unknown seller"}, {conditionLabel(p)}</small>
                <label style={{ display: "block", marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={picked.some((x) => x.externalId === p.externalId)}
                    disabled={picked.length >= 3 && !picked.some((x) => x.externalId === p.externalId)}
                    onChange={() => togglePick(p)}
                  />{" "}
                  Compare
                </label>
                <button type="button" className="underline" onClick={() => save(p.externalId)}>
                  Save to wishlist
                </button>
                {warning && <div style={{ color: "#c2410c" }}>⚠ {warning}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
