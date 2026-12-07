import path from 'node:path';
import type { NextConfig } from 'next';

// The Admin Portal is a separate Next.js app (apps/admin, basePath /admin) running on an internal
// port. The Storefront forwards /admin/* to it, so customers and staff use ONE address:
//   http://localhost:3000        -> Storefront
//   http://localhost:3000/admin  -> Admin Portal
// In production the reverse proxy may route /admin directly to the admin service instead;
// then these rewrites are simply never reached.
const ADMIN_INTERNAL_URL = (process.env.ADMIN_INTERNAL_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  // The shared database package is TypeScript source inside the monorepo.
  transpilePackages: ['@flicker/db'],
  outputFileTracingRoot: path.join(__dirname, '../../'),
  images: { remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }] },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/admin', destination: `${ADMIN_INTERNAL_URL}/admin` },
        { source: '/admin/:path*', destination: `${ADMIN_INTERNAL_URL}/admin/:path*` },
      ],
    };
  },
};
export default nextConfig;
