import type { NextConfig } from "next";

const TRY_SERVAIA_HOSTS = ['tryservaia.com', 'www.tryservaia.com'] as const

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  async redirects() {
    return TRY_SERVAIA_HOSTS.flatMap((host) => [
      {
        source: '/',
        has: [{ type: 'host' as const, value: host }],
        destination: 'https://servaiapay.com/',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host' as const, value: host }],
        destination: 'https://servaiapay.com/:path*',
        permanent: true,
      },
    ])
  },
  async rewrites() {
    return [
      {
        source: '/landscaping-payment-software',
        destination: '/landscaping-payment-software.html',
      },
      {
        source: '/hvac-payment-software',
        destination: '/hvac-payment-software.html',
      },
      {
        source: '/hardscaping-payment-software',
        destination: '/hardscaping-payment-software.html',
      },
      {
        source: '/electrical-payment-software',
        destination: '/electrical-payment-software.html',
      },
      {
        source: '/plumbing-payment-software',
        destination: '/plumbing-payment-software.html',
      },
    ];
  },
};

export default nextConfig;