// Source adapters.
//
//   SOURCE=html     → generic HTML crawler (your own site), see ../crawler.mjs
//   SOURCE=archive  → Internet Archive collections, see ./archive.mjs
//
// Both expose discoverSections() and crawlSection(section, onItem, log, ctx).

export async function getSource() {
  const name = String(process.env.SOURCE || 'html').toLowerCase();
  if (['archive', 'archive.org', 'internet-archive', 'ia'].includes(name)) {
    const mod = await import('./archive.mjs');
    return {
      name: 'archive',
      baseUrl: 'https://archive.org',
      discoverSections: mod.discoverSections,
      crawlSection: mod.crawlSection,
      probe: mod.probeCollection,
      sortFor: mod.sortFor,
      collections: mod.collectionList,
    };
  }
  const mod = await import('./html.mjs');
  return {
    name: 'html',
    baseUrl: mod.siteBase(),
    discoverSections: mod.discoverSections,
    crawlSection: mod.crawlSection,
    probe: async () => null,
    collections: () => [],
  };
}
