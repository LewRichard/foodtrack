// Push notifications for the Community tab: new messages, friend requests, comments and likes.
//
// After doing something (sending a message, commenting…) the app calls POST /api/community/notify
// with what it did. We never trust that report: the event is looked up in the database with the
// service key, and we only notify when it really exists, was done by the caller just now, and the
// other person wants notifications and hasn't blocked them.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isLang, type Lang } from "../shared/languages.ts";
import { cleanSharedFood } from "../shared/sharedFood.ts";
import type { PushMessage, PushSubscriptionRow } from "./push.ts";

export const NOTIFY_KINDS = ["message", "comment", "like", "friend_request", "friend_accept", "friend_invite", "moment_reaction", "moment_new"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

export function isNotifyKind(value: unknown): value is NotifyKind {
  return typeof value === "string" && (NOTIFY_KINDS as readonly string[]).includes(value);
}

interface ProfileRow {
  username: string;
  display_name: string;
  notify: boolean;
  language: string | null;
}

export interface CommunityDeps {
  message(id: string): Promise<{ sender: string; recipient: string; body: string; created_at: string; image_path?: string | null; food?: unknown } | null>;
  comment(id: string): Promise<{ author: string; body: string; created_at: string; post_author: string } | null>;
  like(postId: string, userId: string): Promise<{ created_at: string; post_author: string } | null>;
  friendship(requester: string, addressee: string): Promise<{ status: string; created_at: string } | null>;
  profile(id: string): Promise<ProfileRow | null>;
  blocked(a: string, b: string): Promise<boolean>;
  /** My latest reaction to a moment, with the moment's author. */
  momentReaction(momentId: string, userId: string): Promise<{ emoji: string; created_at: string; author: string } | null>;
  moment(id: string): Promise<{ author: string; caption: string; food: unknown; created_at: string } | null>;
  /** Ids of everyone who is friends with this person. */
  friendsOf(userId: string): Promise<string[]>;
}

// ---- Texts ------------------------------------------------------------------------------------------

type Texts = {
  message: string; // title is the sender's name; body is the message
  comment: string;
  like: string;
  friend_request: string;
  friend_accept: string;
  friend_invite: string; // someone became your friend through your invite link
  moment_reaction: string; // {emoji} is the reaction
};

const TEXTS: Record<Lang, Texts> = {
  en: { message: "💬 {name}", comment: "💬 {name} commented on your post", like: "❤️ {name} liked your post", friend_request: "👋 {name} wants to be your friend", friend_accept: "🤝 {name} accepted your friend request", friend_invite: "🤝 {name} joined you as a friend through your link", moment_reaction: "{emoji} {name} reacted to your meal moment" },
  vi: { message: "💬 {name}", comment: "💬 {name} đã bình luận bài viết của bạn", like: "❤️ {name} đã thích bài viết của bạn", friend_request: "👋 {name} muốn kết bạn với bạn", friend_accept: "🤝 {name} đã chấp nhận lời mời kết bạn", friend_invite: "🤝 {name} đã kết bạn qua link mời của bạn", moment_reaction: "{emoji} {name} đã thả cảm xúc khoảnh khắc bữa ăn của bạn" },
  es: { message: "💬 {name}", comment: "💬 {name} comentó tu publicación", like: "❤️ A {name} le gustó tu publicación", friend_request: "👋 {name} quiere ser tu amigo", friend_accept: "🤝 {name} aceptó tu solicitud de amistad", friend_invite: "🤝 {name} se unió como amigo con tu enlace", moment_reaction: "{emoji} {name} reaccionó a tu momento" },
  pt: { message: "💬 {name}", comment: "💬 {name} comentou sua publicação", like: "❤️ {name} curtiu sua publicação", friend_request: "👋 {name} quer ser seu amigo", friend_accept: "🤝 {name} aceitou sua solicitação de amizade", friend_invite: "🤝 {name} virou seu amigo pelo seu link", moment_reaction: "{emoji} {name} reagiu ao seu momento" },
  fr: { message: "💬 {name}", comment: "💬 {name} a commenté votre publication", like: "❤️ {name} a aimé votre publication", friend_request: "👋 {name} veut devenir votre ami", friend_accept: "🤝 {name} a accepté votre demande d'ami", friend_invite: "🤝 {name} est devenu votre ami grâce à votre lien", moment_reaction: "{emoji} {name} a réagi à votre moment" },
  de: { message: "💬 {name}", comment: "💬 {name} hat deinen Beitrag kommentiert", like: "❤️ {name} gefällt dein Beitrag", friend_request: "👋 {name} möchte mit dir befreundet sein", friend_accept: "🤝 {name} hat deine Freundschaftsanfrage angenommen", friend_invite: "🤝 {name} ist über deinen Link dein Freund geworden", moment_reaction: "{emoji} {name} hat auf deinen Moment reagiert" },
  zh: { message: "💬 {name}", comment: "💬 {name} 评论了你的动态", like: "❤️ {name} 赞了你的动态", friend_request: "👋 {name} 想加你为好友", friend_accept: "🤝 {name} 接受了你的好友请求", friend_invite: "🤝 {name} 通过你的邀请链接成为了你的好友", moment_reaction: "{emoji} {name} 回应了你的美食瞬间" },
  ja: { message: "💬 {name}さん", comment: "💬 {name}さんがあなたの投稿にコメントしました", like: "❤️ {name}さんがあなたの投稿にいいねしました", friend_request: "👋 {name}さんから友達リクエストが届きました", friend_accept: "🤝 {name}さんが友達リクエストを承認しました", friend_invite: "🤝 {name}さんが招待リンクから友達になりました", moment_reaction: "{emoji} {name}さんがあなたのごはんモーメントにリアクションしました" },
  ko: { message: "💬 {name}님", comment: "💬 {name}님이 회원님의 게시물에 댓글을 남겼어요", like: "❤️ {name}님이 회원님의 게시물을 좋아해요", friend_request: "👋 {name}님이 친구 요청을 보냈어요", friend_accept: "🤝 {name}님이 친구 요청을 수락했어요", friend_invite: "🤝 {name}님이 초대 링크로 친구가 되었어요", moment_reaction: "{emoji} {name}님이 회원님의 식사 모먼트에 반응했어요" },
};

const preview = (text: string, max = 120) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// ---- Deciding who to notify ---------------------------------------------------------------------------

const FRESH_MS = 10 * 60 * 1000; // only events from the last few minutes (no replaying old ones)

const PHOTO: Record<Lang, string> = {
  en: "📷 Sent a photo",
  vi: "📷 Đã gửi một ảnh",
  es: "📷 Envió una foto",
  pt: "📷 Enviou uma foto",
  fr: "📷 A envoyé une photo",
  de: "📷 Hat ein Foto gesendet",
  zh: "📷 发来一张照片",
  ja: "📷 写真を送信しました",
  ko: "📷 사진을 보냈어요",
};

const FOOD: Record<Lang, string> = {
  en: "🍽️ Shared: {title}",
  vi: "🍽️ Đã chia sẻ món: {title}",
  es: "🍽️ Compartió: {title}",
  pt: "🍽️ Compartilhou: {title}",
  fr: "🍽️ A partagé : {title}",
  de: "🍽️ Geteilt: {title}",
  zh: "🍽️ 分享了：{title}",
  ja: "🍽️ シェアしました：{title}",
  ko: "🍽️ 공유했어요: {title}",
};

export interface Notification {
  to: string;
  message: PushMessage;
}

/** Works out the notification for something `actor` just did, or null if there's nothing to send. */
export async function buildNotification(
  deps: CommunityDeps,
  actor: string,
  kind: NotifyKind,
  id: string,
  now = Date.now(),
): Promise<Notification | null> {
  const fresh = (iso: string) => now - Date.parse(iso) < FRESH_MS;
  let to: string;
  let body = "";
  let section = "feed";
  let photo = false; // a chat photo without text
  let foodTitle = ""; // a shared food without text
  let emoji = "";

  switch (kind) {
    case "message": {
      const m = await deps.message(id);
      if (!m || m.sender !== actor || !fresh(m.created_at)) return null;
      to = m.recipient;
      body = preview(m.body);
      photo = !m.body.trim() && Boolean(m.image_path);
      const shared = !m.body.trim() ? cleanSharedFood(m.food) : null;
      if (shared) foodTitle = shared.title;
      section = "chats";
      break;
    }
    case "comment": {
      const c = await deps.comment(id);
      if (!c || c.author !== actor || !fresh(c.created_at)) return null;
      to = c.post_author;
      body = preview(c.body);
      break;
    }
    case "like": {
      const l = await deps.like(id, actor);
      if (!l || !fresh(l.created_at)) return null;
      to = l.post_author;
      break;
    }
    case "friend_request": {
      const f = await deps.friendship(actor, id);
      if (!f || f.status !== "pending" || !fresh(f.created_at)) return null;
      to = id;
      section = "friends";
      break;
    }
    case "friend_accept": {
      const f = await deps.friendship(id, actor);
      if (!f || f.status !== "accepted") return null;
      to = id;
      section = "friends";
      break;
    }
    case "friend_invite": {
      // The link's owner (id) and the person who opened it (actor) are friends now, either way round.
      const f = (await deps.friendship(id, actor)) ?? (await deps.friendship(actor, id));
      if (!f || f.status !== "accepted") return null;
      to = id;
      section = "friends";
      break;
    }
    case "moment_new":
      return null; // goes to every friend: see buildMomentNotifications
    case "moment_reaction": {
      const r = await deps.momentReaction(id, actor);
      if (!r || !fresh(r.created_at)) return null;
      to = r.author;
      emoji = r.emoji;
      break;
    }
  }

  if (to === actor) return null; // liking or commenting on your own post
  const [recipient, sender] = await Promise.all([deps.profile(to), deps.profile(actor)]);
  if (!recipient || !sender || !recipient.notify) return null;
  if (await deps.blocked(actor, to)) return null;

  const lang = isLang(recipient.language) ? recipient.language : "en";
  const texts = TEXTS[lang];
  if (photo) body = PHOTO[lang];
  if (foodTitle) body = FOOD[lang].replace("{title}", preview(foodTitle));
  const name = sender.display_name || sender.username;
  const title = texts[kind].replace("{name}", name).replace("{emoji}", emoji);
  return {
    to,
    message: {
      title,
      body,
      url: `/?tab=community&section=${section}`,
      // One notification per conversation / post that updates, instead of a pile.
      tag: kind === "message" ? `chat-${actor}` : kind === "comment" || kind === "like" ? `post-${kind}-${id}` : kind === "moment_reaction" ? `moment-${id}` : `friend-${actor}`,
    },
  };
}

// ---- New meal moments (one notification for each friend) ----------------------------------------------

const MOMENT_NEW: Record<Lang, { title: string; body: string }> = {
  en: { title: "📸 {name} shared a meal moment", body: "Tap to see what they're eating" },
  vi: { title: "📸 {name} vừa chia sẻ khoảnh khắc bữa ăn", body: "Bấm để xem bạn ấy đang ăn gì" },
  es: { title: "📸 {name} compartió un momento de comida", body: "Toca para ver qué está comiendo" },
  pt: { title: "📸 {name} compartilhou um momento de refeição", body: "Toque para ver o que está comendo" },
  fr: { title: "📸 {name} a partagé un moment repas", body: "Touchez pour voir ce qu'il mange" },
  de: { title: "📸 {name} hat einen Essensmoment geteilt", body: "Tippe, um zu sehen, was es gibt" },
  zh: { title: "📸 {name} 分享了一个美食瞬间", body: "点开看看 TA 在吃什么" },
  ja: { title: "📸 {name}さんがごはんモーメントをシェアしました", body: "タップして何を食べているか見てみよう" },
  ko: { title: "📸 {name}님이 식사 모먼트를 공유했어요", body: "탭해서 무엇을 먹는지 확인해 보세요" },
};

/**
 * Works out the notifications for a moment `actor` just posted: one for each friend who wants
 * Community notifications, in their language. Empty when there's nothing to send.
 */
export async function buildMomentNotifications(deps: CommunityDeps, actor: string, id: string, now = Date.now()): Promise<Notification[]> {
  const m = await deps.moment(id);
  if (!m || m.author !== actor || now - Date.parse(m.created_at) >= FRESH_MS) return [];
  const sender = await deps.profile(actor);
  if (!sender) return [];
  const name = sender.display_name || sender.username;
  const food = m.food && typeof m.food === "object" ? (m.food as { title?: unknown; kcal?: unknown }) : null;
  const foodText = food && typeof food.title === "string" && food.title.trim() ? `🍽️ ${food.title.trim()}${Number(food.kcal) > 0 ? ` · ${Math.round(Number(food.kcal))} kcal` : ""}` : "";
  const out: Notification[] = [];
  for (const friend of await deps.friendsOf(actor)) {
    if (friend === actor) continue;
    const recipient = await deps.profile(friend);
    if (!recipient?.notify || (await deps.blocked(actor, friend))) continue;
    const lang = isLang(recipient.language) ? recipient.language : "en";
    const text = MOMENT_NEW[lang];
    out.push({
      to: friend,
      message: {
        title: text.title.replace("{name}", name),
        body: preview(m.caption.trim() || foodText || text.body),
        url: `/?tab=community&section=feed&moment=${actor}`,
        tag: `moments-${actor}`, // a newer moment from the same friend replaces the old notification
      },
    });
  }
  return out;
}

// ---- Supabase-backed deps -------------------------------------------------------------------------------

export function supabaseCommunityDeps(db: SupabaseClient): CommunityDeps {
  const one = async <T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T | null> => {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
  };
  return {
    message: (id) => one(db.from("messages").select("*").eq("id", id).maybeSingle()),
    async comment(id) {
      const row = await one<{ author: string; body: string; created_at: string; post: { author: string } | null }>(
        db.from("comments").select("author, body, created_at, post:posts!comments_post_id_fkey(author)").eq("id", id).maybeSingle() as never,
      );
      return row?.post ? { author: row.author, body: row.body, created_at: row.created_at, post_author: row.post.author } : null;
    },
    async like(postId, userId) {
      const row = await one<{ created_at: string; post: { author: string } | null }>(
        db.from("post_likes").select("created_at, post:posts!post_likes_post_id_fkey(author)").eq("post_id", postId).eq("user_id", userId).maybeSingle() as never,
      );
      return row?.post ? { created_at: row.created_at, post_author: row.post.author } : null;
    },
    friendship: (requester, addressee) =>
      one(db.from("friendships").select("status, created_at").eq("requester", requester).eq("addressee", addressee).maybeSingle()),
    profile: (id) => one(db.from("profiles").select("username, display_name, notify, language").eq("id", id).maybeSingle()),
    async momentReaction(momentId, userId) {
      const row = await one<{ emoji: string; created_at: string; moment: { author: string } | null }>(
        db
          .from("moment_reactions")
          .select("emoji, created_at, moment:moments!moment_reactions_moment_id_fkey(author)")
          .eq("moment_id", momentId)
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle() as never,
      );
      return row?.moment ? { emoji: row.emoji, created_at: row.created_at, author: row.moment.author } : null;
    },
    async moment(id) {
      const row = await one<{ author: string; caption: string | null; food: unknown; created_at: string }>(
        db.from("moments").select("author, caption, food, created_at").eq("id", id).maybeSingle() as never,
      );
      return row ? { ...row, caption: row.caption ?? "" } : null;
    },
    async friendsOf(userId) {
      const { data, error } = await db
        .from("friendships")
        .select("requester, addressee")
        .eq("status", "accepted")
        .or(`requester.eq.${userId},addressee.eq.${userId}`)
        .limit(1000);
      if (error) throw new Error(error.message);
      return ((data ?? []) as { requester: string; addressee: string }[]).map((f) => (f.requester === userId ? f.addressee : f.requester));
    },
    async blocked(a, b) {
      const { count, error } = await db
        .from("blocks")
        .select("blocker", { count: "exact", head: true })
        .or(`and(blocker.eq.${a},blocked.eq.${b}),and(blocker.eq.${b},blocked.eq.${a})`);
      if (error) throw new Error(error.message);
      return (count ?? 0) > 0;
    },
  };
}

/** Remembers what was already notified, so toggling a like on and off doesn't send it again. */
export class SentOnce {
  private seen = new Map<string, number>();
  constructor(private readonly ttlMs = 24 * 60 * 60 * 1000) {}
  first(key: string, now = Date.now()): boolean {
    if (this.seen.size > 50_000) {
      for (const [k, at] of this.seen) if (now - at > this.ttlMs) this.seen.delete(k);
    }
    const at = this.seen.get(key);
    if (at !== undefined && now - at < this.ttlMs) return false;
    this.seen.set(key, now);
    return true;
  }
}

export type { PushSubscriptionRow };
