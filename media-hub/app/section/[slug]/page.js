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

  return (
    <>
      <h1>{meta?.name || params.slug}</h1>
      <p className="sub">
        {meta?.source ? `${meta.source} · ` : ''}
        {items.length} items · <a href={`/api/section/${params.slug}`}>/api/section/{params.slug}</a>{' '}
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

      <div className="grid">
        {items.map((item) => (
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
    </>
  );
}
