export default function robots() {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://sportz-live.vercel.app').replace(/\/$/, '');
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: `${base}/sitemap.xml`,
  };
}
