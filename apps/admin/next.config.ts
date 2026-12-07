import path from 'node:path';
import type { NextConfig } from 'next';

// The Admin Portal is an independent Next.js app served under /admin.
// In production the reverse proxy routes /admin/* to this service and everything else to the Storefront.
const nextConfig: NextConfig = {
  basePath: '/admin',
  transpilePackages: ['@flicker/db'],
  outputFileTracingRoot: path.join(__dirname, '../../'),
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
};
export default nextConfig;
