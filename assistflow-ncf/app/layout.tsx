import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AssistFlow | Naga College Foundation",
  description: "Student Assistant Application and Placement System",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
