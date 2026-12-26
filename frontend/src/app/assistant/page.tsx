"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";

const API = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api`;
type ChatMessage = { role: "user" | "assistant"; content: string; products?: Product[] };
type Product = {
  externalId: string; name: string; merchant: string | null; price: number | null;
  currency: string | null; productUrl: string; imageUrl: string | null;
  condition: string | null; snippet?: string | null;
};
type Reply<T> = { success: boolean; data?: T; error?: { message?: string } };
type ChatResponse = {
  conversationId: string; reply: string; action: "search" | "none"; searchQuery: string | null;
  minPrice: number | null; maxPrice: number | null; products: Product[];
};
const money = (n: number | null) => n === null ? "Price unavailable" :
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const safeUrl = (url: string) => /^https?:\/\//i.test(url) ? url : "#";
const STORAGE_KEY = "scout-active-conversation";
type Conversation = { id: string; title: string; updatedAt: string };

/** The listings that belong to one reply, shown inside the chat. */
function ResultList({ items }: { items: Product[] }) {
  const [all, setAll] = useState(false);
  return (
    <div className="ml-10 mt-2 max-w-[88%]">
      <ol className="space-y-2">
        {(all ? items : items.slice(0, 5)).map((p, i) => (
          <li key={p.externalId} className="rounded-xl border border-[#e8ede6] bg-white px-4 py-3 text-sm">
            <a href={safeUrl(p.productUrl)} target="_blank" rel="noreferrer" className="font-semibold text-[#293b30]">{i + 1}. {p.name}</a>
            <p className="mt-1"><strong className="text-[#1d6b4d]">{money(p.price)}</strong> · {p.merchant ?? "Seller unavailable"}{p.condition ? ` · ${p.condition}` : ""}</p>
          </li>
        ))}
      </ol>
      {items.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 !min-h-9 !rounded-xl !px-3 !py-2 !text-xs">
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

export default function AssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: "Hey! I’m Scout, your shopping sidekick. Tell me what you’re looking for, who it’s for, or what matters most. I’ll ask a question if I need to narrow things down, then search real listings and help you compare." },
  ]);
  const [products, setProducts] = useState<Product[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    async function initialise() {
      try {
        const auth = await fetch(`${API}/auth/me`, { credentials: "include" });
        if (!auth.ok) { window.location.href = "/login"; return; }
        const listResponse = await fetch(`${API}/assistant/conversations`, { credentials: "include" });
        const listPayload = await listResponse.json() as Reply<{ conversations: Conversation[] }>;
        if (listPayload.success && listPayload.data && active) setConversations(listPayload.data.conversations);
        const savedId = localStorage.getItem(STORAGE_KEY);
        if (savedId && active) {
          const response = await fetch(`${API}/assistant/conversations/${encodeURIComponent(savedId)}`, { credentials: "include" });
          const payload = await response.json() as Reply<{ messages: ChatMessage[]; products: Product[] }>;
          if (response.ok && payload.success && payload.data && active) {
            setConversationId(savedId);
            if (payload.data.messages.length) setMessages(payload.data.messages);
            if (payload.data.products) setProducts(payload.data.products);
          } else { localStorage.removeItem(STORAGE_KEY); }
        }
      } catch { if (active) setError("Can't reach the backend. Check that the API is running."); }
      finally { if (active) setHydrated(true); }
    }
    void initialise();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    if (!hydrated) return;
    try {
      if (conversationId) localStorage.setItem(STORAGE_KEY, conversationId);
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* Keep chat usable when storage is unavailable. */ }
  }, [messages, conversationId, hydrated]);

  async function send(text = draft) {
    const content = text.trim();
    if (!content || busy) return;
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API}/assistant/chat`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: content, conversationId }),
      });
      const payload = await response.json() as Reply<ChatResponse>;
      if (!response.ok || !payload.success || !payload.data) {
        setError(payload.error?.message ?? "Scout couldn't respond. Please try again.");
        setDraft((current) => current || content);
        setMessages((current) => [...current, {
          role: "assistant", content: "I hit a snag while working on that. Your message is back in the box, so you can send it again.",
        }]);
      } else {
        setConversationId(payload.data.conversationId);
        setMessages((current) => [...current, { role: "assistant", content: payload.data!.reply, products: payload.data!.products }]);
        if (payload.data.products?.length) setProducts(payload.data.products);
        else if (payload.data.action === "search") setProducts([]);
        const refreshed = await fetch(`${API}/assistant/conversations`, { credentials: "include" });
        const list = await refreshed.json() as Reply<{ conversations: Conversation[] }>;
        if (list.success && list.data) setConversations(list.data.conversations);
      }
    } catch {
      setError("Can't reach the server. Check that the backend is running.");
      setDraft((current) => current || content);
      setMessages((current) => [...current, { role: "assistant", content: "I can't reach the shopping service right now. Please try again when it's back online." }]);
    } finally { setBusy(false); }
  }

  async function openConversation(id: string) {
    if (busy) return;
    try {
      const response = await fetch(`${API}/assistant/conversations/${encodeURIComponent(id)}`, { credentials: "include" });
      const payload = await response.json() as Reply<{ messages: ChatMessage[]; products: Product[] }>;
      if (response.ok && payload.success && payload.data) {
        setConversationId(id); setMessages(payload.data.messages); setProducts(payload.data.products ?? []);
      }
    } catch { setError("Couldn't load that conversation."); }
  }

  function submit(e: FormEvent) { e.preventDefault(); void send(); }
  function reset() {
    const welcome = [{ role: "assistant" as const, content: "Fresh start! What are we shopping for today?" }];
    setMessages(welcome); setProducts([]); setError(""); setConversationId(null);
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-5 px-4 py-7 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="flex min-h-[78vh] flex-col overflow-hidden rounded-[26px] border border-[#e5ebe2] bg-white shadow-[0_18px_55px_rgba(31,54,42,.07)]">
        <header className="flex items-center justify-between border-b border-[#edf0e9] px-5 py-4 md:px-7">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#eaf4d7] text-xl text-[#24583e]">✳</div>
            <div><h1 className="font-semibold tracking-tight">Scout AI</h1><p className="text-xs text-[#819087]">Your conversational shopping assistant</p></div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs text-[#6e8a72] sm:flex"><span className="h-2 w-2 rounded-full bg-[#80ad69]"/> Ready to help</span>
            <button onClick={reset} className="!min-h-9 !rounded-xl !px-3 !py-2 !text-xs">New chat</button>
          </div>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto bg-[#fbfcf9] px-4 py-6 md:px-7">
          <div className="mx-auto max-w-2xl text-center text-[11px] font-semibold uppercase tracking-[.16em] text-[#a0aaa2]">A better way to find what fits</div>
          {messages.map((m, i) => (
            <div key={`${conversationId}-${i}-${m.role}`}>
            <div className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              {m.role === "assistant" && <div className="mr-2 mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#eaf4d7] text-sm text-[#24583e]">✳</div>}
              <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-7 ${
                m.role === "user" ? "rounded-br-md bg-[#1d6b4d] text-white" : "rounded-bl-md border border-[#e8ede6] bg-white text-[#35443a] shadow-sm"
              }`}>{m.content}</div>
            </div>
            {m.products && m.products.length > 0 && <ResultList items={m.products}/>}
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-sm text-[#7d8b81]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#75a58a]"/> Scout is thinking and checking your request…</div>}
          <div ref={bottomRef}/>
        </div>

        {error && <p role="alert" className="px-5 pt-2 text-sm text-[#a34b43]">{error}</p>}
        <div className="border-t border-[#edf0e9] bg-white p-4 md:px-6 md:py-5">
          <div className="mb-3 flex flex-wrap gap-2">
            {["Laptop for coding under ₹70,000", "Best phone with a great camera", "Help me choose noise-cancelling headphones"].map((suggestion) =>
              <button key={suggestion} disabled={busy} onClick={() => void send(suggestion)}
                className="!min-h-8 !rounded-full !border-[#e4eae1] !bg-[#fafcf8] !px-3 !py-1.5 !text-[11px] !font-medium !text-[#63756a] hover:!bg-[#f0f6e9]">{suggestion}</button>
            )}
          </div>
          <form onSubmit={submit} className="flex items-end gap-2 rounded-2xl border border-[#dfe8dc] bg-[#fbfcf9] p-2 focus-within:border-[#8db49a] focus-within:ring-4 focus-within:ring-[#1d6b4d]/[.07]">
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={1} maxLength={500}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
              placeholder="Tell Scout what you need…"
              className="max-h-28 min-h-11 flex-1 resize-y border-0 bg-transparent px-3 py-2.5 text-sm text-[#26382e] outline-none placeholder:text-[#9aa69d] focus:ring-0"/>
            <button type="submit" disabled={busy || !draft.trim()} className="!min-h-11 !rounded-xl !border-[#1d6b4d] !bg-[#1d6b4d] !px-5 !text-white disabled:opacity-45">Send ↗</button>
          </form>
          <p className="mt-2 text-center text-[10px] text-[#9aa69d]">Scout uses live shopping search when available. Always verify price, seller and product details before buying.</p>
        </div>
      </section>

      <aside className="space-y-4">
        <div className="rounded-[22px] border border-[#e5ebe2] bg-white p-5">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Recent chats</h2><span className="text-xs text-[#8b978e]">{conversations.length}</span></div>
          {conversations.length === 0 ? <p className="mt-3 text-xs">Your saved shopping conversations will appear here.</p> :
            <div className="mt-3 space-y-1">{conversations.slice(0, 8).map((c) =>
              <button key={c.id} onClick={() => void openConversation(c.id)} className={`w-full !min-h-9 !rounded-xl !border-0 !px-3 !py-2 text-left !text-xs ${conversationId === c.id ? "!bg-[#edf4e5] !text-[#24583e]" : "!bg-transparent !text-[#63756a]"}`}>{c.title}</button>
            )}</div>}
        </div>
        <div className="rounded-[22px] border border-[#e5ebe2] bg-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-[.15em] text-[#7b967f]">How Scout helps</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight">From vague idea to confident choice.</h2>
          <div className="mt-5 space-y-4">
            {[
              ["01", "Understand", "Clarifies your budget, use case and priorities."],
              ["02", "Discover", "Searches product listings based on your requirements."],
              ["03", "Compare", "Helps weigh options and calls out missing information."],
            ].map(([n, title, body]) => <div key={n} className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#f0f6e9] text-xs font-bold text-[#477455]">{n}</span><div><h3 className="text-sm font-semibold">{title}</h3><p className="mt-0.5 text-xs leading-5">{body}</p></div></div>)}
          </div>
        </div>

        <div className="rounded-[22px] border border-[#e5ebe2] bg-white p-5">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Products found</h2><span className="rounded-full bg-[#f0f6e9] px-2.5 py-1 text-xs font-bold text-[#477455]">{products.length}</span></div>
          {products.length === 0 ? <p className="mt-3 text-sm">Your search results will appear here when Scout finds matching listings.</p> :
            <div className="mt-4 space-y-3">
              {products.slice(0, 8).map((p) => <article key={p.externalId} className="flex gap-3 border-t border-[#edf0e9] pt-3">
                {p.imageUrl ? <img src={p.imageUrl} alt="" className="h-16 w-16 rounded-xl bg-[#f6f8f4] object-contain p-1"/> :
                  <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-[#f4f7f1] text-xl">▧</div>}
                <div className="min-w-0 flex-1"><a href={safeUrl(p.productUrl)} target="_blank" rel="noreferrer" className="line-clamp-2 text-xs font-semibold leading-5 text-[#293b30]">{p.name}</a>
                  <p className="mt-1 text-sm font-bold text-[#1d6b4d]">{money(p.price)}</p><p className="text-[10px] text-[#8b978e]">{p.merchant ?? "Seller unavailable"}</p></div>
              </article>)}
            </div>}
          <Link href="/wishlist" className="mt-4 inline-block text-xs font-bold text-[#347451] no-underline">Open wishlist ↗</Link>
        </div>
        <div className="rounded-[22px] bg-[#edf4e5] p-5">
          <p className="text-xs font-semibold text-[#416b4d]">Shopping tip</p>
          <p className="mt-1 text-sm leading-6 text-[#5b705f]">Tell Scout what matters most—battery life, gaming performance, camera quality, durability or total budget.</p>
        </div>
      </aside>
    </main>
  );
}
