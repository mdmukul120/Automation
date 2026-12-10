import Explorer from '@/components/Explorer';
import SiteFooter from '@/components/SiteFooter';
import { loadMatches, toCard } from '@/lib/feeds.mjs';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { matches, sources, updatedAt, degraded } = await loadMatches();

  return (
    <>
      <Explorer
        initialMatches={matches.map(toCard)}
        initialSources={sources}
        updatedAt={updatedAt}
        degraded={degraded}
      />
      <SiteFooter sources={sources} />
    </>
  );
}
