/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // bundle the JSON store into the serverless functions when it is used
  outputFileTracingIncludes: {
    '/api/**': ['./data/**'],
    '/**': ['./data/**'],
  },
  images: {
    // posters are proxied through /api/img so the source CDN never blocks hotlinking
    remotePatterns: [{ protocol: 'https', hostname: '**' }],
  },
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET,POST,OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type,Authorization,X-Crawl-Token' },
        ],
      },
    ];
  },
};

export default nextConfig;
