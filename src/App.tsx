import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import Goals from "./components/Goals.tsx";
import History from "./components/History.tsx";
import Profile from "./components/Profile.tsx";
import Scan from "./components/Scan.tsx";
import Today, { ScanIcon } from "./components/Today.tsx";
import { useI18n, type MessageKey } from "./i18n/index.ts";
import { cloudEnabled, useAuthState, usePasswordRecovery, useSession } from "./lib/cloud.ts";
import { useSyncStatus } from "./lib/sync.ts";
import AuthScreen from "./components/AuthScreen.tsx";
import { BadgeCelebration } from "./components/Achievements.tsx";
import Onboarding from "./components/Onboarding.tsx";
import Guide from "./components/Guide.tsx";
import { CelebrationHost, LewPet } from "./components/Game.tsx";
import { shareFoodFrom } from "../shared/sharedFood.ts";
import { foodOf } from "./lib/store.ts";
import type { LogEntry } from "./lib/types.ts";

const ShareFoodSheet = lazy(() => import("./components/ShareFood.tsx"));
const MomentFromScan = lazy(() => import("./components/Moments.tsx"));
import { refreshAlerts, useCommunityAlerts, useStreakPublisher } from "./lib/community.ts";
import { useHealthSync } from "./lib/health.ts";
import { usePlanLoader } from "./lib/plan.ts";
import { PaywallHost } from "./components/Premium.tsx";
import { todayKey } from "./lib/dates.ts";
import { useAppState } from "./lib/store.ts";
import { watchTheme } from "./lib/theme.ts";
import { applyMotion, haptic, setMotionOn, useReducedMotion } from "./lib/motion.ts";
import Decor from "./components/Decor.tsx";
import { isNative } from "./lib/native.ts";
import { rememberedEmail } from "./components/Account.tsx";
import { pendingInvite } from "./lib/community.ts";

type Tab = "today" | "history" | "scan" | "community" | "goals" | "profile" | "coach" | "plan" | "pet";

// Loaded when first opened, so the rest of the app starts faster.
const Community = lazy(() => import("./components/Community.tsx"));
const InviteHost = lazy(() => import("./components/Invite.tsx").then((m) => ({ default: m.InviteHost })));
const Coach = lazy(() => import("./components/Coach.tsx"));
const MealPlan = lazy(() => import("./components/MealPlan.tsx"));
const Landing = lazy(() => import("./components/Landing.tsx"));

const ENTRY_KEY = "foodtrack:entry";

/**
 * Signed-out visitors on the website see the front page first. Not in the iPhone app or the
 * installed web app, not when coming back from a sign-in link, and not for someone who has
 * signed in on this device before (they get the sign-in form).
 */
function initialEntry(): "landing" | "signin" | "signup" {
  try {
    const saved = sessionStorage.getItem(ENTRY_KEY);
    if (saved === "signin" || saved === "signup") return saved;
  } catch {
    // storage blocked
  }
  const url = new URL(window.location.href);
  const returning = url.searchParams.has("code") || url.searchParams.has("error") || /access_token|type=recovery|error=/.test(url.hash);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (isNative || installed || returning || rememberedEmail()) return "signin";
  return "landing";
}

