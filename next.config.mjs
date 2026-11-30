/**
 * Static export: GRIDLION's single-player modes need no server, so the build is plain files that
 * work on Vercel, any static host, or offline. Multiplayer (stage 5) adds a separate realtime server.
 *
 * STATIC_RELATIVE=1 builds with relative asset paths so the game can be hosted under any sub-path.
 */
const relative = process.env.STATIC_RELATIVE === '1';

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  assetPrefix: relative ? '.' : undefined,
  env: { NEXT_PUBLIC_DATA_BASE: relative ? './data' : '/data' },
};
export default nextConfig;
