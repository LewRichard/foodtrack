import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n/index.ts";
import { useSession } from "../lib/cloud.ts";
import { loadConnections, sendMessage, useMyProfile, type Profile } from "../lib/community.ts";
import { timeAgo, todayKey } from "../lib/dates.ts";
import {
  CAPTION_MAX,
  cleanupMyExpiredMoments,
  deleteMoment,
  firstUnseen,
  loadMoments,
  markMomentSeen,
  momentActivity,
  MOMENT_EMOJIS,
  MOMENT_HOURS,
  myReactions,
  onMomentsChanged,
  photoBlob,
  postMoment,
  reactToMoment,
  takeMomentToOpen,
  type MomentEmoji,
  type MomentFood,
  type MomentGroup,
  type MomentViewer as Viewer,
} from "../lib/moments.ts";
import { haptic } from "../lib/motion.ts";
import { useAppState } from "../lib/store.ts";
import type { MealType } from "../lib/types.ts";
import { Icon } from "./Icon.tsx";
import { Avatar } from "./ProfileEditor.tsx";
import Sheet from "./Sheet.tsx";

// Meal moments: friends' food photos in a strip at the top of the feed, watched full screen like
// stories, with quick emoji reactions and replies that land in the chat. Gone after 48 hours.

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const DURATION = 6000; // ms each moment stays on screen
const nameOf = (p: { display_name: string; username: string }) => p.display_name || p.username;

// ---- The strip ------------------------------------------------------------------------------------------

export function MomentStrip({ me }: { me: Profile }) {
  const { t } = useI18n();
  const [groups, setGroups] = useState<MomentGroup[] | null>(null);
  const [watching, setWatching] = useState<number | null>(null);
  const [draft, setDraft] = useState<Blob | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    loadMoments().then(
      (list) => {
        setGroups(list);
        // Opened from a notification about a friend's new moment: show it straight away.
        const wanted = takeMomentToOpen();
        const i = wanted ? list.findIndex((g) => g.author.id === wanted) : -1;
        if (i >= 0) setWatching(i);
      },
      () => setGroups((g) => g ?? []), // not set up yet: just the "add" bubble
    );
  }, []);

  useEffect(() => {
    load();
    void cleanupMyExpiredMoments();
    const off = onMomentsChanged(load);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const mine = groups?.find((g) => g.mine);
  const friends = groups?.filter((g) => !g.mine) ?? [];
  const pick = () => picker.current?.click();

  return (
    <section className="mo-strip-wrap" aria-label={t("moments.title")}>
      <div className="mo-strip">
        <div className="mo-item">
          <button
            className={`mo-ring ${mine ? "mine" : "add"}`}
            onClick={() => (mine ? setWatching(groups!.indexOf(mine)) : pick())}
            aria-label={mine ? t("moments.watchMine") : t("moments.add")}
          >
            {mine ? <Avatar name={nameOf(me)} path={me.avatar_path} /> : <Icon name="camera" size={26} strokeWidth={2.4} />}
          </button>
          {mine && (
            <button className="mo-plus" onClick={pick} aria-label={t("moments.add")}>
              <Icon name="plus" size={14} strokeWidth={3.4} />
            </button>
          )}
          <span className="mo-name">{mine ? t("moments.you") : t("moments.addShort")}</span>
        </div>
        {friends.map((g) => (
          <div className="mo-item" key={g.author.id}>
            <button className={`mo-ring ${g.unseen ? "new" : "seen"}`} onClick={() => setWatching(groups!.indexOf(g))} aria-label={t("moments.watchOf", { name: nameOf(g.author) })}>
              <Avatar name={nameOf(g.author)} path={g.author.avatar_path} />
            </button>
            <span className="mo-name">{nameOf(g.author)}</span>
          </div>
        ))}
        {groups !== null && friends.length === 0 && (
          <button className="mo-hint" onClick={pick}>
            <b>{t("moments.hintTitle")}</b>
            <span>{t("moments.hintBody", { h: MOMENT_HOURS })}</span>
          </button>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) setDraft(file);
        }}
      />
      {draft && <MomentComposer photo={draft} onClose={() => setDraft(null)} />}
      {watching !== null && groups && groups[watching] && (
        <MomentViewer
          groups={groups}
          start={watching}
          onClose={() => {
            setWatching(null);
            load();
          }}
        />
      )}
    </section>
  );
}

