import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "UCP Protocol Demo — Bloom & Petal",
  description: "Universal Commerce Protocol (UCP) interactive demo showcasing discovery, checkout, payment, and order lifecycle.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
