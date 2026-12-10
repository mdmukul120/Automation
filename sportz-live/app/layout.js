import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://sportz-live.vercel.app';

export const metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'Sportz Live — বিজ্ঞাপনমুক্ত লাইভ স্পোর্টস হাব',
    template: '%s · Sportz Live',
  },
  description:
    'লাইভ ও আপকামিং ম্যাচ, টিম লোগো, একাধিক সার্ভার — কোনো বিজ্ঞাপন, পপ-আপ বা আনলক টাইমার ছাড়া। Ad-free live sports hub.',
  applicationName: 'Sportz Live',
  keywords: ['live sports', 'live football', 'live cricket', 'ad free streaming', 'sportz live'],
  openGraph: {
    type: 'website',
    url: siteUrl,
    siteName: 'Sportz Live',
    title: 'Sportz Live — বিজ্ঞাপনমুক্ত লাইভ স্পোর্টস',
    description: 'কোনো বিজ্ঞাপন নেই, পপ-আপ নেই — শুধু ম্যাচ।',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sportz Live — Ad-free live sports',
    description: 'Zero ads, zero pop-ups. Just matches.',
  },
  robots: { index: true, follow: true },
};

export const viewport = {
  themeColor: '#0d0d0d',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="bn">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;700;800&family=Anek+Bangla:wght@400;600;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
