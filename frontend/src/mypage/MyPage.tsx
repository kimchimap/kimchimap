import "./mypage.css";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { Link, NavLink } from "react-router";
import {
  AccountControls,
  AccountDone,
  type AccountAction,
} from "../auth/AccountControls";
import { MemberGate } from "../auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { MemberInformationReportList } from "../feedback/MemberInformationReportPages";
import { Likes } from "../like/Likes";
import { Avatar } from "../profile/Avatar";
import { MemberReportList } from "../report/MemberReportPages";

const tabs = [
  { key: "likes", to: "/mypage", label: "좋아요" },
  { key: "reports", to: "/mypage/reports", label: "내 제보" },
  {
    key: "information-reports",
    to: "/mypage/information-reports",
    label: "내 신고",
  },
  { key: "account", to: "/mypage/account", label: "계정 관리" },
] as const;
export type MyPageTab = (typeof tabs)[number]["key"];

// 좋아요, 내 제보, 내 신고, 계정 관리를 한곳에 모은 화면이다.
export function MyPage({ tab }: { tab: MyPageTab }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const [done, setDone] = useState<AccountAction | null>(null);
  const current = tabs.find((item) => item.key === tab)!;
  if (done)
    return (
      <main id="main-content">
        <h1>마이페이지</h1>
        <AccountDone action={done} />
      </main>
    );
  return (
    <main id="main-content" className="mypage">
      <h1 className="sr-only">마이페이지 {current.label}</h1>
      <MemberGate signedOutTitle="로그인한 뒤 마이페이지를 볼 수 있어요">
        <div className="profile-row">
          <Avatar mediaId={session.member?.avatarMediaId} size={56} />
          <div>
            <strong>{session.member?.nickname ?? "닉네임 없음"}</strong>
            <Link to="/mypage/profile">프로필 수정</Link>
          </div>
        </div>
        <nav
          className="segments"
          aria-label="마이페이지 메뉴"
          style={
            {
              "--selected": tabs.indexOf(current),
              "--count": tabs.length,
            } as CSSProperties
          }
        >
          {tabs.map((item) => (
            <NavLink key={item.key} to={item.to} end>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <section aria-label={current.label}>
          {tab === "likes" && <Likes />}
          {tab === "reports" && <MemberReportList />}
          {tab === "information-reports" && <MemberInformationReportList />}
          {tab === "account" && <AccountControls onComplete={setDone} />}
        </section>
      </MemberGate>
    </main>
  );
}
