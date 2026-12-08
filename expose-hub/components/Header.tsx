import Link from "next/link";

export default function Header({ siteName }: { siteName: string }) {
  return (
    <header className="topbar">
      <div className="wrap topbarInner">
        <Link href="/" className="brand" aria-label={siteName}>
          <span className="brandMark">✦</span>
          <span>
            {siteName}
            <small>ad-free hub</small>
          </span>
        </Link>

        <nav className="nav">
          <Link href="/">হোম</Link>
          <Link href="/tutorials">টিউটোরিয়াল</Link>
          <Link href="/links">লিংক</Link>
          <Link href="/about">সম্পর্কে</Link>
          <Link href="/admin" className="ghostAdmin">
            অ্যাডমিন
          </Link>
        </nav>
      </div>
    </header>
  );
}
