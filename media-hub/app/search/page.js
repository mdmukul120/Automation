import { searchAll } from '@/lib/api-data.mjs';

export const dynamic = 'force-dynamic';

export default async function SearchPage(props) {
  const searchParams = await props.searchParams;
  const q = searchParams?.q || '';
  const items = q ? await searchAll(q, { limit: 60 }).catch(() => []) : [];

  return (
    <>
      <h1>Search</h1>
      <p className="sub">
        Same results as <code>/api/search?q=…</code>
      </p>
      <div className="searchbar">
        <form action="/search" method="get" style={{ display: 'flex', gap: 10, width: '100%' }}>
          <input name="q" defaultValue={q} placeholder="Search every section…" />
          <button type="submit">Search</button>
        </form>
      </div>

      {q && <p className="sub">{items.length} result(s) for “{q}”</p>}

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
                <span className="tag">{item.section}</span>
                {item.summary?.download > 0 && <span className="tag dl">{item.summary.download} DL</span>}
                {item.summary?.stream > 0 && <span className="tag st">{item.summary.stream} ST</span>}
              </span>
            </span>
          </a>
        ))}
      </div>
    </>
  );
}
