/* oxlint-disable next/no-html-link-for-pages -- `next/link` does not type-check as a JSX component under NodeNext, and plain links are enough for the dev site */
import React from 'react'

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0 }}>
        <nav style={{ display: 'flex', gap: 16, padding: 16 }}>
          <a href="/">Home</a>
          <a href="/about-us">About us</a>
          <a href="/admin/site-pages">Admin</a>
        </nav>
        {children}
      </body>
    </html>
  )
}
