import { describe, expect, it } from "vitest";
import { cleanMomentFood, firstUnseen, groupMoments, type Moment } from "../src/lib/moments.ts";

const ME = "me";
const mo = (id: string, author: string, created_at: string, seen = false): Moment => ({
  id,
  author,
  username: author,
  display_name: author,
  avatar_path: null,
  image_path: `${author}/${id}.jpg`,
  caption: "",
  food: null,
  created_at,
  expires_at: "2099-01-01T00:00:00Z",
  seen: author === ME || seen,
  imageUrl: null,
});

describe("meal moments", () => {
  it("puts mine first, then friends with something new, newest first, then the rest", () => {
    const groups = groupMoments(
      [
        mo("a1", "an", "2026-12-31T08:00:00Z", true),
        mo("b1", "binh", "2026-12-31T07:00:00Z"),
        mo("c1", "chi", "2026-12-31T09:00:00Z"),
        mo("m1", ME, "2026-12-31T06:00:00Z"),
        mo("a2", "an", "2026-12-31T10:00:00Z", true),
        mo("b0", "binh", "2026-12-31T05:00:00Z", true),
      ],
      ME,
    );
    expect(groups.map((g) => g.author.id)).toEqual([ME, "chi", "binh", "an"]);
    expect(groups.map((g) => g.unseen)).toEqual([false, true, true, false]);
    // each person's moments oldest first, starting at the first new one
    expect(groups[2].moments.map((m) => m.id)).toEqual(["b0", "b1"]);
    expect(firstUnseen(groups[2])).toBe(1);
    expect(firstUnseen(groups[3])).toBe(0); // all seen: from the start
  });

  it("cleans food tags", () => {
    expect(cleanMomentFood({ title: "  Phở bò ", kcal: 452.6 })).toEqual({ title: "Phở bò", kcal: 453 });
    expect(cleanMomentFood({ title: "x".repeat(99), kcal: -5 })).toEqual({ title: "x".repeat(60), kcal: 0 });
    expect(cleanMomentFood({ title: "" })).toBeNull();
    expect(cleanMomentFood("phở")).toBeNull();
    expect(cleanMomentFood(null)).toBeNull();
  });
});
