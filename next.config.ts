// // // import path from "node:path";
// // // import { fileURLToPath } from "node:url";
// // // import type { NextConfig } from "next";

// // // const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// // // const nextConfig: NextConfig = {
// // //   turbopack: {
// // //     root: projectRoot,
// // //   },
// // //   images: {
// // //     remotePatterns: [
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'images.unsplash.com',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'lh3.googleusercontent.com',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'maps.geoapify.com',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'commons.wikimedia.org',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'upload.wikimedia.org',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'maps.googleapis.com',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'places.googleapis.com',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: '**.googleusercontent.com',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: '*.supabase.co',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'yrgekrxzroveszknetnx.supabase.co',
// // //       },
// // //       {
// // //         protocol: 'https',
// // //         hostname: 'mkkikveswkxltsrlozhs.supabase.co',
// // //       },
// // //     ],
// // //   },
// // // };

// // // export default nextConfig;
// // import { NextConfig } from 'next'
// // import path from 'path'

// // const nextConfig: NextConfig = {
// //   // ...your existing options
// //   turbopack: {
// //     root: path.resolve(__dirname),
// //   },
// // }
// async rewrites() {
//   return [
//     { source: '/api-docs', destination: '/api-docs.html' },
//     { source: '/backend/api/docs', destination: '/api-docs.html' },
//   ]
// },

import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  turbopack: {
    root: projectRoot,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "maps.geoapify.com" },
      { protocol: "https", hostname: "commons.wikimedia.org" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "maps.googleapis.com" },
      { protocol: "https", hostname: "places.googleapis.com" },
      { protocol: "https", hostname: "**.googleusercontent.com" },
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "yrgekrxzroveszknetnx.supabase.co" },
      { protocol: "https", hostname: "mkkikveswkxltsrlozhs.supabase.co" },
    ],
  },
};

export default nextConfig;