// Goals is opened from Profile, so the bar has room for Community.
const TABS: { id: Exclude<Tab, "scan" | "goals">; label: MessageKey; icon: string }[] = [
  { id: "today", label: "tab.diary", icon: "M4 6h16M4 12h16M4 18h10" },
  { id: "history", label: "tab.trends", icon: "M6 20V11M12 20V5M18 20v-8" },
  {
    id: "community",
    label: "tab.community",
    icon: "M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.2a3.5 3.5 0 0 1 0 6.6M18.5 14a6.5 6.5 0 0 1 3 6",
  },
  { id: "profile", label: "tab.profile", icon: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0" },
];

const TAB_IDS: Tab[] = ["today", "history", "scan", "community", "goals", "profile", "coach", "plan"];

/** A notification can open the app on a given tab, e.g. /?tab=scan. */
function tabFromUrl(): Tab {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab") as Tab | null;
  if (tab && TAB_IDS.includes(tab)) {
    // A Community notification also says which part to open (chats, friends).
    const section = params.get("section");
    if (tab === "community" && section) {
      try {
        sessionStorage.setItem("foodtrack:communitySection", section);
        const moment = params.get("moment"); // a friend's new meal moment
        if (moment && /^[0-9a-f-]{36}$/i.test(moment)) sessionStorage.setItem("foodtrack:openMoment", moment);
      } catch {
        // storage unavailable: opens on the feed
      }
    }
    window.history.replaceState(null, "", window.location.pathname);
    return tab;
  }
  return "today";
}

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromUrl);
  const [sharing, setSharing] = useState<LogEntry[] | null>(null);
  const [moment, setMoment] = useState<{ src: string; food: { title: string; kcal: number } } | null>(null);
  const closeMoment = useCallback(() => setMoment(null), []);
  const { t, lang } = useI18n();

  const appState = useAppState();
  const { theme } = appState;
  const auth = useAuthState();
  const recovering = usePasswordRecovery();
  const syncStatus = useSyncStatus();
  const [entry, setEntry] = useState<"landing" | "signin" | "signup">(initialEntry);
  const leaveLanding = (mode: "signin" | "signup") => {
    try {
      sessionStorage.setItem(ENTRY_KEY, mode);
    } catch {
      // storage blocked: fine, this visit still goes to the form
    }
    setEntry(mode);
    window.scrollTo(0, 0);
  };
  const session = useSession();
  const alerts = useCommunityAlerts(session?.user.id ?? null);
  const badge = alerts.messages + alerts.requests;
  useEffect(() => watchTheme(theme), [theme]);
  const reducedMotion = useReducedMotion();
  const motionOn = appState.motion && !reducedMotion;
  setMotionOn(motionOn);
  useEffect(() => applyMotion(motionOn), [motionOn]);
  // A light tap of feedback for buttons that do something (phones that support it).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.(".btn.primary, .g-btn, .tab, .tab-scan, .plus-btn, .pet-act, .j-node, .cam-shutter, .gl-pm");
      if (el && !(el as HTMLButtonElement).disabled) haptic();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  useHealthSync();
  usePlanLoader(cloudEnabled ? (session?.user.id ?? null) : null);
  useStreakPublisher(cloudEnabled ? (session?.user.id ?? null) : null);

  // Screen readers and the browser's own UI (e.g. translation offers) follow the page language.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // A Community notification arrived while the app was open: refresh the badge instead of a banner.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === "community-activity") refreshAlerts();
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  // Tapping a reminder in the iPhone app asks to open a tab.
  useEffect(() => {
    const open = (e: Event) => {
      const next = (e as CustomEvent<string>).detail as Tab;
      if (TAB_IDS.includes(next)) setTab(next);
    };
    window.addEventListener("foodtrack:navigate", open);
    return () => window.removeEventListener("foodtrack:navigate", open);
  }, []);
  const [date, setDate] = useState(todayKey());

  const navButton = (item: (typeof TABS)[number]) => (
    <button
      key={item.id}
      className={`tab ${tab === item.id || (item.id === "profile" && tab === "goals") ? "active" : ""}`}
      onClick={() => setTab(item.id)}
      aria-current={tab === item.id ? "page" : undefined}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={item.icon} />
      </svg>
      <span>{t(item.label)}</span>
      {item.id === "community" && badge > 0 && <span className="tab-badge">{badge > 99 ? "99+" : badge}</span>}
    </button>
  );

  // Accounts are set up: sign in first, then (for new accounts) a few welcome questions.
  if (cloudEnabled) {
    if (auth === "checking") return <Splash />;
    if (auth === "signedOut" && !recovering && entry === "landing") {
      return <Suspense fallback={<Splash />}><Landing onStart={() => leaveLanding("signup")} onSignIn={() => leaveLanding("signin")} /></Suspense>;
    }
    if (auth === "signedOut" || recovering) return <AuthScreen initialMode={entry === "landing" ? undefined : entry} onHome={isNative ? undefined : () => {
      try {
        sessionStorage.removeItem(ENTRY_KEY);
      } catch {
        // storage blocked
      }
      setEntry("landing");
    }} />;
    if (!appState.profile && !appState.onboardingSkipped) {
      // Wait for the first sync, so people who already answered on another device skip the questions.
      const synced = appState.sync.lastSyncedAt !== null || syncStatus.kind === "error" || syncStatus.kind === "offline";
      return synced ? <Onboarding /> : <Splash />;
    }
  }

  return (
    <div className="app">
      <BadgeCelebration />
      {cloudEnabled && pendingInvite() && (
        <Suspense fallback={null}>
          <InviteHost onOpenCommunity={() => setTab("community")} />
        </Suspense>
      )}
      {motionOn && tab === "today" && <Decor />}
      <main className="content" key={tab}>
        {tab === "today" && (
          <Today
            date={date}
            onDateChange={setDate}
            onScan={() => setTab("scan")}
            onOpenProfile={() => setTab("profile")}
            onSeeAll={() => setTab("history")}
            onOpenCoach={() => setTab("coach")}
            onOpenPlan={() => setTab("plan")}
            onOpenPet={() => setTab("pet")}
          />
        )}
        {tab === "scan" && (
          <Scan
            date={date}
            onLogged={() => setTab("today")}
            onCancel={() => setTab("today")}
            onSignIn={() => setTab("profile")}
          />
        )}
        {tab === "history" && (
          <History
            onPickDate={(d) => {
              setDate(d);
              setTab("today");
            }}
          />
        )}
        {tab === "community" && (
          <Suspense fallback={<div className="page center-page"><div className="spinner dark" /></div>}>
            <Community onSignIn={() => setTab("profile")} alerts={alerts} />
          </Suspense>
        )}
        {tab === "goals" && <Goals onBack={() => setTab("profile")} />}
        {tab === "coach" && (
          <Suspense fallback={<div className="page center-page"><div className="spinner dark" /></div>}>
            <Coach onBack={() => setTab("today")} onSignIn={() => setTab("profile")} />
          </Suspense>
        )}
        {tab === "plan" && (
          <Suspense fallback={<div className="page center-page"><div className="spinner dark" /></div>}>
            <MealPlan onBack={() => setTab("today")} onSignIn={() => setTab("profile")} />
          </Suspense>
        )}
        {tab === "profile" && <Profile onEditGoals={() => setTab("goals")} />}
        {tab === "pet" && <LewPet onBack={() => setTab("today")} onScan={() => setTab("scan")} onCoach={() => setTab("coach")} />}
      </main>
      <PaywallHost />
      {appState.guidePending && <Guide onScan={() => setTab("scan")} />}
      {!appState.guidePending && (
        <CelebrationHost
          onShare={cloudEnabled ? setSharing : undefined}
          onMoment={
            cloudEnabled && session
              ? (src, items) =>
                  setMoment({ src, food: { title: items.map((e) => e.name).join(", ").slice(0, 60), kcal: Math.round(items.reduce((s, e) => s + (e.calories || 0), 0)) } })
              : undefined
          }
        />
      )}
      {moment && (
        <Suspense fallback={null}>
          <MomentFromScan src={moment.src} food={moment.food} onClose={closeMoment} />
        </Suspense>
      )}
      {sharing && (
        <Suspense fallback={null}>
          <ShareFoodSheet
            food={shareFoodFrom(sharing.map((e) => e.name).join(", ").slice(0, 80), sharing.map(foodOf), sharing.find((e) => e.photo)?.photo)}
            onClose={() => setSharing(null)}
          />
        </Suspense>
      )}
      <nav className="tabbar" aria-label="Main">
        {TABS.slice(0, 2).map(navButton)}
        <button
          className={`tab-scan ${tab === "scan" ? "active" : ""}`}
          onClick={() => setTab("scan")}
          aria-label={t("tab.scan")}
          aria-current={tab === "scan" ? "page" : undefined}
        >
          <ScanIcon />
        </button>
        {TABS.slice(2).map(navButton)}
      </nav>
    </div>
  );
}

function Splash() {
  return (
    <div className="splash" aria-busy="true">
      <img src="/icon.svg" alt="FoodTrack" className="auth-logo" />
      <div className="spinner dark small-spinner" />
    </div>
  );
}
