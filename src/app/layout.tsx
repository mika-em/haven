import type { Metadata, Viewport } from 'next'
import '../styles/globals.css'

export const metadata: Metadata = {
  title: 'Haven',
  description: 'your personal space',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Haven',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FDF0F0',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-haven min-h-screen">
        {children}
      </body>
    </html>
  )
}
