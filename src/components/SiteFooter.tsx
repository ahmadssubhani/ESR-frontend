'use client'

import Link from 'next/link'

const exploreLinks = [
  { href: '/user/offers', label: 'Offers' },
  { href: '/user/foodies-feed', label: 'Foodie Feed' },
  { href: '/user/offers?tab=esr-blog', label: 'ESR Bloggers' },
  { href: '/user/favourites', label: 'Saved' },
]

const companyLinks = [
  { href: '/services', label: 'B2B Services' },
  { href: '/charity', label: 'ESR Against Hunger' },
]

interface SiteFooterProps {
  homeHref: string
  showCustomerLinks: boolean
  signedIn: boolean
}

export default function SiteFooter({ homeHref, showCustomerLinks, signedIn }: SiteFooterProps) {
  const footerCompanyLinks = [
    ...companyLinks,
    ...(!signedIn ? [
      { href: '/auth/signup?role=restaurant', label: 'Restaurant owners' },
      { href: '/auth/login', label: 'Sign In' },
    ] : []),
  ]

  return (
    <footer className="mt-auto border-t border-[var(--border)] bg-[var(--surface-muted)] pb-20 text-[var(--muted)] md:pb-0">
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="sm:col-span-2">
            <Link href={homeHref} className="group inline-flex flex-col leading-none" aria-label="ESR home">
              <span className="esr-serif text-[1.7rem] font-bold tracking-tight">
                esr<span className="text-[var(--gold)]">.</span>
              </span>
              <span className="mt-1 text-[0.625rem] font-bold tracking-[0.13em] text-[var(--muted)]">
                EAT SLEEP REPEAT
              </span>
            </Link>
            <p className="mt-4 text-sm leading-relaxed max-w-sm">
              Pakistani dining, better together
            </p>
          </div>

          {showCustomerLinks && (
            <div>
              <h3 className="esr-serif mb-4 text-lg font-bold">Explore</h3>
              <ul className="space-y-2.5 text-sm">
                {exploreLinks.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="hover:text-[var(--crimson)] transition-colors">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h3 className="esr-serif mb-4 text-lg font-bold">Company</h3>
            <ul className="space-y-2.5 text-sm">
              {footerCompanyLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="hover:text-[var(--crimson)] transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-sm">
          <p>© {new Date().getFullYear()} ESR. All rights reserved.</p>
          <p>Founded in Pakistan · Since 2016</p>
          <p>
            Powered by <a className="underline underline-offset-2" href="https://www.geoapify.com" target="_blank" rel="noopener noreferrer">Geoapify</a>
            {' · '}
            <a className="underline underline-offset-2" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
          </p>
        </div>
      </div>
    </footer>
  )
}
