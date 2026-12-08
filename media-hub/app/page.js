import { readIndex } from '@/lib/api-data.mjs';

export const dynamic = 'force-dynamic';

function ago(iso) {
  if (!iso) return 'never';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export default async function HomePage() {
  let index = { sections: [], runs: [] };
  let error = null;
  try {
    index = await readIndex();
  } catch (err) {
    error = err.message;
  }
  const sections = index.sections || [];
  const totals = index.totals || {
    sections: sections.length,
    items: sections.reduce((n, s) => n + (s.item_count || 0), 0),
    with_links: sections.reduce((n, s) => n + (s.with_links || 0), 0),
  };
  const lastRun = (index.runs || [])[0];

  return (
    <>
      <h1>Section catalogue</h1>
      <p className="sub">
        Crawled from <code>{index.base_url || process.env.SITE_BASE_URL || 'SITE_BASE_URL'}</code> · last scan{' '}
        {ago(index.generated_at)}
      </p>

      {error && <div className="empty">Storage error: {error}</div>}

      <div className="stats">
        <div>
          <b>{totals.sections || 0}</b>sections
        </div>
        <div>
          <b>{totals.items || 0}</b>items indexed
        </div>
        <div>
          <b>{totals.with_links || 0}</b>with media links
        </div>
        <div>
          <b>{lastRun ? `${lastRun.sections_ok ?? '–'}/${lastRun.sections_total ?? '–'}` : '–'}</b>sections last run
        </div>
      </div>

      <div className="searchbar">
        <form action="/search" method="get" style={{ display: 'flex', gap: 10, width: '100%' }}>
          <input name="q" placeholder="Search every section — title, host, quality…" />
          <button type="submit">Search</button>
        </form>
      </div>

      {!sections.length && (
        <div className="empty">
          No data yet. Run <code>npm run crawl</code> locally, hit <code>/api/crawl</code>, or wait for the scheduled
          cron job.
        </div>
      )}

      <div className="section-grid">
        {sections.map((s) => (
          <a className="section-card" key={s.slug} href={`/section/${s.slug}`}>
            <span className="name">{s.name}</span>
            <span className="muted mono">/{s.slug}</span>
            <span className="tags">
              <span className="tag">{s.item_count || 0} items</span>
              <span className="tag dl">{s.with_links || 0} with links</span>
            </span>
            <span className="muted" style={{ fontSize: 12 }}>
              crawled {ago(s.last_crawled)}
            </span>
          </a>
        ))}
      </div>

      {(index.runs || []).length > 0 && (
        <>
          <h2>Crawl history</h2>
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Trigger</th>
                <th>Sections</th>
                <th>Items seen</th>
                <th>Finished</th>
              </tr>
            </thead>
            <tbody>
              {(index.runs || []).slice(0, 8).map((r, i) => (
                <tr key={i}>
                  <td className="mono">{r.started_at?.replace('T', ' ').slice(0, 19)}</td>
                  <td>{r.trigger || 'cron'}</td>
                  <td>
                    {r.sections_ok ?? '–'}/{r.sections_total ?? '–'}
                  </td>
                  <td>{r.items_seen ?? 0}</td>
                  <td className="mono">{r.finished_at?.replace('T', ' ').slice(0, 19) || 'running'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
