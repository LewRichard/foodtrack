// Share cards: a 1080×1350 picture (fits Instagram and Facebook posts) with the FoodTrack logo,
// Bino and an achievement, drawn on a canvas in the person's own language. Made on the phone;
// nothing is uploaded.

export type CardKind = "meal" | "level" | "badge" | "challenges" | "streak" | "week";

export interface ShareCardData {
  kind: CardKind;
  headline: string; // big line, e.g. "Lunch, nicely done!"
  sub?: string; // smaller line under it
  stats?: { label: string; value: string; color: string }[]; // up to 4 chips
  photo?: string | null; // meal photo (data URL)
  list?: string[]; // ticked lines (challenges)
  badgeIcon?: string; // SVG markup of the badge icon
  bino: string; // SVG markup of Bino
  tagline: string; // footer line
}

export const CARD_W = 1080;
export const CARD_H = 1350;

const THEMES: Record<CardKind, { from: string; to: string; ink: string; accent: string }> = {
  meal: { from: "#fff6e8", to: "#ffe2c2", ink: "#2e2a3d", accent: "#ff8a1f" },
  level: { from: "#e9fbef", to: "#c4f0d3", ink: "#1d3b28", accent: "#2bb35a" },
  badge: { from: "#fff8dc", to: "#ffe9a0", ink: "#3d2e00", accent: "#e0a000" },
  challenges: { from: "#ffeef5", to: "#ffd3e4", ink: "#3d1426", accent: "#f43f7e" },
  streak: { from: "#fff1e6", to: "#ffd0ad", ink: "#3d1f0a", accent: "#ff7a1a" },
  week: { from: "#eaf7ff", to: "#c9ebfd", ink: "#0f2e40", accent: "#0ea5e9" },
};

// The styles Bino's SVG normally gets from the page, so it draws right on its own.
const BINO_STYLE =
  "<style>.lew-shadow{fill:rgba(23,21,19,.12)}.lew-stem{fill:none;stroke:#1f8f45;stroke-width:4;stroke-linecap:round}.lew-limb{fill:none;stroke:#2bb35a;stroke-width:10;stroke-linecap:round}.lew-mouth{fill:none;stroke:#171513;stroke-width:4;stroke-linecap:round}.lew-bubbles circle{fill:#d9d2c9}.lew-sparks path{fill:#f5b83d}</style>";

