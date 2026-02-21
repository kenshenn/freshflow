import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import { Toaster } from 'sonner'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: {
    default:  'FreshFlow — Fresh Produce IMS',
    template: '%s | FreshFlow',
  },
  description:
    'Malaysian fresh produce wholesale inventory management — LHDN MyInvois 2026 compliant with FEFO batch tracking.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  )
}
