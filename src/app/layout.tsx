import type { Metadata, Viewport } from 'next'
import '../styles/globals.css'
import ErrorBoundary from '@/components/ErrorBoundary'
import AppShell from '@/components/AppShell'

export const metadata: Metadata = {
  title: 'Haven',
  description: 'your personal wellness space',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Haven',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
  openGraph: {
    title: 'Haven',
    description: 'a quiet space to organise your day, build routines, and grow',
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FDF0F0' },
    { media: '(prefers-color-scheme: dark)',  color: '#1C1418' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-haven min-h-screen">
        <ErrorBoundary>
          <AppShell>
            {children}
          </AppShell>
        </ErrorBoundary>
      </body>
    </html>
  )
}
