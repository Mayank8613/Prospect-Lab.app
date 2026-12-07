"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/forecast", label: "Prospect Lab" },
  { href: "/rankings", label: "Rankings" },
  { href: "/model", label: "Model Card" },
  { href: "/approach", label: "Approach" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgb(8_14_24/0.8)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="group flex items-center gap-3">
          <span className="relative grid size-9 place-items-center rounded-full border border-court/40 bg-court/15">
            <span className="absolute inset-0 rounded-full border border-court/30 pulse-ring" />
            <span className="font-display text-sm tracking-widest text-court">PL</span>
          </span>
          <div className="leading-tight">
            <div className="font-display text-lg tracking-[0.18em] text-foreground">
              PROSPECT LAB
            </div>
            <div className="text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              NCAA → NBA Engine
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-full px-3 py-1.5 text-sm transition-colors",
                  active
                    ? "bg-court/15 text-court"
                    : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/forecast"
          className="rounded-full bg-court px-3.5 py-2 text-xs font-semibold tracking-wide text-primary-foreground transition hover:bg-[#ffb423] sm:text-sm"
        >
          Project prospect
        </Link>
      </div>

      <div className="flex gap-1 overflow-x-auto border-t border-white/5 px-4 py-2 md:hidden">
        {LINKS.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "whitespace-nowrap rounded-full px-3 py-1 text-xs",
                active ? "bg-court/15 text-court" : "text-muted-foreground",
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}
