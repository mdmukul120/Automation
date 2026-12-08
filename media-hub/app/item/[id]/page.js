import { readItem } from '@/lib/api-data.mjs';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

const GROUPS = [
  ['download', 'Download links'],
  ['stream', 'Streaming links'],
  ['embed', 'Embedded players'],
  ['torrent', 'Torrents'],
  ['subtitle', 'Subtitles'],
  ['page', 'Other links'],
];

export default async function ItemPage(props) {
  const params = await props.params;
  const item = await readItem(params.id).catch(() => null);
  if (!item) notFound();

  const grouped = GROUPS.map(([kind, label]) => ({
    kind,
    label,
    links: (item.links || []).filter((l) => l.kind === kind),
  })).filter((g) => g.links.length);

  return (
    <div className="detail">
      <div>
        {item.poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/img?u=${encodeURIComponent(item.poster)}`}
            alt=""
            style={{ width: '100%', borderRadius: 12, border: '1px solid var(--line)' }}
          />
        ) : (
          <div className="empty">no poster</div>
        )}
        <p className="mono muted" style={{ wordBreak: 'break-all' }}>
          id: {item.id}
          <br />
          <a href={`/api/item/${item.id}`}>/api/item/{item.id}</a>
        </p>
      </div>

      <div>
        <h1 style={{ fontSize: 22 }}>{item.title}</h1>
        <p className="sub">
          <a href={item.url} target="_blank" rel="noreferrer">
            source page ↗
          </a>{' '}
          · section <a href={`/section/${item.section}`}>{item.section}</a>
          {item.size_raw ? ` · ${item.size_raw}` : ''}
          {item.year ? ` · ${item.year}` : ''}
        </p>

        <div className="tags" style={{ marginBottom: 18 }}>
          {(item.quality || []).map((q) => (
            <span className="tag" key={q}>
              {q}
            </span>
          ))}
          {(item.languages || []).map((l) => (
            <span className="tag" key={l}>
              {l}
            </span>
          ))}
          {Number.isFinite(item.season) ? <span className="tag">S{item.season}</span> : null}
          {Number.isFinite(item.episode) ? <span className="tag">E{item.episode}</span> : null}
        </div>

        {item.description && <p className="muted">{item.description.slice(0, 600)}</p>}

        {!grouped.length && <div className="empty">No links could be extracted from this page.</div>}

        {grouped.map((g) => (
          <div key={g.kind} style={{ marginTop: 22 }}>
            <h2 style={{ marginTop: 0 }}>
              {g.label} <span className="muted">({g.links.length})</span>
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Host</th>
                  <th>Label</th>
                  <th>Quality</th>
                  <th>Size</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {g.links.map((l) => (
                  <tr key={l.url}>
                    <td>{l.host}</td>
                    <td className="mono" style={{ wordBreak: 'break-all' }}>
                      {l.label}
                    </td>
                    <td>{(l.quality || []).join(' ') || '–'}</td>
                    <td>{l.size?.raw || '–'}</td>
                    <td>
                      <a className="pill" href={l.url} target="_blank" rel="noreferrer">
                        open
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
