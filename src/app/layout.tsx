import type { Metadata, Viewport } from 'next'
import '../styles/globals.css'
import ErrorBoundary from '@/components/ErrorBoundary'
import AppShell from '@/components/AppShell'
import ServiceWorker from '@/components/ServiceWorker'

export const metadata: Metadata = {
  metadataBase: new URL('https://haven.manaligod.ca'),
  title: 'haven',
  description: 'your personal wellness space',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'haven',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'haven',
    description: 'a quiet space to organise your day, build routines, and grow',
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-visual',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FDF0F0' },
    { media: '(prefers-color-scheme: dark)',  color: '#1C1418' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-haven min-h-screen">
        <ServiceWorker />
        <ErrorBoundary>
          <AppShell>
            {children}
          </AppShell>
        </ErrorBoundary>
      </body>
    </html>
  )
}