function svgUrl(svg: string): string {
  let s = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  s = s.replace(/(<svg[^>]*>)/, `$1${BINO_STYLE}`);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws a chunky card (with the darker ledge underneath, like the app). */
function chunk(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, ledge: string) {
  roundRect(ctx, x, y + 10, w, h, r);
  ctx.fillStyle = ledge;
  ctx.fill();
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Splits text into lines that fit `maxWidth`, at most `maxLines` (the last one ends with …). */
export function wrapLines(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(next) <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

const FONT = '"Baloo 2", system-ui, -apple-system, "Segoe UI", sans-serif';

/** Draws the card and returns it as a PNG. */
export async function drawShareCard(d: ShareCardData): Promise<Blob> {
  const theme = THEMES[d.kind];
  try {
    await Promise.all([document.fonts.load(`800 80px ${FONT}`, "Ăn ữ"), document.fonts.load(`600 40px ${FONT}`, "Ăn ữ")]);
  } catch {
    // system font it is
  }
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");

  // Background with soft circles
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, theme.from);
  bg.addColorStop(1, theme.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = "#ffffff";
  for (const [x, y, r] of [
    [980, 160, 220],
    [90, 1180, 260],
    [120, 330, 90],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Header: logo and name
  try {
    const logo = await loadImage("/icon.svg");
    ctx.drawImage(logo, 70, 64, 84, 84);
  } catch {
    // no logo
  }
  ctx.fillStyle = theme.ink;
  ctx.font = `800 52px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.fillText("FoodTrack", 172, 108);

  const bino = await loadImage(svgUrl(d.bino)).catch(() => null);
  let y = 210;

  if (d.kind === "meal" && d.photo) {
    // Photo card with Bino peeking from the corner
    const photo = await loadImage(d.photo).catch(() => null);
    chunk(ctx, 90, y, 900, 560, 48, "#ffffff", "rgba(0,0,0,0.12)");
    if (photo) {
      ctx.save();
      roundRect(ctx, 112, y + 22, 856, 516, 34);
      ctx.clip();
      const scale = Math.max(856 / photo.width, 516 / photo.height);
      const w = photo.width * scale;
      const h = photo.height * scale;
      ctx.drawImage(photo, 112 + (856 - w) / 2, y + 22 + (516 - h) / 2, w, h);
      ctx.restore();
    }
    if (bino) ctx.drawImage(bino, 820, y + 400, 210, 223);
    y += 600;
  } else if (d.kind === "badge" && d.badgeIcon) {
    // A medal with the badge icon, Bino cheering beside it
    ctx.beginPath();
    ctx.arc(CARD_W / 2 - 80, y + 250, 210, 0, Math.PI * 2);
    ctx.fillStyle = "#ffc43d";
    ctx.fill();
    ctx.lineWidth = 18;
    ctx.strokeStyle = "#e0a000";
    ctx.stroke();
    const icon = await loadImage(svgUrl(d.badgeIcon)).catch(() => null);
    if (icon) ctx.drawImage(icon, CARD_W / 2 - 80 - 120, y + 130, 240, 240);
    if (bino) ctx.drawImage(bino, 690, y + 260, 300, 318);
    y += 560;
  } else if (d.list?.length) {
    // Smaller Bino, to leave room for the list
    if (bino) ctx.drawImage(bino, CARD_W / 2 - 160, y, 320, 340);
    y += 360;
  } else {
    // Big Bino
    if (bino) ctx.drawImage(bino, CARD_W / 2 - 250, y, 500, 530);
    y += 560;
  }

  // Headline and sub line
  ctx.textAlign = "center";
  ctx.fillStyle = theme.ink;
  ctx.font = `800 84px ${FONT}`;
  const headLines = wrapLines((s) => ctx.measureText(s).width, d.headline, 940, 2);
  headLines.forEach((line, i) => ctx.fillText(line, CARD_W / 2, y + 50 + i * 88));
  y += 50 + headLines.length * 88;
  if (d.sub) {
    ctx.font = `600 40px ${FONT}`;
    ctx.fillStyle = theme.ink;
    ctx.globalAlpha = 0.7;
    const subLines = wrapLines((s) => ctx.measureText(s).width, d.sub, 900, d.photo ? 1 : 2);
    subLines.forEach((line, i) => ctx.fillText(line, CARD_W / 2, y + 10 + i * 48));
    ctx.globalAlpha = 1;
    y += 10 + subLines.length * 48;
  }

  // Ticked list (challenges)
  if (d.list?.length) {
    y += 20;
    ctx.textAlign = "left";
    for (const item of d.list.slice(0, 3)) {
      chunk(ctx, 130, y, 820, 84, 26, "#ffffff", "rgba(0,0,0,0.1)");
      ctx.beginPath();
      ctx.arc(184, y + 42, 24, 0, Math.PI * 2);
      ctx.fillStyle = "#2bb35a";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(172, y + 43);
      ctx.lineTo(181, y + 52);
      ctx.lineTo(198, y + 33);
      ctx.stroke();
      ctx.fillStyle = theme.ink;
      ctx.font = `700 36px ${FONT}`;
      const text = wrapLines((s) => ctx.measureText(s).width, item, 700, 1)[0];
      ctx.fillText(text, 228, y + 44);
      y += 104;
    }
    ctx.textAlign = "center";
  }

  // Stat chips
  const stats = (d.stats ?? []).slice(0, 4);
  if (stats.length) {
    y += 24;
    const gap = 20;
    const w = (900 - gap * (stats.length - 1)) / stats.length;
    stats.forEach((s, i) => {
      const x = 90 + i * (w + gap);
      chunk(ctx, x, y, w, 150, 32, "#ffffff", "rgba(0,0,0,0.1)");
      ctx.fillStyle = s.color;
      ctx.font = `800 ${stats.length > 3 ? 50 : 58}px ${FONT}`;
      ctx.fillText(s.value, x + w / 2, y + 62);
      ctx.fillStyle = theme.ink;
      ctx.globalAlpha = 0.65;
      ctx.font = `700 ${stats.length > 3 ? 26 : 30}px ${FONT}`;
      ctx.fillText(s.label, x + w / 2, y + 116);
      ctx.globalAlpha = 1;
    });
  }

  // Footer
  ctx.fillStyle = theme.accent;
  roundRect(ctx, CARD_W / 2 - 190, CARD_H - 138, 380, 72, 36);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 40px ${FONT}`;
  ctx.fillText("foodtrack.fit", CARD_W / 2, CARD_H - 101);
  ctx.fillStyle = theme.ink;
  ctx.globalAlpha = 0.6;
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText(d.tagline, CARD_W / 2, CARD_H - 34);
  ctx.globalAlpha = 1;

  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png"));
}

/** Opens the phone's share sheet with the picture, or downloads it where sharing files isn't possible. */
export async function shareCardImage(blob: Blob, text: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], "foodtrack.png", { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  downloadCard(blob);
  return "downloaded";
}

export function downloadCard(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `foodtrack-${Date.now()}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// The full-size photo of the meal just scanned, kept for a minute so its share card can use it
// (the diary only keeps a small thumbnail).
let lastPhoto: { at: number; dataUrl: string } | null = null;
export function rememberMealPhoto(dataUrl: string): void {
  lastPhoto = { at: Date.now(), dataUrl };
}
export function recentMealPhoto(): string | null {
  return lastPhoto && Date.now() - lastPhoto.at < 120_000 ? lastPhoto.dataUrl : null;
}
