import type { Metadata, Viewport } from "next";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import BottomNav from "@/components/BottomNav";

const siteName = process.env.NEXT_PUBLIC_SITE_NAME ?? "Expose Hub";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://expose-hub.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${siteName} — অ্যাড-মুক্ত লিংক হাব`,
    template: `%s · ${siteName}`,
  },
  description:
    "বিজ্ঞাপন ছাড়া, সরাসরি খোলা লিংক হাব। নতুন কনটেন্ট যোগ হলে সাইট নিজে থেকেই আপডেট হয়।",
  applicationName: siteName,
  openGraph: {
    type: "website",
    siteName,
    title: `${siteName} — অ্যাড-মুক্ত লিংক হাব`,
    description: "বিজ্ঞাপন ছাড়া, সরাসরি খোলা লিংক হাব।",
    url: siteUrl,
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteName} — অ্যাড-মুক্ত লিংক হাব`,
    description: "বিজ্ঞাপন ছাড়া, সরাসরি খোলা লিংক হাব।",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0b0705",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <body>
        <div className="shell">
          <Header siteName={siteName} />
          <main className="wrap" style={{ flex: 1 }}>
            {children}
          </main>
          <Footer siteName={siteName} />
          <BottomNav />
        </div>
      </body>
    </html>
  );
}
