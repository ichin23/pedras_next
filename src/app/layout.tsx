import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import { SiteHeader } from '@/components/ui/primitives';
import './globals.css';

export const metadata: Metadata = {
  title: 'Rastreamento Pedras de São Thomé',
  description: 'Certificação de origem e rastreabilidade da cadeia produtiva',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-[var(--background)] text-[var(--foreground)] antialiased">
        <SiteHeader />
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
