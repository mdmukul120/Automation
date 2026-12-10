'use client';

import Link from 'next/link';

const NAV = [
  { href: '/', label: 'স্পোর্টজ', icon: '⚡', active: true },
  { href: 'https://obiramtvlive.pages.dev/', label: 'লাইভ টিভি', icon: '📺' },
  { href: 'https://obiramtvlive.pages.dev/movies', label: 'মুভিজ', icon: '🎬' },
  { href: 'https://obiramtvlive.pages.dev/premium', label: 'প্রিমিয়াম', icon: '👑', gold: true },
];

export function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
      <path d="M21 12a9 9 0 1 1-3.2-6.9" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export default function SiteHeader({ onRefresh, refreshing = false }) {
  return (
    <header className="top-header">
      <Link href="/" className="brand" aria-label="Sportz Live">
        <span className="brand-mark">SL</span>
        <span className="brand-text">
          <strong>SPORTZ LIVE</strong>
          <span>ad-free</span>
        </span>
      </Link>

      <nav className="top-nav" aria-label="প্রধান মেনু">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-pill${item.active ? ' active' : ''}${item.gold ? ' gold' : ''}`}
            {...(item.href.startsWith('http') ? { rel: 'noopener' } : {})}
          >
            <span aria-hidden>{item.icon}</span>
            {item.label}
          </Link>
        ))}
      </nav>

      <span className="header-spacer" />

      <span className="header-badge" title="কোনো বিজ্ঞাপন, পপ-আপ বা ট্র্যাকার নেই">
        ✓ <span>0 ads</span>
      </span>

      <a className="header-btn" href="/api/auth?logout=1" title="লগআউট" aria-label="লগআউট"
         style={{ color: '#cfd2da', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
             style={{ width: 19, height: 19 }}>
          <path d="M15 12H4" />
          <path d="m8 8-4 4 4 4" />
          <path d="M12 4h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
        </svg>
      </a>

      {onRefresh ? (
        <button
          type="button"
          className="refresh-btn"
          onClick={onRefresh}
          aria-label="রিফ্রেশ"
          style={refreshing ? { filter: 'brightness(1.25)', transform: 'rotate(180deg)' } : undefined}
        >
          <RefreshIcon />
        </button>
      ) : (
        <Link href="/" className="refresh-btn" aria-label="রিফ্রেশ">
          <RefreshIcon />
        </Link>
      )}
    </header>
  );
}
