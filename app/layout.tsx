import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Tetris Ultimate - Next-Gen Block Game',
  description: 'The most advanced Tetris game with AI assistance, multiplayer, and revolutionary features',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
