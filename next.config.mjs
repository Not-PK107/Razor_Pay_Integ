/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  // Avoid extra 307 RSC validation redirects behind proxies/CDNs (such as Catalyst Slate/ZGS)
  // that rewrite Vary headers or forward RSC prefetches through edge layers.
  experimental: {
    validateRSCRequestHeaders: false,
  },
};

export default nextConfig;
