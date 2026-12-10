export default function Ticker({ matches }) {
  const live = matches.filter((m) => m.status === 'live');
  const upcoming = matches.filter((m) => m.status === 'upcoming').slice(0, 6);

  const items = [
    ...live.slice(0, 10).map((m) => `🔴 LIVE · ${m.title}${m.league ? ` · ${m.league}` : ''}`),
    ...upcoming.map((m) => `⏰ ${m.title}${m.league ? ` · ${m.league}` : ''}`),
  ];

  if (items.length === 0) {
    items.push('⚡ সব ম্যাচ এক জায়গায় — কোনো বিজ্ঞাপন নেই, কোনো পপ-আপ নেই');
  }

  const doubled = [...items, ...items];

  return (
    <div className="ticker" role="marquee" aria-label="লাইভ ম্যাচের আপডেট">
      <span className="ticker-tag">LIVE FEED</span>
      <div className="ticker-track">
        {doubled.map((text, i) => (
          <span key={`${text}-${i}`}>{text}</span>
        ))}
      </div>
    </div>
  );
}
