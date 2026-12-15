"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { track } from "@/lib/analytics";
import { useGroupStore } from "../stores/groupStore";
import { useConfirm } from "./ui/ConfirmDialog";
import * as S from "../styles/LandingStyles";

// 에셋은 가명화한 로컬 DB에서 새로 캡처해 public/landing/에 커밋한 것이다(Task 1 참고).
// next/image는 쓰지 않는다 — 이 프로젝트에 sharp가 없어서 운영 next start의 이미지
// 최적화 경로가 깨진다.
//
// variant "card"는 능력치 공유 카드다. 스크린샷과 비율이 달라 자르지 않고 렌더한다.
const FEATURES = [
  {
    src: "/landing/ability.png",
    alt: "선수 능력치 공유 카드 — 6각 레이더 차트와 dn.gg 워터마크",
    title: "6각 능력치",
    body: "선수마다 능력치 카드가 만들어지고 링크 하나로 공유됩니다.",
    variant: "card",
  },
  {
    src: "/landing/record.png",
    alt: "경기 기록 화면 — 선수별 득점·리바운드·어시스트를 터치로 기록하는 모습",
    title: "실시간 터치 기록",
    body: "농구 경기 중에 득점·리바운드·어시스트를 터치로 빠르게 기록합니다.",
    variant: "shot",
  },
  {
    src: "/landing/rankings.png",
    alt: "랭킹 화면 — 선수별 기록이 순위표로 정리된 모습",
    title: "자동 랭킹",
    body: "기록이 쌓이면 팀 랭킹이 저절로 정리됩니다.",
    variant: "shot",
  },
] as const;

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "DN.GG",
  url: "https://dngg.one/",
  applicationCategory: "SportsApplication",
  operatingSystem: "Web",
  inLanguage: "ko-KR",
  description:
    "동호회 농구 경기 기록과 선수별 통계, 랭킹, 6각 능력치를 관리하는 웹 앱",
  featureList: [
    "농구 경기 실시간 기록",
    "선수별 득점·리바운드·어시스트 통계",
    "동호회 선수 랭킹",
    "선수 6각 능력치 카드",
  ],
};

export default function LandingHero() {
  const router = useRouter();
  const confirm = useConfirm();
  const [isExploring, setIsExploring] = useState(false);

  // 무료로 시작하기: 가입 전에 계정 구조(그룹당 1계정)와 기록 권한(로그인 필요)을
  // 먼저 안내한다. 팀원마다 계정을 만들려는 오해를 막기 위해서다.
  // href는 JS 없이도 가입 화면으로 가도록 그대로 둔다.
  const handleStart = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    track("landing_cta_click");
    const ok = await confirm({
      title: "시작하기 전에 확인해 주세요",
      message:
        "• 계정은 팀·동호회(그룹)마다 하나만 만들면 됩니다.\n  팀원 각자가 가입할 필요는 없어요.\n• 경기 기록 입력은 로그인한 상태에서만 할 수 있습니다.\n  기록 조회와 랭킹은 로그인 없이도 볼 수 있어요.",
      confirmText: "회원가입하기",
      cancelText: "닫기",
    });
    if (ok) router.push("/settings#signup");
  };

  // 살펴보기: 경기 수가 가장 많은 그룹을 골라 랭킹 화면을 보여준다.
  // /group/all은 경기 수 내림차순으로 정렬되어 오므로 첫 번째 그룹이 그 그룹이다.
  const handleExplore = async () => {
    if (isExploring) return;
    setIsExploring(true);
    track("landing_explore_click");
    try {
      const store = useGroupStore.getState();
      if (store.groups.length === 0) await store.loadGroups();
      const topGroup = useGroupStore.getState().groups[0];
      if (!topGroup) return;
      useGroupStore.getState().setSelectedGroup(topGroup.id);
      router.push("/rankings");
    } finally {
      setIsExploring(false);
    }
  };

  return (
    <S.Container>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <S.Hero>
        <S.Title>동호회 농구 기록, 터치 몇 번이면 끝</S.Title>
        <S.Subtitle>
          경기 중 득점·리바운드·어시스트를 바로 기록하세요. 농구 스탯과 선수 랭킹,
          6각 능력치가 자동으로 만들어집니다.
        </S.Subtitle>
        <S.CtaGroup>
          <S.Cta href="/settings#signup" onClick={handleStart}>
            무료로 시작하기
          </S.Cta>
          <S.SecondaryCta
            type="button"
            onClick={handleExplore}
            disabled={isExploring}
          >
            살펴보기
          </S.SecondaryCta>
        </S.CtaGroup>
      </S.Hero>

      <S.FeatureList>
        {FEATURES.map((feature, index) => {
          const isCard = feature.variant === "card";
          const Image = isCard ? S.CardShot : S.Shot;
          return (
            <S.Feature key={feature.src}>
              {/* width/height를 실제 표시 박스와 같게 둬서 레이아웃 시프트를 막는다.
                  스크린샷은 aspect-ratio 8/5 박스라 800×500, 카드는 자연 비율이라 800×420.
                  첫 장은 화면 안에 들어오므로 eager로 받는다. */}
              <Image
                src={feature.src}
                alt={feature.alt}
                width={800}
                height={isCard ? 420 : 500}
                loading={index === 0 ? "eager" : "lazy"}
              />
              <S.Caption>
                <S.CaptionStrong>{feature.title}</S.CaptionStrong>
                {feature.body}
              </S.Caption>
            </S.Feature>
          );
        })}
      </S.FeatureList>
    </S.Container>
  );
}
