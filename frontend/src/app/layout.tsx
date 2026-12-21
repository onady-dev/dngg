import React from "react";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import StyledComponentsRegistry from "./registry";
import Header from "./components/Header";
import CompBanner from "./components/CompBanner";
import ChatWidget from "./components/ChatWidget";
import GlobalStyles from "./styles/GlobalStyles";
import InstallPrompt from "./components/InstallPrompt";
import { ToastProvider } from "./components/ui/Toast";
import { ConfirmProvider } from "./components/ui/ConfirmDialog";
import { Providers } from "./providers";
import AnalyticsProvider from "./components/AnalyticsProvider";
import GroupRouteGuard from "./components/GroupRouteGuard";

const inter = Inter({ subsets: ["latin"] });

// 상대 metadata URL(og:image 등)을 절대 URL로 해석하는 기준.
// 미설정 시 http://localhost:3000으로 잡혀 크롤러가 카드를 못 가져온다.
// 운영 NEXT_PUBLIC_API_URL=https://dngg.one/api → origin https://dngg.one.
const siteUrl = process.env.NEXT_PUBLIC_API_URL
  ? new URL(process.env.NEXT_PUBLIC_API_URL).origin
  : "http://localhost:3011";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  alternates: {
    canonical: "/",
  },
  applicationName: "DN.GG",
  title: {
    default: "농구 기록 앱 DN.GG | 동호회 경기 기록·통계",
    template: "%s | DN.GG",
  },
  description:
    "동호회 농구 경기의 득점, 리바운드, 어시스트를 실시간으로 기록하고 선수별 통계, 랭킹, 6각 능력치를 자동으로 확인하세요.",
  keywords: [
    "농구 기록",
    "농구 기록 앱",
    "농구 경기 기록",
    "동호회 농구",
    "농구 스탯",
    "농구 통계",
  ],
  category: "sports",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName: "DN.GG",
    title: "농구 기록 앱 DN.GG — 동호회 경기 기록·랭킹",
    // 가격 표현을 넣지 않는다 — 유료화 계획이 있고, 크롤러(카카오·밴드)는 미리보기를
    // 오래 캐시해서 요금제가 바뀌어도 옛 카드가 계속 돌아다닌다.
    description:
      "득점·리바운드·어시스트를 실시간으로 기록하면 선수별 통계, 랭킹, 6각 능력치가 자동으로 만들어집니다.",
    locale: "ko_KR",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: "농구 기록 앱 DN.GG | 동호회 경기 기록·통계",
    description:
      "농구 경기 기록부터 선수별 통계, 랭킹, 6각 능력치까지 한 번에 관리하세요.",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "DN.GG",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111111",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className={inter.className}>
        <Providers>
          <StyledComponentsRegistry>
            <GlobalStyles />
            <ToastProvider>
              <ConfirmProvider>
                <Header />
                <main>
                  <GroupRouteGuard>{children}</GroupRouteGuard>
                </main>
                <InstallPrompt />
                <CompBanner />
                <ChatWidget />
              </ConfirmProvider>
            </ToastProvider>
          </StyledComponentsRegistry>
        </Providers>
        <AnalyticsProvider />
      </body>
    </html>
  );
}
