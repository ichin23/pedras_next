import type { Metadata } from 'next';
import '@fontsource-variable/instrument-sans';
import '@fontsource/instrument-serif/400.css';
import '@fontsource-variable/jetbrains-mono';
import { Toaster } from 'sonner';
import { SiteHeader } from '@/components/ui/primitives';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pedras de São Thomé — Origem e Rastreabilidade',
  description:
    'Certificação de origem da jazida e rastreabilidade da cadeia produtiva das Pedras de São Thomé',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://challenges.cloudflare.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://challenges.cloudflare.com" />
      </head>
      <body className="min-h-screen bg-[var(--background)] font-sans text-[var(--foreground)] antialiased">
        <SiteHeader />
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
