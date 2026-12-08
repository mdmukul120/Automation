import Link from "next/link";

export default function NotFound() {
  return (
    <div style={{ padding: "80px 0", textAlign: "center", maxWidth: 520, margin: "0 auto" }}>
      <div style={{ fontSize: "3rem" }}>🧭</div>
      <h1 style={{ fontSize: "1.6rem", letterSpacing: "-.02em", margin: "14px 0 8px" }}>পেজটি পাওয়া যায়নি</h1>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        লিংকটি হয়তো বদলে গেছে, অথবা কনটেন্টটি সরানো হয়েছে।
      </p>
      <Link className="btn" href="/" style={{ marginTop: 14 }}>
        ← হোমে ফিরুন
      </Link>
    </div>
  );
}
