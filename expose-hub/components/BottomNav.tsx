"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", icon: "🏠", label: "হোম" },
  { href: "/tutorials", icon: "🎓", label: "শেখা" },
  { href: "/links", icon: "🔗", label: "লিংক" },
  { href: "/about", icon: "ℹ️", label: "সম্পর্কে" },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="bottomNav" aria-label="Mobile">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          data-active={pathname === item.href}
          aria-current={pathname === item.href ? "page" : undefined}
        >
          <span aria-hidden>{item.icon}</span>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
