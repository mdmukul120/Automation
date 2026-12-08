import type { Metadata } from "next";
import { loadContent } from "@/lib/content";

// Render on demand so an update is visible immediately after /api/sync.
// The database read itself stays cached (tag: "content", 10 min).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "টিউটোরিয়াল",
  description: "কীভাবে ব্যবহার করবেন — ছোট ছোট গাইড, বিজ্ঞাপন ছাড়া।",
};

export default async function TutorialsPage() {
  const { tutorials } = await loadContent();

  return (
    <section style={{ paddingTop: 40, paddingBottom: 40, maxWidth: 860, margin: "0 auto" }}>
      <span className="eyebrow">🎓 শেখা</span>
      <h1 style={{ fontSize: "clamp(1.7rem,4vw,2.4rem)", letterSpacing: "-0.03em", margin: "16px 0 8px" }}>
        টিউটোরিয়াল
      </h1>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        সাইটটি কীভাবে কাজ করে, কীভাবে কনটেন্ট যোগ করবেন — সব এক জায়গায়।
      </p>

      {tutorials.length === 0 ? (
        <div className="empty" style={{ marginTop: 26 }}>
          <b>এখনো কোনো টিউটোরিয়াল যোগ করা হয়নি</b>
          অ্যাডমিন প্যানেল → টিউটোরিয়াল থেকে যোগ করুন, সাথে সাথে এখানে দেখা যাবে।
        </div>
      ) : (
        <div className="rows" style={{ marginTop: 26 }}>
          {tutorials.map((tutorial) => (
            <article key={tutorial.id} className="row" style={{ alignItems: "flex-start", flexDirection: "column" }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", width: "100%" }}>
                <div className="rowIcon">🎬</div>
                <div className="rowBody" style={{ flex: 1 }}>
                  <h2 className="rowTitle">{tutorial.title}</h2>
                  {tutorial.description && <p className="rowDesc">{tutorial.description}</p>}
                </div>
                {tutorial.link_url && (
                  <a className="btn small" href={tutorial.link_url} target="_blank" rel="noopener noreferrer">
                    দেখুন
                  </a>
                )}
              </div>
              {tutorial.embed_content && (
                <details style={{ width: "100%", marginTop: 8 }}>
                  <summary style={{ cursor: "pointer", color: "var(--amber)", fontSize: ".85rem" }}>ভেতরের কনটেন্ট</summary>
                  <div
                    style={{ marginTop: 12, color: "var(--muted)", fontSize: ".9rem", whiteSpace: "pre-wrap" }}
                    dangerouslySetInnerHTML={{ __html: tutorial.embed_content }}
                  />
                </details>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
