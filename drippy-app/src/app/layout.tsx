import type { Metadata, Viewport } from "next";
import BottomNav from "@/components/BottomNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Drippy — Editorial Wardrobe & Style Planner",
  description:
    "Curate your wardrobe with calm warm minimalist luxury. Offline-first lookbook and outfit planning.",
  keywords: ["wardrobe", "style planner", "lookbook", "minimalist fashion", "drippy"],
};

export const viewport: Viewport = {
  themeColor: "#F9F8F6",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-screen bg-[#EAE8E3] text-[#1A1A1A] flex justify-center selection:bg-[#2D3A2F] selection:text-[#F9F8F6]">
        {/* Centered mobile-first max-w-md container */}
        <div className="w-full max-w-md min-h-screen bg-[#F9F8F6] relative shadow-[0_0_50px_rgba(0,0,0,0.06)] border-x border-[#EAE7E1] flex flex-col">
          <main className="flex-1 w-full pb-20">{children}</main>
          <BottomNav />
        </div>
      </body>
    </html>
  );
}
