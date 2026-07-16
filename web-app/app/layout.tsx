import type {Metadata} from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'You Are Covered',
  description: 'GitHub PR coverage visualization companion web app and Chrome extension.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="h-full antialiased m-0">
        {children}
      </body>
    </html>
  );
}
