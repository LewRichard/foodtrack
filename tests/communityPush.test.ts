import { describe, expect, it } from "vitest";
import { buildMomentNotifications, buildNotification, SentOnce, type CommunityDeps } from "../server/communityPush.ts";

const LEW = "11111111-1111-4111-8111-111111111111";
const AN = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-11-09T12:00:00Z");
const justNow = "2026-11-09T11:59:30Z";

function deps(overrides: Partial<CommunityDeps> = {}): CommunityDeps {
  return {
    message: async (id) => (id === "m1" ? { sender: AN, recipient: LEW, body: "Chào Lew 👋 mai đi ăn phở không?", created_at: justNow } : null),
    comment: async (id) => (id === "c1" ? { author: AN, body: "Ngon quá!", created_at: justNow, post_author: LEW } : null),
    like: async (postId, userId) => (postId === "p1" && userId === AN ? { created_at: justNow, post_author: LEW } : null),
    friendship: async (requester, addressee) =>
      requester === AN && addressee === LEW ? { status: "pending", created_at: justNow } : null,
    profile: async (id) =>
      id === LEW ? { username: "lew", display_name: "Lew", notify: true, language: "vi" } : { username: "an.nguyen", display_name: "An Nguyễn", notify: true, language: "en" },
    blocked: async () => false,
    momentReaction: async (momentId, userId) => (momentId === "mo1" && userId === AN ? { emoji: "😋", created_at: justNow, author: LEW } : null),
    moment: async (id) => (id === "mo2" ? { author: AN, caption: "", food: { title: "Phở bò", kcal: 450.4 }, created_at: justNow } : null),
    friendsOf: async () => [LEW],
    ...overrides,
  };
}

