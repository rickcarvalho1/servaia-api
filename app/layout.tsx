import type { Metadata } from 'next'
import Script from 'next/script'
import './globals.css'
import { StripeProvider } from '@/components/StripeProvider'

export const metadata: Metadata = {
  title: "Servaia — Get Paid the Moment the Job's Done",
  description: 'Automatic payment collection for field service businesses.',
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/logo-icon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    images: [{ url: 'https://servaiapay.com/og-image-1200x630.png', width: 1200, height: 630, alt: 'Servaia' }],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['https://servaiapay.com/og-image-1200x630.png'],
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="var(--foreground)" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Servaia" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="icon" type="image/png" sizes="32x32" href="/icon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/icon-16x16.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icon-192x192.png" />
      </head>
      <body className="font-sans antialiased">
        <StripeProvider>{children}</StripeProvider>
        <Script src="/tracking.js" strategy="afterInteractive" />
      </body>
    </html>
  )
}