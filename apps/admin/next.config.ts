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
      {
        // The sign-in page embeds Cloudflare Turnstile. Its challenge iframe URL carries no hostname, so
        // Cloudflare learns which site embeds it from the Referer. "same-origin" sends none to
        // challenges.cloudflare.com, so a key limited to this site's hostname cannot be authorised there.
        // Send the origin only (never the path or query, and nothing over a downgrade to http).
        // Later entries override earlier ones for the same header.
        source: '/login',
        headers: [{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }],
      },
    ];
  },
};
export default nextConfig;
