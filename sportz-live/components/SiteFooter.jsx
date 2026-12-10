export default function SiteFooter({ sources = [] }) {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div>
          <strong style={{ color: '#fff' }}>Sportz Live</strong> · বিজ্ঞাপনমুক্ত ম্যাচ হাব · কোনো পপ-আপ, ট্র্যাকার বা
          আনলক টাইমার নেই।
        </div>
        <div className="footer-links">
          {sources.map((source) => (
            <span key={source.key} title={source.url}>
              {source.ok ? '🟢' : '🔴'} {source.label} ({source.count})
            </span>
          ))}
        </div>
      </div>
    </footer>
  );
}
