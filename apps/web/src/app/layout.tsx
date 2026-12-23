import "./globals.css";
import type { ReactNode } from "react";
export const metadata = {
  title: "Twiggy Genie",
  description: "A food ordering assistant in development.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
