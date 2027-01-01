import { useEffect, useRef, useState } from "react";
import { sumNutrients, type AnalysisResult } from "../../shared/nutrition.ts";
import { useI18n } from "../i18n/index.ts";
import { analyzeImage, errorMessage, isAccessError, isPremiumError, isSignInError, unlock } from "../lib/api.ts";
import { freeLeft, noteAiLog, openPaywall, usePlan } from "../lib/plan.ts";
import { formatLongDate, todayKey } from "../lib/dates.ts";
import type { PreparedImage } from "../lib/image.ts";
import { actions, getState, newId } from "../lib/store.ts";
import { MEAL_TYPES, mealForTime, type LogEntry, type MealType } from "../lib/types.ts";
import AddFood from "./AddFood.tsx";
import Consent from "./Consent.tsx";
import DescribeMeal from "./DescribeMeal.tsx";
import MenuScan from "./MenuScan.tsx";
import LabelScan from "./LabelScan.tsx";
import { HealthScoreCard } from "./HealthScore.tsx";
import { draftItem, ItemEditor, type Draft } from "./ItemEditor.tsx";
import { Icon } from "./Icon.tsx";
import { Analyzing, CameraCapture } from "./Camera.tsx";
import { rememberMealPhoto } from "../lib/shareCard.ts";

type Phase =
  | { kind: "capture" }
  | { kind: "analyzing"; image: PreparedImage; result?: AnalysisResult }
  | { kind: "review"; image: PreparedImage; result: AnalysisResult }
  | { kind: "error"; image: PreparedImage; message: string; needs: "code" | "signin" | null };

