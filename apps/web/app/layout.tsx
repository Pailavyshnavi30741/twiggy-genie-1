import "./globals.css";
import Link from "next/link";

export const metadata = { title: "Twiggy Genie" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700&family=Figtree:wght@400;600&display=swap" rel="stylesheet" /></head>
      <body>
        <nav className="flex flex-wrap items-center gap-4 bg-forest px-4 py-3 text-cream">
          <Link href="/" className="mr-auto font-display text-xl">🧞 Twiggy Genie</Link>
          <Link href="/orders">Orders</Link><Link href="/profile">Profile</Link><Link href="/login">Log in or sign up</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
