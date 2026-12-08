import './globals.css';

export const metadata = {
  title: 'MediaHub — section wise content API',
  description: 'Self-hosted crawler + API for your own site sections, posters, streaming and download links.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <a className="brand" href="/">
            <span className="dot" />
            MediaHub
          </a>
          <nav>
            <a href="/">Sections</a>
            <a href="/docs">API docs</a>
            <a href="/api/index">/api/index</a>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="footer">
          <span>Self-hosted. Crawling only the site configured in <code>SITE_BASE_URL</code>.</span>
        </footer>
      </body>
    </html>
  );
}
