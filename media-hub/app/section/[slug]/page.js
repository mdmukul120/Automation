import { readIndex, readSection } from '@/lib/api-data.mjs';

export const dynamic = 'force-dynamic';

export default async function SectionPage(props) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const index = await readIndex().catch(() => ({ sections: [] }));
  const meta = (index.sections || []).find((s) => s.slug === params.slug);
  let items = await readSection(params.slug).catch(() => []);

  const withLinks = searchParams?.with === 'links';
  if (withLinks) items = items.filter((i) => i.has_media);

  const q = (searchParams?.q || '').toLowerCase();
  if (q) items = items.filter((i) => String(i.title || '').toLowerCase().includes(q));

  const PER_PAGE = 60;
  const totalItems = items.length;
  const pages = Math.max(1, Math.ceil(totalItems / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(searchParams?.page || 1)));
  const pageItems = items.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const link = (extra) => {
    const p = new URLSearchParams();
    if (searchParams?.with) p.set('with', searchParams.with);
    if (q) p.set('q', q);
    if (extra) p.set('page', String(extra));
    const qs = p.toString();
    return `/section/${params.slug}${qs ? `?${qs}` : ''}`;
  };

  return (
    <>
      <h1>{meta?.name || params.slug}</h1>
      <p className="sub">
        {meta?.source ? `${meta.source} · ` : ''}
        {totalItems} items · <a href={`/api/section/${params.slug}`}>/api/section/{params.slug}</a>{' '}
        <span className="muted">·</span> <a href={`/api/section/${params.slug}?kind=download`}>downloads</a>{' '}
        <span className="muted">·</span> <a href={`/api/section/${params.slug}?kind=stream`}>streams</a>{' '}
        <span className="muted">·</span> <a href={`/api/section/${params.slug}?format=m3u8`}>m3u8</a>
      </p>

      <div className="tags" style={{ marginBottom: 20 }}>
        <a className={`pill`} href={`/section/${params.slug}`}>
          all
        </a>
        <a className={`pill`} href={`/section/${params.slug}?with=links`}>
          with media links
        </a>
      </div>

      {!items.length && <div className="empty">Nothing crawled for this section yet.</div>}

      <form action={`/section/${params.slug}`} method="get" style={{ marginBottom: 16 }}>
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={`search inside ${meta?.name || params.slug}…`}
          style={{ width: '100%', maxWidth: 420, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)' }}
        />
      </form>

      <div className="grid">
        {pageItems.map((item) => (
          <a className="card" key={item.id} href={`/item/${item.id}`}>
            {item.poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="thumb" src={`/api/img?u=${encodeURIComponent(item.poster)}`} alt="" loading="lazy" />
            ) : (
              <span className="thumb" style={{ display: 'grid', placeItems: 'center', color: '#40566e' }}>
                no poster
              </span>
            )}
            <span className="body">
              <span className="title">{item.title}</span>
              <span className="tags">
                {item.summary?.download > 0 && <span className="tag dl">{item.summary.download} DL</span>}
                {item.summary?.stream > 0 && <span className="tag st">{item.summary.stream} ST</span>}
                {!item.has_media && <span className="tag na">no media</span>}
                {item.year ? <span className="tag">{item.year}</span> : null}
                {(item.quality || []).slice(0, 2).map((q) => (
                  <span className="tag" key={q}>
                    {q}
                  </span>
                ))}
              </span>
            </span>
          </a>
        ))}
      </div>

      {pages > 1 && (
        <div className="tags" style={{ marginTop: 22, alignItems: 'center' }}>
          {page > 1 && <a className="pill" href={link(page - 1)}>← previous</a>}
          <span className="muted">page {page} / {pages}</span>
          {page < pages && <a className="pill" href={link(page + 1)}>next →</a>}
          <span className="muted">· showing {(page - 1) * PER_PAGE + 1}–{Math.min(totalItems, page * PER_PAGE)}</span>
        </div>
      )}
    </>
  );
}