// ---- Watching ---------------------------------------------------------------------------------------------

interface Burst {
  key: number;
  emoji: string;
  left: number;
}

export function MomentViewer({ groups: initial, start, onClose }: { groups: MomentGroup[]; start: number; onClose: () => void }) {
  const { t, locale, num } = useI18n();
  const [groups, setGroups] = useState(initial);
  const [gi, setGi] = useState(start);
  const [mi, setMi] = useState(() => firstUnseen(initial[start]));
  const [elapsed, setElapsed] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [holding, setHolding] = useState(false);
  const [typing, setTyping] = useState(false);
  const [sheet, setSheet] = useState<"activity" | "menu" | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState("");
  const [sent, setSent] = useState<Map<string, Set<string>>>(new Map());
  const [activity, setActivity] = useState<Map<string, Viewer[]>>(new Map());
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [drag, setDrag] = useState(0);
  const [hidden, setHidden] = useState(document.visibilityState !== "visible");
  const press = useRef<{ x: number; y: number; at: number; timer: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const group = groups[gi];
  const moment = group?.moments[mi];
  const mine = group?.mine ?? false;
  const ready = loaded || !moment?.imageUrl;
  const paused = holding || typing || sheet !== null || !ready || hidden || sending || drag > 0;

  const close = useCallback(() => onClose(), [onClose]);

  // Moving resets the timer in the same update, so a finished timer can't skip the next moment.
  const next = useCallback(() => {
    if (!group) return;
    setElapsed(0);
    if (mi < group.moments.length - 1) setMi(mi + 1);
    else if (gi < groups.length - 1) {
      setGi(gi + 1);
      setMi(firstUnseen(groups[gi + 1]));
    } else close();
  }, [group, mi, gi, groups, close]);

  const prev = useCallback(() => {
    setElapsed(0);
    if (mi > 0) setMi(mi - 1);
    else if (gi > 0) {
      setGi(gi - 1);
      setMi(0);
    }
  }, [mi, gi]);

  // A new moment on screen: start its timer, mark it seen, fetch what's needed.
  useEffect(() => {
    if (!moment) return;
    setElapsed(0);
    setLoaded(false);
    if (!mine && !moment.seen) {
      void markMomentSeen(moment.id);
      moment.seen = true;
    }
    if (mine && !activity.has(moment.id)) {
      momentActivity(moment.id).then(
        (list) => setActivity((a) => new Map(a).set(moment.id, list)),
        () => {},
      );
    }
    // Load the next photo in the background so it appears straight away.
    const upcoming = group.moments[mi + 1] ?? groups[gi + 1]?.moments[firstUnseen(groups[gi + 1])];
    if (upcoming?.imageUrl) new Image().src = upcoming.imageUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment?.id]);

  // Which emojis I've already sent.
  useEffect(() => {
    const ids = initial.filter((g) => !g.mine).flatMap((g) => g.moments.map((m) => m.id));
    myReactions(ids).then(setSent, () => {});
  }, [initial]);

  // The timer: runs while nothing pauses it.
  useEffect(() => {
    if (paused || !moment) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setElapsed((e) => e + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, moment]);

  useEffect(() => {
    if (elapsed >= DURATION) next();
  }, [elapsed, next]);

  useEffect(() => {
    const onVisible = () => setHidden(document.visibilityState !== "visible");
    const onKey = (e: KeyboardEvent) => {
      if (typing || sheet) return; // Escape then closes the sheet, not everything
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [typing, sheet, close, next, prev]);

  // Tap left/right to move, hold to pause, pull down to close.
  function down(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const timer = window.setTimeout(() => setHolding(true), 180);
    press.current = { x: e.clientX, y: e.clientY, at: Date.now(), timer };
  }
  function move(e: React.PointerEvent) {
    if (!press.current) return;
    const dy = e.clientY - press.current.y;
    if (dy > 8) {
      clearTimeout(press.current.timer);
      setDrag(dy);
    }
  }
  function up(e: React.PointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    const dy = e.clientY - p.y;
    setDrag(0);
    if (holding) return setHolding(false);
    if (dy > 90) return close();
    if (Math.abs(dy) > 20 || Math.abs(e.clientX - p.x) > 30) return; // a swipe, not a tap
    const width = stage.current?.clientWidth ?? window.innerWidth;
    const x = e.clientX - (stage.current?.getBoundingClientRect().left ?? 0);
    if (x < width * 0.3) prev();
    else next();
  }
  function cancel() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
    setHolding(false);
    setDrag(0);
  }

  function flash(text: string) {
    setToast(text);
    window.setTimeout(() => setToast((x) => (x === text ? "" : x)), 1800);
  }

  function react(emoji: MomentEmoji, e: React.MouseEvent) {
    if (!moment) return;
    haptic();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const key = Date.now() + Math.random();
    setBursts((b) => [...b, { key, emoji, left: rect.left + rect.width / 2 }]);
    window.setTimeout(() => setBursts((b) => b.filter((x) => x.key !== key)), 1300);
    const already = sent.get(moment.id)?.has(emoji);
    setSent((s) => new Map(s).set(moment.id, new Set([...(s.get(moment.id) ?? []), emoji])));
    if (already) return;
    reactToMoment(moment.id, emoji).then(
      () => flash(t("moments.reacted", { emoji, name: nameOf(group.author) })),
      (err) => flash(message(err)),
    );
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!moment || !reply.trim() || sending) return;
    setSending(true);
    try {
      // The photo goes along with the reply, so the chat shows what it's about.
      const photo = moment.imageUrl ? await photoBlob(moment.imageUrl).catch(() => undefined) : undefined;
      await sendMessage(group.author.id, reply.trim(), photo);
      setReply("");
      (document.activeElement as HTMLElement | null)?.blur();
      setTyping(false);
      haptic();
      flash(t("moments.replied", { name: nameOf(group.author) }));
    } catch (err) {
      flash(message(err));
    } finally {
      setSending(false);
    }
  }

  async function remove() {
    if (!moment) return;
    setSheet(null);
    try {
      await deleteMoment(moment);
    } catch (err) {
      return flash(message(err));
    }
    const rest = group.moments.filter((m) => m.id !== moment.id);
    if (rest.length) {
      setGroups(groups.map((g, i) => (i === gi ? { ...g, moments: rest } : g)));
      setMi(Math.min(mi, rest.length - 1));
    } else close();
  }

  if (!group || !moment) return null;
  const viewers = activity.get(moment.id);
  const hoursLeft = Math.max(1, Math.ceil((Date.parse(moment.expires_at) - Date.now()) / 3_600_000));
  const mySent = sent.get(moment.id);

  return createPortal(
    <div className="mo-viewer" role="dialog" aria-modal="true" aria-label={t("moments.of", { name: nameOf(group.author) })} style={drag ? { transform: `translateY(${drag}px)`, opacity: Math.max(0.4, 1 - drag / 500) } : undefined}>
      <div
        className="mo-stage"
        ref={stage}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        {moment.imageUrl && <img className="mo-bg" src={moment.imageUrl} alt="" aria-hidden="true" />}
        {moment.imageUrl ? (
          <img
            key={moment.id}
            className="mo-photo"
            src={moment.imageUrl}
            alt={moment.caption || moment.food?.title || t("moments.photoAlt", { name: nameOf(group.author) })}
            draggable={false}
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
          />
        ) : (
          <div className="mo-photo missing">
            <Icon name="image" size={40} />
          </div>
        )}
        {!ready && <div className="spinner mo-spinner" />}
        {(moment.food || moment.caption) && (
          <div className="mo-overlay">
            {moment.food && (
              <span className="mo-food">
                <Icon name="utensils" size={15} strokeWidth={2.6} /> {moment.food.title}
                {moment.food.kcal > 0 && <b>{num(moment.food.kcal)} kcal</b>}
              </span>
            )}
            {moment.caption && <p className="mo-caption">{moment.caption}</p>}
          </div>
        )}
      </div>

      <div className="mo-top">
        <div className="mo-bars" aria-hidden="true">
          {group.moments.map((m, i) => (
            <span key={m.id}>
              <i style={{ width: `${i < mi ? 100 : i > mi ? 0 : Math.min(100, (elapsed / DURATION) * 100)}%` }} />
            </span>
          ))}
        </div>
        <div className="mo-head">
          <Avatar name={nameOf(group.author)} path={group.author.avatar_path} size="sm" />
          <span className="mo-who">
            <b>{mine ? t("moments.you") : nameOf(group.author)}</b>
            <small>
              {timeAgo(Date.parse(moment.created_at), locale)}
              {mine && ` · ${t("moments.hoursLeft", { n: hoursLeft })}`}
            </small>
          </span>
          {mine && (
            <button className="mo-icon" onClick={() => setSheet("menu")} aria-label={t("community.more")}>
              <Icon name="more" size={22} />
            </button>
          )}
          <button className="mo-icon" onClick={close} aria-label={t("common.close")}>
            <Icon name="x" size={24} strokeWidth={2.4} />
          </button>
        </div>
      </div>

      <div className="mo-foot">
        {mine ? (
          <button className="mo-seen" onClick={() => setSheet("activity")}>
            <Icon name="eye" size={18} strokeWidth={2.4} />
            {viewers === undefined ? t("moments.activity") : viewers.length ? t("moments.seenBy", { n: num(viewers.length) }) : t("moments.noViewers")}
            {viewers?.some((v) => v.emojis.length) && <span className="mo-seen-emojis">{[...new Set(viewers.flatMap((v) => v.emojis))].slice(0, 4).join("")}</span>}
          </button>
        ) : (
          <>
            <div className="mo-emojis" role="group" aria-label={t("moments.react")}>
              {MOMENT_EMOJIS.map((e) => (
                <button key={e} className={mySent?.has(e) ? "sent" : ""} onClick={(ev) => react(e, ev)} aria-label={t("moments.reactWith", { emoji: e })}>
                  {e}
                </button>
              ))}
            </div>
            <form className="mo-reply" onSubmit={sendReply}>
              <input
                value={reply}
                maxLength={500}
                placeholder={t("moments.replyTo", { name: nameOf(group.author) })}
                onChange={(e) => setReply(e.target.value)}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                enterKeyHint="send"
              />
              <button disabled={!reply.trim() || sending} aria-label={t("community.send")}>
                {sending ? <span className="spinner small" /> : <Icon name="send" size={18} strokeWidth={2.4} />}
              </button>
            </form>
          </>
        )}
      </div>

      {bursts.map((b) => (
        <span key={b.key} className="mo-burst" style={{ left: b.left }} aria-hidden="true">
          {b.emoji}
        </span>
      ))}
      {toast && (
        <div className="mo-toast" role="status">
          {toast}
        </div>
      )}

      {sheet === "activity" && (
        <Sheet title={t("moments.activityTitle")} onClose={() => setSheet(null)}>
          {viewers === undefined ? (
            <div className="spinner dark center-spinner" />
          ) : viewers.length === 0 ? (
            <p className="muted center">{t("moments.noViewersLong", { h: MOMENT_HOURS })}</p>
          ) : (
            <ul className="mo-viewers">
              {viewers.map((v) => (
                <li key={v.user_id}>
                  <Avatar name={nameOf(v)} path={v.avatar_path} />
                  <span className="person-name">
                    <strong>{nameOf(v)}</strong>
                    <span className="muted small">{timeAgo(Date.parse(v.seen_at), locale)}</span>
                  </span>
                  <span className="mo-viewer-emojis">{v.emojis.join("")}</span>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
      {sheet === "menu" && (
        <Sheet title={t("moments.yours")} onClose={() => setSheet(null)}>
          <div className="stack">
            <p className="muted small">{t("moments.deleteBody")}</p>
            <button className="btn danger" onClick={() => void remove()}>
              <Icon name="trash" size={16} /> {t("moments.delete")}
            </button>
          </div>
        </Sheet>
      )}
    </div>,
    document.body,
  );
}

// ---- Posting ----------------------------------------------------------------------------------------------

const MEAL_ORDER: MealType[] = ["breakfast", "lunch", "dinner", "snack"];

export function MomentComposer({ photo, food: initialFood = null, onClose }: { photo: Blob; food?: MomentFood | null; onClose: () => void }) {
  const { t, num } = useI18n();
  const session = useSession();
  const { profile } = useMyProfile(session?.user.id ?? null);
  const { entries } = useAppState();
  const [caption, setCaption] = useState("");
  const [food, setFood] = useState<MomentFood | null>(initialFood);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [friends, setFriends] = useState<number | null>(null);
  const url = useMemo(() => URL.createObjectURL(photo), [photo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useEffect(() => {
    if (!profile) return;
    loadConnections().then(
      (list) => setFriends(list.filter((c) => c.state === "friend").length),
      () => {},
    );
  }, [profile]);

  // Today's meals, to tag the photo with what it is.
  const options = useMemo(() => {
    const today = todayKey();
    const list: MomentFood[] = [];
    for (const meal of MEAL_ORDER) {
      const items = entries.filter((e) => e.date === today && e.meal === meal);
      if (!items.length) continue;
      list.push({ title: items.map((e) => e.name).join(", ").slice(0, 60), kcal: Math.round(items.reduce((s, e) => s + (e.calories || 0), 0)) });
    }
    if (initialFood && !list.some((f) => f.title === initialFood.title)) list.unshift(initialFood);
    return list.reverse();
  }, [entries, initialFood]);

  async function send() {
    setBusy(true);
    setError("");
    try {
      await postMoment({ photo, caption, food });
      haptic();
      setDone(true);
      window.setTimeout(onClose, 1300);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="mo-compose" role="dialog" aria-modal="true" aria-label={t("moments.newTitle")}>
      <header className="mo-compose-top">
        <button className="gl-back" onClick={onClose} aria-label={t("common.close")}>
          <Icon name="x" size={22} strokeWidth={2.6} />
        </button>
        <strong>{t("moments.newTitle")}</strong>
        <span style={{ width: 44 }} />
      </header>

      <div className="mo-compose-body">
        <div className="mo-compose-photo">
          <img src={url} alt="" />
          {food && (
            <span className="mo-food">
              <Icon name="utensils" size={15} strokeWidth={2.6} /> {food.title}
              {food.kcal > 0 && <b>{num(food.kcal)} kcal</b>}
            </span>
          )}
          {done && (
            <div className="mo-done">
              <span>
                <Icon name="check" size={40} strokeWidth={3.4} />
              </span>
              <b>{t("moments.sent")}</b>
            </div>
          )}
        </div>

        {session && profile === null ? (
          <p className="card small">{t("moments.needProfile")}</p>
        ) : (
          <>
            <input className="mo-caption-input" value={caption} maxLength={CAPTION_MAX} placeholder={t("moments.captionPlaceholder")} onChange={(e) => setCaption(e.target.value)} />
            {options.length > 0 && (
              <div className="stack tight">
                <span className="label">{t("moments.tagFood")}</span>
                <div className="mo-tags">
                  <button className={`chip-btn ${food === null ? "active" : ""}`} onClick={() => setFood(null)}>
                    {t("moments.noTag")}
                  </button>
                  {options.map((o) => (
                    <button key={o.title} className={`chip-btn ${food?.title === o.title ? "active" : ""}`} onClick={() => setFood(o)}>
                      {o.title} · {num(o.kcal)} kcal
                    </button>
                  ))}
                </div>
              </div>
            )}
            {friends === 0 && <p className="mo-nofriends small">{t("moments.noFriends")}</p>}
            {error && <p className="error small">{error}</p>}
          </>
        )}
      </div>

      <footer className="mo-compose-foot">
        <button className="btn primary big" disabled={busy || done || !profile} onClick={() => void send()}>
          {busy ? <span className="spinner small" /> : <Icon name="send" size={18} strokeWidth={2.6} />} {t("moments.send")}
        </button>
        <span className="muted tiny center">{t("moments.privacy", { h: MOMENT_HOURS })}</span>
      </footer>
    </div>,
    document.body,
  );
}

/** Opened right after a scan, with the meal's photo and what was in it. */
export default function MomentFromScan({ src, food, onClose }: { src: string; food: MomentFood | null; onClose: () => void }) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  useEffect(() => {
    photoBlob(src).then(setPhoto, onClose);
  }, [src, onClose]);
  return photo ? <MomentComposer photo={photo} food={food} onClose={onClose} /> : null;
}
