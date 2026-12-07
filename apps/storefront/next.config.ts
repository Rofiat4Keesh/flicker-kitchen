import path from 'node:path';
import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  // The shared database package is TypeScript source inside the monorepo.
  transpilePackages: ['@flicker/db'],
  outputFileTracingRoot: path.join(__dirname, '../../'),
  images: { remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }] },
};
export default nextConfig;