describe("community notifications", () => {
  it("tells every friend about a new moment, each in their language", async () => {
    const BINH = "33333333-3333-4333-8333-333333333333";
    const CHI = "44444444-4444-4444-8444-444444444444";
    const many = deps({
      friendsOf: async () => [LEW, BINH, CHI],
      profile: async (id) =>
        id === LEW
          ? { username: "lew", display_name: "Lew", notify: true, language: "vi" }
          : id === BINH
            ? { username: "binh", display_name: "Bình", notify: false, language: "vi" } // turned notifications off
            : { username: id === AN ? "an.nguyen" : "chi", display_name: id === AN ? "An Nguyễn" : "Chi", notify: true, language: "en" },
    });
    const notes = await buildMomentNotifications(many, AN, "mo2", NOW);
    expect(notes).toEqual([
      { to: LEW, message: { title: "📸 An Nguyễn vừa chia sẻ khoảnh khắc bữa ăn", body: "🍽️ Phở bò · 450 kcal", url: `/?tab=community&section=feed&moment=${AN}`, tag: `moments-${AN}` } },
      { to: CHI, message: { title: "📸 An Nguyễn shared a meal moment", body: "🍽️ Phở bò · 450 kcal", url: `/?tab=community&section=feed&moment=${AN}`, tag: `moments-${AN}` } },
    ]);
    // the caption wins over the food; someone else's moment, old ones and blocked friends get nothing
    const captioned = deps({ moment: async () => ({ author: AN, caption: "Phở sáng 🍜", food: null, created_at: justNow }) });
    expect((await buildMomentNotifications(captioned, AN, "mo2", NOW))[0].message.body).toBe("Phở sáng 🍜");
    expect(await buildMomentNotifications(deps(), LEW, "mo2", NOW)).toEqual([]);
    expect(await buildMomentNotifications(deps({ moment: async () => ({ author: AN, caption: "", food: null, created_at: "2026-11-09T10:00:00Z" }) }), AN, "mo2", NOW)).toEqual([]);
    expect(await buildMomentNotifications(deps({ blocked: async () => true }), AN, "mo2", NOW)).toEqual([]);
    const bare = deps({ moment: async () => ({ author: AN, caption: "", food: null, created_at: justNow }) });
    expect((await buildMomentNotifications(bare, AN, "mo2", NOW))[0].message.body).toBe("Bấm để xem bạn ấy đang ăn gì");
  });

  it("tells the author of a moment who reacted, and with what", async () => {
    const note = await buildNotification(deps(), AN, "moment_reaction", "mo1", NOW);
    expect(note?.to).toBe(LEW);
    expect(note?.message.title).toBe("😋 An Nguyễn đã thả cảm xúc khoảnh khắc bữa ăn của bạn");
    expect(note?.message.tag).toBe("moment-mo1");
    expect(await buildNotification(deps(), LEW, "moment_reaction", "mo1", NOW)).toBeNull(); // not my reaction
    const old = deps({ momentReaction: async () => ({ emoji: "🔥", created_at: "2026-11-09T10:00:00Z", author: LEW }) });
    expect(await buildNotification(old, AN, "moment_reaction", "mo1", NOW)).toBeNull();
  });

  it("names a shared food when a message carries one", async () => {
    const meal = deps({ message: async () => ({ sender: AN, recipient: LEW, body: "", food: { title: "Phở gà", items: [{ name: "Phở gà", calories: 520 }] }, created_at: justNow }) });
    expect((await buildNotification(meal, AN, "message", "m3", NOW))?.message.body).toBe("🍽️ Đã chia sẻ món: Phở gà");
  });

  it("says a photo was sent when a message has no text", async () => {
    const photo = deps({ message: async () => ({ sender: AN, recipient: LEW, body: "", image_path: `${AN}/x.jpg`, created_at: justNow }) });
    expect((await buildNotification(photo, AN, "message", "m2", NOW))?.message.body).toBe("📷 Đã gửi một ảnh");
  });

  it("notifies the recipient of a message, in their language", async () => {
    const note = await buildNotification(deps(), AN, "message", "m1", NOW);
    expect(note).toEqual({
      to: LEW,
      message: { title: "💬 An Nguyễn", body: "Chào Lew 👋 mai đi ăn phở không?", url: "/?tab=community&section=chats", tag: `chat-${AN}` },
    });
  });

  it("covers comments, likes, requests and accepted requests", async () => {
    expect((await buildNotification(deps(), AN, "comment", "c1", NOW))?.message.title).toBe("💬 An Nguyễn đã bình luận bài viết của bạn");
    expect((await buildNotification(deps(), AN, "like", "p1", NOW))?.message.title).toBe("❤️ An Nguyễn đã thích bài viết của bạn");
    expect((await buildNotification(deps(), AN, "friend_request", LEW, NOW))?.to).toBe(LEW);
    // Lew accepted An's request: An (English) is told
    const acceptedDeps = deps({ friendship: async (r, a) => (r === AN && a === LEW ? { status: "accepted", created_at: justNow } : null) });
    const accepted = await buildNotification(acceptedDeps, LEW, "friend_accept", AN, NOW);
    expect(accepted).toMatchObject({ to: AN, message: { title: "🤝 Lew accepted your friend request" } });
  });

  it("refuses events the caller didn't do", async () => {
    expect(await buildNotification(deps(), LEW, "message", "m1", NOW)).toBeNull(); // Lew isn't the sender
    expect(await buildNotification(deps(), LEW, "comment", "c1", NOW)).toBeNull();
    expect(await buildNotification(deps(), LEW, "like", "p1", NOW)).toBeNull();
    expect(await buildNotification(deps(), AN, "message", "nope", NOW)).toBeNull();
  });

  it("ignores old events (no replaying)", async () => {
    expect(await buildNotification(deps(), AN, "message", "m1", NOW + 60 * 60 * 1000)).toBeNull();
  });

  it("respects notification settings and blocks", async () => {
    const off = deps({ profile: async (id) => ({ username: id === LEW ? "lew" : "an", display_name: "", notify: id !== LEW, language: "en" }) });
    expect(await buildNotification(off, AN, "message", "m1", NOW)).toBeNull();
    expect(await buildNotification(deps({ blocked: async () => true }), AN, "message", "m1", NOW)).toBeNull();
  });

  it("doesn't notify people about their own activity", async () => {
    const own = deps({ like: async () => ({ created_at: justNow, post_author: AN }) });
    expect(await buildNotification(own, AN, "like", "p1", NOW)).toBeNull();
  });

  it("sends each event once (liking, unliking and liking again doesn't spam)", () => {
    const once = new SentOnce();
    expect(once.first("like:p1:an", NOW)).toBe(true);
    expect(once.first("like:p1:an", NOW + 1000)).toBe(false);
    expect(once.first("like:p1:an", NOW + 25 * 60 * 60 * 1000)).toBe(true);
  });
});
