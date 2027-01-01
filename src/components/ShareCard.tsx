import { useEffect, useMemo, useRef, useState } from "react";
import { sumNutrients } from "../../shared/nutrition.ts";
import { useI18n, type MessageKey } from "../i18n/index.ts";
import { downloadCard, drawShareCard, shareCardImage, type CardKind, type ShareCardData } from "../lib/shareCard.ts";
import type { LogEntry, MealType } from "../lib/types.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Lew, type LewPose } from "./Lew.tsx";
import Sheet from "./Sheet.tsx";

/** What a card is about; the sheet turns it into words in the person's language. */
export type ShareSource =
  | { kind: "meal"; meal: MealType; items: LogEntry[]; score: number | null; photo: string | null; great: boolean }
  | { kind: "level"; level: number; stage: string }
  | { kind: "badge"; icon: IconName; title: string; desc: string }
  | { kind: "challenges"; titles: string[] }
  | { kind: "streak"; days: number }
  | { kind: "week"; xp: number; days: number; challenges: number; streak: number };

const POSES: Record<CardKind, LewPose> = { meal: "cheer", level: "cheer", badge: "cheer", challenges: "cheer", streak: "wave", week: "wave" };

export default function ShareCardSheet({ sources, outfit, onClose }: { sources: ShareSource[]; outfit: string | null; onClose: () => void }) {
  const { t, num } = useI18n();
  const [index, setIndex] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const source = sources[Math.min(index, sources.length - 1)];
  // Bino and the badge icon are drawn here, hidden, and their SVG is copied onto the card.
  const binoRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLDivElement>(null);

  // The words of the card; Bino's and the badge's pictures are added when it's drawn.
  const data: Omit<ShareCardData, "bino"> = useMemo(() => {
    const base = { kind: source.kind, tagline: t("share.tagline") };
    switch (source.kind) {
      case "meal": {
        const total = sumNutrients(source.items);
        const names = source.items.map((e) => e.name).join(", ");
        const mealName = t(`meal.${source.meal}`);
        return {
          ...base,
          headline: source.great ? t("game.win.title", { meal: mealName }) : t("game.win.logged", { meal: mealName }),
          sub: names,
          photo: source.photo,
          stats: [
            { label: "kcal", value: num(Math.round(total.calories)), color: "#ff8a1f" },
            { label: t("nutrient.protein"), value: `${num(Math.round(total.protein))}g`, color: "#f43f7e" },
            { label: t("nutrient.carbs"), value: `${num(Math.round(total.carbs))}g`, color: "#0ea5e9" },
            ...(source.score ? [{ label: t("game.win.score"), value: `${source.score}/10`, color: "#2bb35a" }] : [{ label: t("nutrient.fat"), value: `${num(Math.round(total.fat))}g`, color: "#8a5cf6" }]),
          ],
        };
      }
      case "level":
        return { ...base, headline: t("share.levelHead", { n: num(source.level) }), sub: t("share.levelSub", { stage: source.stage }) };
      case "badge":
        return { ...base, headline: source.title, sub: source.desc };
      case "challenges":
        return { ...base, headline: t("share.chHead"), list: source.titles };
      case "streak":
        return { ...base, headline: t("share.streakHead", { n: num(source.days) }), sub: t("share.streakSub") };
      case "week":
        return {
          ...base,
          headline: t("share.weekHead"),
          sub: t("share.weekSub"),
          stats: [
            { label: "XP", value: num(source.xp), color: "#e0a000" },
            { label: t("share.stat.days"), value: `${num(source.days)}/7`, color: "#2bb35a" },
            { label: t("share.stat.challenges"), value: num(source.challenges), color: "#f43f7e" },
            { label: t("share.stat.streak"), value: num(source.streak), color: "#ff7a1a" },
          ],
        };
    }
  }, [source, t, num]);

  useEffect(() => {
    let live = true;
    setBlob(null);
    setError("");
    // Rendered here, after the sheet is on screen (not while React is drawing it).
    const bino = binoRef.current?.innerHTML ?? "";
    const icon = iconRef.current?.innerHTML.replace("<svg", '<svg style="color:#ffffff"');
    const full: ShareCardData = { ...data, bino, badgeIcon: source.kind === "badge" ? icon : undefined };
    drawShareCard(full).then(
      (b) => live && setBlob(b),
      () => live && setError(t("share.cardError")),
    );
    return () => {
      live = false;
    };
  }, [data, source, outfit, t]);

  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : ""), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  async function share() {
    if (!blob) return;
    const result = await shareCardImage(blob, t("share.cardText"));
    if (result === "downloaded") setNote(t("share.saved"));
  }

  return (
    <Sheet title={t("share.cardTitle")} onClose={onClose}>
      <div className="stack share-card game">
        <div hidden aria-hidden="true">
          <div ref={binoRef}>
            <Lew pose={POSES[source.kind]} size={160} outfit={outfit} />
          </div>
          <div ref={iconRef}>{source.kind === "badge" && <Icon name={source.icon} size={96} strokeWidth={2.2} />}</div>
        </div>
        {sources.length > 1 && (
          <div className="segmented share-card-tabs" role="tablist">
            {sources.map((s, i) => (
              <button key={`${s.kind}-${i}`} role="tab" aria-selected={i === index} className={i === index ? "active" : ""} onClick={() => setIndex(i)}>
                {t(`share.tab.${s.kind}` as MessageKey)}
              </button>
            ))}
          </div>
        )}
        <div className="share-card-preview">
          {url ? <img src={url} alt={data.headline} /> : error ? <p className="error small">{error}</p> : <div className="spinner dark" />}
        </div>
        {note && <p className="muted small center">{note}</p>}
        <div className="row gap">
          <button className="btn" disabled={!blob} onClick={() => blob && (downloadCard(blob), setNote(t("share.saved")))}>
            <Icon name="image" size={18} /> {t("share.download")}
          </button>
          <button className="btn primary grow" disabled={!blob} onClick={() => void share()}>
            <Icon name="send" size={18} /> {t("share.shareBtn")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
