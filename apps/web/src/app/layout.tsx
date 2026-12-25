import "./globals.css";
import type { ReactNode } from "react";
import { RouteTransitionLoader } from "../components/route-transition-loader";
export const metadata = {
  title: "Twiggy Genie",
  description: "A food ordering assistant in development.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <RouteTransitionLoader />
        {children}
      </body>
    </html>
  );
}
