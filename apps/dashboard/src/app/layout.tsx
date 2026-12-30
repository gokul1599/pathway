import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pathway — Repository Onboarding Intelligence',
  description:
    'Discover how any GitHub repository is structured, what powers it, how to set it up, and where to begin contributing — read-only static analysis.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
