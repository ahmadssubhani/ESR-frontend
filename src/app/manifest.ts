import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ESR - Discover Restaurant Deals',
    short_name: 'ESR',
    description: 'Find exclusive discounts at top restaurants near you.',
    start_url: '/user/offers',
    display: 'standalone',
    background_color: '#FFF6F4',
    theme_color: '#FFF6F4',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  }
}
