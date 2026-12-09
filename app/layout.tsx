import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ACME â€” Finance, made clearer",
  description: "A simpler way to manage invoices, customers, and cash flow.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

