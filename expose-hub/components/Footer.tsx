import Link from "next/link";
import { loadContent } from "@/lib/content";

export default async function Footer({ siteName }: { siteName: string }) {
  const { links, categories } = await loadContent().catch(() => ({ links: [], categories: [] }));

  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footerGrid">
          <div>
            <div className="brand">
              <span className="brandMark">✦</span>
              <span>
                {siteName}
                <small>ad-free hub</small>
              </span>
            </div>
            <p>
              কোনো পপ-আপ নেই, কোনো অ্যাড-গেট নেই, কোনো অপেক্ষার টাইমার নেই। সোর্সে নতুন কিছু যোগ হলে
              সাইট নিজে থেকেই আপডেট হয়ে যায়।
            </p>
          </div>

          <div className="footerCols">
            <div>
              <h4>ক্যাটাগরি</h4>
              {categories.slice(0, 5).map((category) => (
                <Link key={category.id} href={`/c/${category.slug}`}>
                  {category.emoji ? `${category.emoji} ` : ""}
                  {category.name}
                </Link>
              ))}
              {categories.length === 0 && <span style={{ color: "var(--muted)", fontSize: ".84rem" }}>—</span>}
            </div>
            <div>
              <h4>লিংক</h4>
              {links.slice(0, 5).map((link) => (
                <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.icon ? `${link.icon} ` : ""}
                  {link.title}
                </a>
              ))}
              <Link href="/admin">অ্যাডমিন প্যানেল</Link>
            </div>
          </div>
        </div>

        <div className="footerBottom">
          <span>© {new Date().getFullYear()} {siteName}</span>
          <span>Next.js · Supabase · Vercel — সম্পূর্ণ বিজ্ঞাপন-মুক্ত</span>
        </div>
      </div>
    </footer>
  );
}
