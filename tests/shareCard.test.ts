import { describe, expect, it } from "vitest";
import { wrapLines } from "../src/lib/shareCard.ts";

const measure = (s: string) => s.length * 10;

describe("wrapLines", () => {
  it("breaks text into lines that fit", () => {
    expect(wrapLines(measure, "Bữa trưa tuyệt vời lắm luôn", 120, 3)).toEqual(["Bữa trưa", "tuyệt vời", "lắm luôn"]);
  });

  it("stops at the line limit with an ellipsis", () => {
    const lines = wrapLines(measure, "một hai ba bốn năm sáu bảy tám chín mười", 100, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith("…")).toBe(true);
    expect(measure(lines[1])).toBeLessThanOrEqual(100);
  });
});
