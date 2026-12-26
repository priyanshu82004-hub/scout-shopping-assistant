import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Scout — AI Shopping Assistant",
  description: "Find the right product, compare prices, and shop with confidence.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <nav>
          <div className="mx-auto flex max-w-5xl gap-6 px-5 py-3">
            <Link href="/" className="mr-auto">scout</Link>
            <Link href="/assistant">AI Assistant</Link>
            <Link href="/search">Discover</Link>
            <Link href="/wishlist">Wishlist</Link>
          </div>
        </nav>
        {children}
      </body>
    </html>
  );
}
