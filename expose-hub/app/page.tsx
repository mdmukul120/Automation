import Feed from "@/components/Feed";
import { loadContent } from "@/lib/content";
import { compactNumber } from "@/components/VideoCard";

// Render on demand so an update is visible immediately after /api/sync.
// The database read itself stays cached (tag: "content", 10 min).
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { videos, categories, source } = await loadContent();
  const totalViews = videos.reduce((sum, video) => sum + (video.view_count ?? 0), 0);

  return (
    <>
      <section className="hero">
        <span className="eyebrow">⚡ ad-free · no ads · no timer</span>
        <h1>
          লিংক দেখুন <em>সরাসরি</em> — কোনো অ্যাড, কোনো অপেক্ষা নেই।
        </h1>
        <p>
          সব কনটেন্ট এক জায়গায়, এক ক্লিকে। নতুন কিছু যোগ হলে সাইট নিজে থেকেই আপডেট হয়ে যায় — আপনাকে রিফ্রেশ
          করতে হবে না।
        </p>

        <div className="stats">
          <div className="stat">
            <b>{videos.length}</b>
            <span>কনটেন্ট</span>
          </div>
          <div className="stat">
            <b>{categories.length}</b>
            <span>ক্যাটাগরি</span>
          </div>
          <div className="stat">
            <b>{compactNumber(totalViews)}</b>
            <span>মোট ভিউ</span>
          </div>
          <div className="stat">
            <b>0</b>
            <span>বিজ্ঞাপন</span>
          </div>
        </div>

        {source === "demo" && (
          <div className="notice" style={{ marginTop: 22 }}>
            <b>ডেমো মোড:</b> Supabase কনফিগার করা হয়নি, তাই নমুনা কনটেন্ট দেখানো হচ্ছে।{" "}
            <a href="/admin" style={{ color: "var(--amber)" }}>
              অ্যাডমিন প্যানেল
            </a>{" "}
            থেকে নিজের কনটেন্ট যোগ করুন।
          </div>
        )}
      </section>

      <Feed initialVideos={videos} categories={categories} />
    </>
  );
}