export default function Scan({
  date,
  onLogged,
  onCancel,
  onSignIn,
}: {
  date: string;
  onLogged: () => void;
  onCancel: () => void;
  onSignIn: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "capture" });
  const [note, setNote] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [meal, setMeal] = useState<MealType>(mealForTime());
  const [awaitingConsent, setAwaitingConsent] = useState<PreparedImage | null>(null);
  const [barcode, setBarcode] = useState(false);
  const [describe, setDescribe] = useState(false);
  const [menu, setMenu] = useState(false);
  const [label, setLabel] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const i18n = useI18n();
  const { t, tp, num } = i18n;
  const plan = usePlan();

  useEffect(() => () => abortRef.current?.abort(), []);

  async function analyze(image: PreparedImage) {
    if (freeLeft(plan) === 0) {
      openPaywall("limit");
      return;
    }
    if (!getState().aiConsent) {
      setAwaitingConsent(image);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ kind: "analyzing", image });
    try {
      const result = await analyzeImage(image, note, i18n.lang, controller.signal);
      noteAiLog();
      setDrafts(result.items.map((base, i) => ({ key: `${i}-${base.name}`, base, factor: 1 })));
      if (!result.isFood || result.items.length === 0) {
        setPhase({ kind: "review", image, result });
        return;
      }
      // Show what was found on the photo for a moment, then the details.
      setPhase({ kind: "analyzing", image, result });
      setTimeout(() => {
        if (!controller.signal.aborted) setPhase((p) => (p.kind === "analyzing" && p.result === result ? { kind: "review", image, result } : p));
      }, 1400);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (isPremiumError(e)) {
        setPhase({ kind: "capture" });
        openPaywall("limit");
        return;
      }
      setPhase({
        kind: "error",
        image,
        message: errorMessage(e),
        needs: isSignInError(e) ? "signin" : isAccessError(e) ? "code" : null,
      });
    }
  }

  function logMeal(image: PreparedImage, healthScore?: number) {
    const now = Date.now();
    const entries: LogEntry[] = drafts.map((d, i) => ({
      ...draftItem(d),
      id: newId(),
      date,
      meal,
      loggedAt: now + i,
      source: "scan",
      healthScore,
      // Keep the thumbnail on the first item only so storage stays small.
      photo: i === 0 ? image.thumbnail : undefined,
    }));
    rememberMealPhoto(image.dataUrl); // for the share card
    actions.addEntries(entries);
    onLogged();
  }

  if (phase.kind === "capture" && barcode) {
    // The photo camera is closed meanwhile, so the barcode scanner can have the camera.
    return <AddFood date={date} meal={mealForTime()} startWithBarcode onClose={() => setBarcode(false)} onAdded={onLogged} />;
  }

  if (phase.kind === "capture" && describe) {
    // The camera is closed meanwhile.
    return <DescribeMeal date={date} onClose={() => setDescribe(false)} onLogged={onLogged} onSignIn={onSignIn} />;
  }

  if (phase.kind === "capture" && label) {
    return <LabelScan date={date} onClose={() => setLabel(false)} onLogged={onLogged} onSignIn={onSignIn} />;
  }

  if (phase.kind === "capture" && menu) {
    // The camera is closed meanwhile.
    return <MenuScan date={date} onClose={() => setMenu(false)} onLogged={onLogged} onSignIn={onSignIn} />;
  }

  if (phase.kind === "capture") {
    return (
      <>
        <CameraCapture
          note={note}
          onNoteChange={setNote}
          meal={meal}
          onMealChange={setMeal}
          onImage={analyze}
          onCancel={onCancel}
          onMode={(m) => (m === "barcode" ? setBarcode(true) : m === "describe" ? setDescribe(true) : m === "menu" ? setMenu(true) : setLabel(true))}
        />
        {awaitingConsent && (
          <Consent
            onClose={() => setAwaitingConsent(null)}
            onAccept={() => {
              actions.setAiConsent(true);
              const image = awaitingConsent;
              setAwaitingConsent(null);
              analyze(image);
            }}
          />
        )}
      </>
    );
  }

  const { image } = phase;
  const total = sumNutrients(drafts.map(draftItem));

  if (phase.kind === "analyzing") {
    return (
      <Analyzing
        image={image}
        result={phase.result ?? null}
        onCancel={() => {
          abortRef.current?.abort();
          setPhase({ kind: "capture" });
        }}
      />
    );
  }

  return (
    <div className="page scan-result">
      <div className="photo-wrap">
        <img src={image.dataUrl} alt={t("scan.yourMeal")} className="photo" />
      </div>

      {phase.kind === "error" && phase.needs === "code" && (
        <AccessCodeCard onUnlocked={() => analyze(image)} onCancel={() => setPhase({ kind: "capture" })} />
      )}

      {phase.kind === "error" && phase.needs === "signin" && (
        <div className="card">
          <h2 className="title">{t("scan.signInTitle")}</h2>
          <p className="muted small">{t("scan.signInBody")}</p>
          <div className="row gap">
            <button className="btn" onClick={() => setPhase({ kind: "capture" })}>
              {t("common.cancel")}
            </button>
            <button className="btn primary grow" onClick={onSignIn}>
              {t("scan.signInAction")}
            </button>
          </div>
        </div>
      )}

      {phase.kind === "error" && !phase.needs && (
        <div className="card">
          <p className="error">{phase.message}</p>
          <div className="row gap">
            <button className="btn primary" onClick={() => analyze(image)}>
              {t("scan.tryAgain")}
            </button>
            <button className="btn" onClick={() => setPhase({ kind: "capture" })}>
              {t("scan.newPhoto")}
            </button>
          </div>
        </div>
      )}

      {phase.kind === "review" && !phase.result.isFood && (
        <div className="card">
          <p>{t("scan.noFood")}</p>
          <button className="btn primary" onClick={() => setPhase({ kind: "capture" })}>
            {t("scan.retakePhoto")}
          </button>
        </div>
      )}

      {phase.kind === "review" && phase.result.isFood && (
        <>
          <div className="card">
            <div className="row between">
              <div>
                <h2 className="title">{phase.result.mealName}</h2>
                <p className="muted small">
                  {tp("scan.items", drafts.length)} · {t("abbr.protein")} {Math.round(total.protein)}g · {t("abbr.carbs")}{" "}
                  {Math.round(total.carbs)}g · {t("abbr.fat")} {Math.round(total.fat)}g
                </p>
              </div>
              <div className="big-kcal">
                <strong>{num(total.calories)}</strong>
                <span className="muted small">kcal</span>
              </div>
            </div>
            {phase.result.notes && <p className="muted small note">{phase.result.notes}</p>}
          </div>

          {phase.result.healthScore > 0 && <HealthScoreCard score={phase.result.healthScore} reason={phase.result.healthReason} />}

          <div className="card">
            <p className="label">{t("scan.addTo")}</p>
            <div className="segmented">
              {MEAL_TYPES.map((m) => (
                <button key={m} className={m === meal ? "active" : ""} onClick={() => setMeal(m)}>
                  {t(`meal.${m}`)}
                </button>
              ))}
            </div>
            {date !== todayKey() && <p className="muted small">{t("scan.loggingTo", { date: formatLongDate(date, i18n) })}</p>}
          </div>

          <div className="card list">
            {drafts.map((d, i) => (
              <ItemEditor
                key={d.key}
                draft={d}
                onChange={(next) => setDrafts(drafts.map((x, j) => (j === i ? next : x)))}
                onRemove={() => setDrafts(drafts.filter((_, j) => j !== i))}
              />
            ))}
            <button
              className="link"
              onClick={() =>
                setDrafts([
                  ...drafts,
                  {
                    key: newId(),
                    factor: 1,
                    base: {
                      name: t("scan.extraItem"),
                      portion: t("common.oneServing"),
                      grams: 0,
                      calories: 0,
                      protein: 0,
                      carbs: 0,
                      fat: 0,
                      fiber: 0,
                      sugar: 0,
                      sodium: 0,
                      confidence: "high",
                    },
                  },
                ])
              }
            >
              {t("scan.addMissing")}
            </button>
          </div>

          <div className="sticky-actions">
            <button className="btn" onClick={() => setPhase({ kind: "capture" })}>
              {t("scan.retake")}
            </button>
            <button className="btn primary grow" disabled={drafts.length === 0} onClick={() => logMeal(image, phase.result.healthScore || undefined)}>
              {t("scan.log", { kcal: num(total.calories) })}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function AccessCodeCard({ onUnlocked, onCancel }: { onUnlocked: () => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { t } = useI18n();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await unlock(code);
      onUnlocked();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2 className="title">{t("scan.codeTitle")}</h2>
      <p className="muted small">{t("scan.codeHelp")}</p>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder={t("scan.codePlaceholder")}
        autoComplete="off"
        autoCapitalize="off"
        autoFocus
      />
      {error && <p className="error small">{error}</p>}
      <div className="row gap">
        <button type="button" className="btn" onClick={onCancel}>
          {t("common.cancel")}
        </button>
        <button className="btn primary grow" disabled={!code.trim() || busy}>
          {busy ? t("common.checking") : t("scan.unlock")}
        </button>
      </div>
    </form>
  );
}

/** "3 of 5 free AI logs left today" for free accounts; tapping it explains Premium. */
export function FreeLogsLeft() {
  const { t } = useI18n();
  const plan = usePlan();
  const left = freeLeft(plan);
  if (left === null || !plan) return null;
  return (
    <button className={`free-left ${left === 0 ? "empty" : ""}`} onClick={() => openPaywall(left === 0 ? "limit" : "info")}>
      <Icon name="sparkles" size={14} /> {t("premium.left", { n: left, total: plan.limit })}
    </button>
  );
}
