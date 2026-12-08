import type { Metadata } from "next";
import Link from "next/link";
import { loadContent } from "@/lib/content";

// Render on demand so an update is visible immediately after /api/sync.
// The database read itself stays cached (tag: "content", 10 min).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "সম্পর্কে",
  description: "এই হাব কীভাবে কাজ করে — বিজ্ঞাপনহীন, দ্রুত, নিজে থেকেই আপডেট হয়।",
};

export default async function AboutPage() {
  const { videos, categories } = await loadContent();

  return (
    <section style={{ paddingTop: 40, paddingBottom: 50, maxWidth: 780, margin: "0 auto" }}>
      <span className="eyebrow">ℹ️ সম্পর্কে</span>
      <h1 style={{ fontSize: "clamp(1.7rem,4vw,2.4rem)", letterSpacing: "-0.03em", margin: "16px 0 10px" }}>
        বিজ্ঞাপনহীন লিংক হাব
      </h1>
      <p style={{ color: "var(--muted)" }}>
        এই সাইটটি তৈরি হয়েছে একটি সাধারণ নীতিতে: ব্যবহারকারী যেটা খুঁজছে সেটা যেন কোনো পপ-আপ, রিডাইরেক্ট বা
        টাইমার ছাড়াই পান। এখন <b style={{ color: "var(--text)" }}>{videos.length}</b>টি কনটেন্ট,{" "}
        <b style={{ color: "var(--text)" }}>{categories.length}</b>টি ক্যাটাগরি।
      </p>

      <div className="rows" style={{ marginTop: 26 }}>
        <div className="row">
          <div className="rowIcon">🚀</div>
          <div className="rowBody">
            <h2 className="rowTitle">কোনো বিজ্ঞাপন নেই</h2>
            <p className="rowDesc">
              কোনো অ্যাড নেটওয়ার্ক, পপ-আপ, ইন্টারস্টিশিয়াল বা “৩টি অ্যাড দেখে আনলক করুন” নেই। কনটেন্ট
              সবসময় খোলা।
            </p>
          </div>
        </div>
        <div className="row">
          <div className="rowIcon">🔄</div>
          <div className="rowBody">
            <h2 className="rowTitle">নিজে থেকেই আপডেট</h2>
            <p className="rowDesc">
              ডেটা থাকে Supabase-এ। পেজ ১০ মিনিটে একবার নিজে থেকে রিফ্রেশ হয়, আর কেউ সাইট খোলা রাখলে প্রতি
              ৬০ সেকেন্ডে নতুন কনটেন্ট চেক হয় — রিফ্রেশ করা লাগে না।
            </p>
          </div>
        </div>
        <div className="row">
          <div className="rowIcon">⚡</div>
          <div className="rowBody">
            <h2 className="rowTitle">দ্রুত</h2>
            <p className="rowDesc">
              Next.js + Vercel এজ ক্যাশ — প্রথম লোডের পর পেজগুলো প্রায় সাথে সাথে খোলে, মোবাইলেও হালকা।
            </p>
          </div>
        </div>
        <div className="row">
          <div className="rowIcon">✍️</div>
          <div className="rowBody">
            <h2 className="rowTitle">কনটেন্ট যোগ করা সহজ</h2>
            <p className="rowDesc">
              <Link href="/admin" style={{ color: "var(--amber)" }}>
                অ্যাডমিন প্যানেল
              </Link>{" "}
              থেকে ভিডিও/লিংক যোগ করলেই সাথে সাথে সাইটে দেখা যায় — কোনো কোড বদলাতে হয় না।
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
