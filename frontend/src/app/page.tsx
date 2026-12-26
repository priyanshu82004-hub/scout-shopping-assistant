import Link from "next/link";
import { SystemStatus } from "@/components/SystemStatus";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-16 md:py-24">
      <section className="relative overflow-hidden rounded-[30px] border border-[#e5ebdf] bg-white px-7 py-12 shadow-sm md:px-14 md:py-16">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-[#eaf6c9] blur-2xl" />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#e2ebd6] bg-[#f6faed] px-3 py-1.5 text-xs font-bold uppercase tracking-[.13em] text-[#426a4e]">
            <span className="h-2 w-2 rounded-full bg-[#78a65d]" /> Your smarter way to shop
          </span>
          <h1 className="mt-7 text-5xl font-semibold leading-[1.04] tracking-tight md:text-7xl">
            Less scrolling.<br />More <span className="text-[#347451]">good finds.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base md:text-lg">
            Tell Scout what you’re looking for. Get thoughtful recommendations, compare real listings, and make your next purchase with confidence.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/assistant" className="inline-flex items-center rounded-xl bg-[#1d6b4d] px-6 py-3.5 text-sm font-bold text-white no-underline shadow-lg shadow-green-900/10 transition hover:-translate-y-0.5 hover:bg-[#15543c]">
              Chat with Scout <span className="ml-3">↗</span>
            </Link>
            <Link href="/search" className="text-sm font-semibold text-[#426a4e] no-underline">Browse products</Link>
            <span className="text-sm text-[#829087]">AI-powered product discovery</span>
          </div>
        </div>
        <div className="relative mt-14 grid grid-cols-1 gap-3 border-t border-[#edf0e9] pt-7 sm:grid-cols-3">
          <div><div className="text-2xl font-semibold">01</div><div className="mt-1 text-sm text-[#78877d]">Describe what you need</div></div>
          <div><div className="text-2xl font-semibold">02</div><div className="mt-1 text-sm text-[#78877d]">Compare real listings</div></div>
          <div><div className="text-2xl font-semibold">03</div><div className="mt-1 text-sm text-[#78877d]">Choose with confidence</div></div>
        </div>
      </section>
      <div className="mt-10 grid gap-5 md:grid-cols-[1fr_1.4fr]">
        <div className="rounded-2xl border border-[#e6ebe5] bg-white p-6">
          <p className="text-xs font-bold uppercase tracking-[.14em] text-[#72917b]">Built for better decisions</p>
          <h2 className="mt-3 text-2xl font-semibold">A little more clarity in every cart.</h2>
          <p className="mt-2 text-sm">Spot unusual prices, shortlist your favourites, and see how products stack up before you buy.</p>
        </div>
        <div className="rounded-2xl border border-[#e6ebe5] bg-white p-6">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Live system status</h2><span className="text-xs text-[#849188]">Service health</span></div>
          <SystemStatus />
        </div>
      </div>
    </main>
  );
}
