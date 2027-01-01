import { t } from "../i18n/index.ts";
import { photoForUpload } from "./image.ts";
import { CommunityError, db, fail, me, notify } from "./community.ts";

// Meal moments: a photo of what I'm eating, seen by my friends for 48 hours, with quick emoji
// reactions. Who can see or react is enforced by the database (supabase/moments.sql).

export const MOMENT_EMOJIS = ["😋", "❤️", "🔥", "👏", "💪", "😮"] as const;
export type MomentEmoji = (typeof MOMENT_EMOJIS)[number];
export const CAPTION_MAX = 120;
export const MOMENT_HOURS = 48;
const BUCKET = "moments";

export interface MomentFood {
  title: string;
  kcal: number;
}

export interface Moment {
  id: string;
  author: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  image_path: string;
  caption: string;
  food: MomentFood | null;
  created_at: string;
  expires_at: string;
  seen: boolean;
  imageUrl: string | null;
}

/** One person's moments, oldest first, as shown in the strip. */
export interface MomentGroup {
  author: { id: string; username: string; display_name: string; avatar_path: string | null };
  moments: Moment[];
  /** Whether any of them is new to me (never true for my own). */
  unseen: boolean;
  mine: boolean;
}

/** A food tag cleaned up for storing or showing (anything odd is dropped). */
export function cleanMomentFood(value: unknown): MomentFood | null {
  if (!value || typeof value !== "object") return null;
  const { title, kcal } = value as Record<string, unknown>;
  if (typeof title !== "string" || !title.trim()) return null;
  const k = Number(kcal);
  return { title: title.trim().slice(0, 60), kcal: Number.isFinite(k) ? Math.min(20000, Math.max(0, Math.round(k))) : 0 };
}

/**
 * Groups moments by person: mine first, then friends with something new (most recent first),
 * then friends I've seen everything of (most recent first).
 */
export function groupMoments(rows: Moment[], myId: string): MomentGroup[] {
  const byAuthor = new Map<string, MomentGroup>();
  for (const m of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    let g = byAuthor.get(m.author);
    if (!g) {
      g = { author: { id: m.author, username: m.username, display_name: m.display_name, avatar_path: m.avatar_path }, moments: [], unseen: false, mine: m.author === myId };
      byAuthor.set(m.author, g);
    }
    g.moments.push(m);
    if (!g.mine && !m.seen) g.unseen = true;
  }
  const latest = (g: MomentGroup) => g.moments[g.moments.length - 1].created_at;
  return [...byAuthor.values()].sort((a, b) => {
    if (a.mine !== b.mine) return a.mine ? -1 : 1;
    if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
    return latest(b).localeCompare(latest(a));
  });
}

/** Where to start watching someone's moments: the first one I haven't seen (or the first). */
export function firstUnseen(group: MomentGroup): number {
  const i = group.mine ? -1 : group.moments.findIndex((m) => !m.seen);
  return i < 0 ? 0 : i;
}

const urls = new Map<string, { url: string; until: number }>();

async function signedUrls(paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const missing = [...new Set(paths)].filter((p) => (urls.get(p)?.until ?? 0) < now);
  if (missing.length) {
    const { data } = await (await db()).storage.from(BUCKET).createSignedUrls(missing, 60 * 60);
    for (const u of (data ?? []) as { path: string | null; signedUrl: string }[]) {
      if (u.path && u.signedUrl) urls.set(u.path, { url: u.signedUrl, until: now + 50 * 60 * 1000 });
    }
  }
  return new Map(paths.flatMap((p) => (urls.has(p) ? [[p, urls.get(p)!.url] as [string, string]] : [])));
}

/** Everything I can watch right now, grouped by person. */
export async function loadMoments(): Promise<MomentGroup[]> {
  const myId = await me();
  const { data, error } = await (await db()).rpc("moment_feed");
  fail(error);
  const rows = (data ?? []) as (Omit<Moment, "imageUrl" | "food"> & { food: unknown })[];
  const signed = await signedUrls(rows.map((r) => r.image_path));
  const moments: Moment[] = rows.map((r) => ({ ...r, caption: r.caption ?? "", food: cleanMomentFood(r.food), imageUrl: signed.get(r.image_path) ?? null }));
  return groupMoments(moments, myId);
}

