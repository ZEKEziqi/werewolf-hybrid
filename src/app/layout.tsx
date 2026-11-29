import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "暗夜圆桌 · 真人 + AI 混合传统狼人杀",
  description: "9人预女猎标准局，支持单人秒开与好友联机混排、狼队加密夜聊、匿名图灵模式与赛后 AI 内心 OS 全景复盘。",
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#090b12",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="min-h-dvh bg-[#090b12] text-slate-100 antialiased selection:bg-amber-500/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
