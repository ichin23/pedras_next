import type { Metadata } from 'next';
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
        {children}
      </body>
    </html>
  );
}
