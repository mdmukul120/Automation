import type { Metadata } from "next";
import { loadContent } from "@/lib/content";

// Render on demand so an update is visible immediately after /api/sync.
// The database read itself stays cached (tag: "content", 10 min).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "সব লিংক",
  description: "আমাদের সব গুরুত্বপূর্ণ লিংক ও চ্যানেল — এক জায়গায়।",
};

export default async function LinksPage() {
  const { links } = await loadContent();

  return (
    <section style={{ paddingTop: 40, paddingBottom: 40, maxWidth: 720, margin: "0 auto" }}>
      <span className="eyebrow">🔗 শর্টকাট</span>
      <h1 style={{ fontSize: "clamp(1.7rem,4vw,2.4rem)", letterSpacing: "-0.03em", margin: "16px 0 8px" }}>
        সব লিংক
      </h1>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        কোনো রিডাইরেক্ট নেই, কোনো অ্যাড-ইন্টারস্টিশিয়াল নেই — সোজা গন্তব্যে।
      </p>

      {links.length === 0 ? (
        <div className="empty" style={{ marginTop: 26 }}>
          <b>লিংক যোগ করা হয়নি</b>
          অ্যাডমিন প্যানেল → লিংক থেকে যোগ করুন।
        </div>
      ) : (
        <div className="rows" style={{ marginTop: 26 }}>
          {links.map((link) => (
            <a
              key={link.id}
              className="row"
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <div className="rowIcon">{link.icon ?? "🔗"}</div>
              <div className="rowBody">
                <h2 className="rowTitle">{link.title}</h2>
                {link.description && <p className="rowDesc">{link.description}</p>}
              </div>
              <span aria-hidden style={{ color: "var(--muted)" }}>
                ↗
              </span>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
