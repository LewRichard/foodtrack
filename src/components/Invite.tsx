import { useEffect, useState } from "react";
import { useI18n } from "../i18n/index.ts";
import { useSession } from "../lib/cloud.ts";
import {
  acceptInvite,
  clearPendingInvite,
  inviteOwner,
  inviteUrl,
  myInviteCode,
  pendingInvite,
  resetInviteCode,
  useMyProfile,
  type Profile,
} from "../lib/community.ts";
import { haptic } from "../lib/motion.ts";
import { Avatar } from "./Community.tsx";
import { Icon } from "./Icon.tsx";
import { Lew } from "./Lew.tsx";
import Sheet from "./Sheet.tsx";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** My invite link, to send to friends: whoever opens it becomes my friend straight away. */
export function InviteCard() {
  const { t } = useI18n();
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    myInviteCode().then(setCode, (e) => setError(message(e)));
  }, []);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(""), 2200);
    return () => clearTimeout(id);
  }, [note]);

  const url = code ? inviteUrl(code) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote(t("invite.copied"));
      haptic();
    } catch {
      setNote(url);
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "FoodTrack", text: t("invite.shareText"), url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    await copy();
  }

  async function reset() {
    setConfirmReset(false);
    try {
      setCode(await resetInviteCode());
      setNote(t("invite.resetDone"));
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <section className="card g-chunk invite-card game">
      <div className="invite-head">
        <Lew pose="wave" size={54} />
        <div>
          <strong>{t("invite.title")}</strong>
          <span className="muted small">{t("invite.body")}</span>
        </div>
      </div>
      {error ? (
        <p className="error small">{error}</p>
      ) : (
        <>
          <button className="invite-link" onClick={() => void copy()} disabled={!code} aria-label={t("invite.copy")}>
            <Icon name="send" size={16} strokeWidth={2.4} />
            <span>{code ? url.replace(/^https?:\/\//, "") : "…"}</span>
            <Icon name="layers" size={16} strokeWidth={2.4} />
          </button>
          <div className="row gap">
            <button className="btn" disabled={!code} onClick={() => void copy()}>
              {t("invite.copy")}
            </button>
            <button className="btn primary grow" disabled={!code} onClick={() => void share()}>
              <Icon name="send" size={16} /> {t("invite.share")}
            </button>
          </div>
          {note && (
            <p className="invite-note" role="status">
              <Icon name="check" size={14} strokeWidth={3} /> {note}
            </p>
          )}
          {confirmReset ? (
            <p className="small invite-reset">
              {t("invite.resetConfirm")}{" "}
              <button className="link" onClick={() => void reset()}>
                {t("invite.resetYes")}
              </button>{" "}
              <button className="link" onClick={() => setConfirmReset(false)}>
                {t("common.cancel")}
              </button>
            </p>
          ) : (
            <button className="link small invite-reset" onClick={() => setConfirmReset(true)}>
              {t("invite.reset")}
            </button>
          )}
        </>
      )}
    </section>
  );
}

type Outcome =
  | { kind: "loading" }
  | { kind: "needProfile"; owner: Profile }
  | { kind: "friends"; owner: Profile; already: boolean }
  | { kind: "self" }
  | { kind: "invalid" }
  | { kind: "error"; text: string };

/**
 * Finishes an invite link once the person is signed in: becomes friends with whoever sent it, or
 * asks for a Community profile first (the link is kept until then). Rendered once by App.
 */
export function InviteHost({ onOpenCommunity }: { onOpenCommunity: () => void }) {
  const { t } = useI18n();
  const session = useSession();
  const userId = session?.user.id ?? null;
  const { profile } = useMyProfile(userId);
  const [code, setCode] = useState<string | null>(() => pendingInvite());
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (!code || !userId || profile === undefined) return;
    let live = true;
    (async () => {
      setOutcome({ kind: "loading" });
      try {
        const owner = await inviteOwner(code);
        if (!live) return;
        if (!owner) {
          clearPendingInvite();
          setOutcome({ kind: "invalid" });
          return;
        }
        if (!profile) {
          setOutcome({ kind: "needProfile", owner });
          return; // keep the code until there's a profile
        }
        const result = await acceptInvite(code, owner.id);
        if (!live) return;
        clearPendingInvite();
        if (result === "self") setOutcome({ kind: "self" });
        else {
          if (result === "accepted") haptic("success");
          setOutcome({ kind: "friends", owner, already: result === "already" });
        }
      } catch (e) {
        if (live) setOutcome({ kind: "error", text: message(e) });
      }
    })();
    return () => {
      live = false;
    };
  }, [code, userId, profile]);

  if (!code || !outcome || outcome.kind === "loading") return null;

  const close = () => {
    if (outcome.kind !== "needProfile") setCode(null);
    setOutcome(null);
  };
  const dismissInvite = () => {
    clearPendingInvite();
    setCode(null);
    setOutcome(null);
  };

  return (
    <Sheet title={t("invite.sheetTitle")} onClose={outcome.kind === "needProfile" ? dismissInvite : close}>
      <div className="invite-result game">
        {outcome.kind === "friends" && (
          <>
            <div className="invite-pair">
              <Avatar name={outcome.owner.display_name || outcome.owner.username} path={outcome.owner.avatar_path} size="lg" />
              <span className="invite-heart">
                <Icon name="heart" size={22} strokeWidth={2.6} />
              </span>
              <Lew pose="cheer" size={80} />
            </div>
            <h2>{outcome.already ? t("invite.already", { name: outcome.owner.display_name || outcome.owner.username }) : t("invite.nowFriends", { name: outcome.owner.display_name || outcome.owner.username })}</h2>
            <p className="muted">{t("invite.nowFriendsBody")}</p>
            <div className="row gap">
              <button className="btn" onClick={close}>
                {t("invite.later")}
              </button>
              <button
                className="btn primary grow"
                onClick={() => {
                  close();
                  onOpenCommunity();
                }}
              >
                {t("invite.openCommunity")}
              </button>
            </div>
          </>
        )}
        {outcome.kind === "needProfile" && (
          <>
            <div className="invite-pair">
              <Avatar name={outcome.owner.display_name || outcome.owner.username} path={outcome.owner.avatar_path} size="lg" />
              <Lew pose="wave" size={80} />
            </div>
            <h2>{t("invite.invitedYou", { name: outcome.owner.display_name || outcome.owner.username })}</h2>
            <p className="muted">{t("invite.needProfile")}</p>
            <div className="row gap">
              <button className="btn" onClick={dismissInvite}>
                {t("invite.notNow")}
              </button>
              <button
                className="btn primary grow"
                onClick={() => {
                  setOutcome(null);
                  onOpenCommunity();
                }}
              >
                {t("invite.makeProfile")}
              </button>
            </div>
          </>
        )}
        {outcome.kind === "self" && (
          <>
            <Lew pose="think" size={90} />
            <p>{t("invite.self")}</p>
            <button className="btn primary" onClick={close}>
              {t("invite.ok")}
            </button>
          </>
        )}
        {outcome.kind === "invalid" && (
          <>
            <Lew pose="think" size={90} />
            <p>{t("invite.invalid")}</p>
            <button className="btn primary" onClick={close}>
              {t("invite.ok")}
            </button>
          </>
        )}
        {outcome.kind === "error" && (
          <>
            <p className="error">{outcome.text}</p>
            <button className="btn primary" onClick={dismissInvite}>
              {t("common.close")}
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** "An invited you" on the front page for people who open an invite link before signing up. */
export function InviteBanner() {
  const { t } = useI18n();
  const [owner, setOwner] = useState<Profile | null>(null);
  useEffect(() => {
    const code = pendingInvite();
    if (code) inviteOwner(code).then(setOwner, () => {});
  }, []);
  if (!owner) return null;
  const name = owner.display_name || owner.username;
  return (
    <div className="invite-banner game">
      <Avatar name={name} path={owner.avatar_path} size="md" />
      <span>
        <b>{t("invite.bannerTitle", { name })}</b>
        <small>{t("invite.bannerBody")}</small>
      </span>
    </div>
  );
}
