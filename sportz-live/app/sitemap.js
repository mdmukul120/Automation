import { loadMatches } from '@/lib/feeds.mjs';

export const dynamic = 'force-dynamic';

export default async function sitemap() {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'https://sportz-live.vercel.app').replace(/\/$/, '');
  const { matches } = await loadMatches();

  return [
    { url: `${base}/`, changeFrequency: 'hourly', priority: 1 },
    ...matches.map((match) => ({
      url: `${base}/watch/${match.slug}`,
      changeFrequency: 'hourly',
      priority: match.status === 'live' ? 0.9 : 0.6,
    })),
  ];
}