// The strip refreshes when a moment is posted from elsewhere (e.g. right after a scan).
const listeners = new Set<() => void>();
export function onMomentsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

export async function postMoment(input: { photo: Blob; caption: string; food: MomentFood | null }): Promise<void> {
  const client = await db();
  const myId = await me();
  const photo = await photoForUpload(input.photo, 1080, 0.82);
  const path = `${myId}/${crypto.randomUUID()}.jpg`;
  const up = await client.storage.from(BUCKET).upload(path, photo, { contentType: "image/jpeg" });
  if (up.error) {
    if (/bucket/i.test(up.error.message)) throw new CommunityError(t("community.notSetUp"));
    throw new CommunityError(t("community.photoFailed", { error: up.error.message }));
  }
  const { data, error } = await client
    .from("moments")
    .insert({ image_path: path, caption: input.caption.trim().slice(0, CAPTION_MAX), food: cleanMomentFood(input.food) })
    .select("id")
    .single();
  if (error) await client.storage.from(BUCKET).remove([path]);
  fail(error);
  notify("moment_new", (data as { id: string }).id); // tells my friends
  urls.set(path, { url: URL.createObjectURL(photo), until: Infinity });
  changed();
}

export async function deleteMoment(m: Pick<Moment, "id" | "image_path">): Promise<void> {
  const client = await db();
  const { error } = await client.from("moments").delete().eq("id", m.id);
  fail(error);
  await client.storage.from(BUCKET).remove([m.image_path]);
  changed();
}

/** Best effort: marks a friend's moment as seen. */
export async function markMomentSeen(id: string): Promise<void> {
  try {
    await (await db()).from("moment_views").insert({ moment_id: id });
  } catch {
    // already seen, or offline: nothing to do
  }
}

export async function reactToMoment(id: string, emoji: MomentEmoji): Promise<void> {
  const { error } = await (await db()).from("moment_reactions").insert({ moment_id: id, emoji });
  if (error?.code === "23505") return; // already sent this one
  fail(error);
  notify("moment_reaction", id);
}

/** The emojis I've already sent to these moments. */
export async function myReactions(ids: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  if (!ids.length) return out;
  const { data } = await (await db()).from("moment_reactions").select("moment_id, emoji").eq("user_id", await me()).in("moment_id", ids);
  for (const r of (data ?? []) as { moment_id: string; emoji: string }[]) {
    if (!out.has(r.moment_id)) out.set(r.moment_id, new Set());
    out.get(r.moment_id)!.add(r.emoji);
  }
  return out;
}

export interface MomentViewer {
  user_id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  seen_at: string;
  emojis: string[];
}

/** Who saw my moment and how they reacted. */
export async function momentActivity(id: string): Promise<MomentViewer[]> {
  const { data, error } = await (await db()).rpc("moment_activity", { moment: id });
  fail(error);
  return (data ?? []) as MomentViewer[];
}

/** Best effort: removes my own expired moments and their photos (the server also does this). */
export async function cleanupMyExpiredMoments(): Promise<void> {
  try {
    const client = await db();
    const { data } = await client.from("moments").select("id, image_path").eq("author", await me()).lt("expires_at", new Date().toISOString());
    const rows = (data ?? []) as { id: string; image_path: string }[];
    if (!rows.length) return;
    await client.storage.from(BUCKET).remove(rows.map((r) => r.image_path));
    await client.from("moments").delete().in("id", rows.map((r) => r.id));
  } catch {
    // try again next time
  }
}

// A notification about a friend's new moment opens the app on it.
export const OPEN_MOMENT_KEY = "foodtrack:openMoment";

/** The friend whose moments a notification asked to open (read once). */
export function takeMomentToOpen(): string | null {
  try {
    const id = sessionStorage.getItem(OPEN_MOMENT_KEY);
    sessionStorage.removeItem(OPEN_MOMENT_KEY);
    return id;
  } catch {
    return null;
  }
}

/** A photo as a Blob, from a data: URL or a regular URL. */
export async function photoBlob(src: string): Promise<Blob> {
  return (await fetch(src)).blob();
}
