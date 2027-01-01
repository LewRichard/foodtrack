import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult } from "../../shared/nutrition.ts";
import { useI18n, type MessageKey } from "../i18n/index.ts";
import { prepareFromFile, prepareFromSource, type PreparedImage } from "../lib/image.ts";
import { isNative, pickNativePhoto } from "../lib/native.ts";
import { freeLeft, openPaywall, usePlan } from "../lib/plan.ts";
import { useAppState } from "../lib/store.ts";
import { MEAL_TYPES, type MealType } from "../lib/types.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Lew } from "./Lew.tsx";

const TIPS: MessageKey[] = ["cam.tip1", "cam.tip2", "cam.tip3"];
const FACTS: MessageKey[] = ["cam.fact1", "cam.fact2", "cam.fact3", "cam.fact4", "cam.fact5"];

type Mode = "barcode" | "label" | "food" | "menu" | "describe";
const MODES: { id: Mode; icon: IconName; label: MessageKey }[] = [
  { id: "barcode", icon: "barcode", label: "cam.modeBarcode" },
  { id: "label", icon: "label", label: "label.short" },
  { id: "food", icon: "camera", label: "cam.modeFood" },
  { id: "menu", icon: "menu", label: "menu.short" },
  { id: "describe", icon: "pen", label: "cam.modeSay" },
];

/** The four corners of the scan frame. */
function Brackets({ tone = "orange" }: { tone?: "orange" | "sun" }) {
  return (
    <div className={`cam-brackets ${tone}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

/**
 * The photo camera: a full-screen live preview with the scan frame, the meal it logs to, a tip
 * from Bino, the other ways to log as modes, and a big shutter.
 */
export function CameraCapture({
  note,
  onNoteChange,
  meal,
  onMealChange,
  onImage,
  onCancel,
  onMode,
}: {
  note: string;
  onNoteChange: (s: string) => void;
  meal: MealType;
  onMealChange: (m: MealType) => void;
  onImage: (img: PreparedImage) => void;
  onCancel: () => void;
  onMode: (m: Exclude<Mode, "food">) => void;
}) {
  const { t } = useI18n();
  const plan = usePlan();
  const left = freeLeft(plan);
  const { entries } = useAppState();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  // In the iPhone app the native camera screen is used instead of a live preview.
  const [camera, setCamera] = useState<"starting" | "live" | "unavailable">(isNative ? "unavailable" : "starting");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [canFlip, setCanFlip] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null); // null: this camera has no torch
  const [pickError, setPickError] = useState("");
  const [tip, setTip] = useState(0);
  const [mealMenu, setMealMenu] = useState(false);
  const [noteOpen, setNoteOpen] = useState(note.length > 0);
  const modesRef = useRef<HTMLDivElement>(null);

  // Start with the photo mode in the middle of the mode strip.
  useEffect(() => {
    const strip = modesRef.current;
    const on = strip?.querySelector<HTMLElement>(".on");
    if (strip && on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  }, []);

  // The latest meal photo, shown on the library button.
  const lastPhoto = useMemo(() => {
    let best: { at: number; photo: string } | null = null;
    for (const e of entries) if (e.photo && (!best || e.loggedAt > best.at)) best = { at: e.loggedAt, photo: e.photo };
    return best?.photo ?? null;
  }, [entries]);

  useEffect(() => {
    let cancelled = false;
    if (isNative || !navigator.mediaDevices?.getUserMedia) {
      setCamera("unavailable");
      return;
    }
    setCamera("starting");
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
        setCamera("live");
        const track = s.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorch(caps.torch ? false : null);
        navigator.mediaDevices
          .enumerateDevices()
          .then((list) => !cancelled && setCanFlip(list.filter((d) => d.kind === "videoinput").length > 1))
          .catch(() => {});
      })
      .catch(() => !cancelled && setCamera("unavailable"));
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, [facing]);

  // Bino's tips take turns.
  useEffect(() => {
    const id = setInterval(() => setTip((n) => (n + 1) % TIPS.length), 7000);
    return () => clearInterval(id);
  }, []);

  function snap() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    onImage(prepareFromSource(v, v.videoWidth, v.videoHeight));
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  async function pick(source: "camera" | "library") {
    if (!isNative) {
      (source === "camera" ? cameraInput : galleryInput).current?.click();
      return;
    }
    setPickError("");
    try {
      const image = await pickNativePhoto(source);
      if (image) onImage(image);
    } catch (e) {
      setPickError(source === "camera" ? t("scan.cameraError") : t("scan.photosError", { error: e instanceof Error ? e.message : String(e) }));
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onImage(await prepareFromFile(file));
  }

  const live = camera === "live";

  return (
    <div className="cam game" role="dialog" aria-modal="true" aria-label={t("scan.takePhoto")}>
      {camera !== "unavailable" && <video ref={videoRef} className={`cam-video ${facing === "user" ? "mirror" : ""}`} playsInline muted autoPlay />}
      {camera === "unavailable" && (
        <div className="cam-empty">
          <Icon name="camera" size={44} strokeWidth={2} />
          <strong>{isNative ? t("scan.nativeTitle") : t("scan.noLiveTitle")}</strong>
          <span>{isNative ? t("scan.nativeHelp") : t("scan.noLiveHelp")}</span>
        </div>
      )}
      <div className="cam-shade" aria-hidden="true" />

      <div className="cam-top">
        <button className="cam-glass cam-ib" onClick={onCancel} aria-label={t("scan.closeCamera")}>
          <Icon name="x" size={22} strokeWidth={2.6} />
        </button>
        <div className="cam-meal-wrap">
          <button className="cam-glass cam-meal" onClick={() => setMealMenu((o) => !o)} aria-expanded={mealMenu} aria-haspopup="listbox">
            <i className={`cam-dot ${meal}`} />
            {t(`meal.${meal}`)}
            <Icon name="chevron-down" size={18} strokeWidth={2.6} />
          </button>
          {mealMenu && (
            <div className="cam-meal-menu" role="listbox">
              {MEAL_TYPES.map((m) => (
                <button
                  key={m}
                  role="option"
                  aria-selected={m === meal}
                  className={m === meal ? "on" : ""}
                  onClick={() => {
                    onMealChange(m);
                    setMealMenu(false);
                  }}
                >
                  <i className={`cam-dot ${m}`} />
                  {t(`meal.${m}`)}
                  {m === meal && <Icon name="check" size={16} strokeWidth={3} />}
                </button>
              ))}
            </div>
          )}
        </div>
        {torch !== null ? (
          <button className={`cam-glass cam-ib ${torch ? "on" : ""}`} onClick={() => void toggleTorch()} aria-pressed={torch} aria-label={t("cam.flash")}>
            <Icon name="zap" size={20} strokeWidth={2.4} />
          </button>
        ) : (
          <button className={`cam-glass cam-ib ${noteOpen ? "on" : ""}`} onClick={() => setNoteOpen((o) => !o)} aria-pressed={noteOpen} aria-label={t("cam.note")}>
            <Icon name="pen" size={19} strokeWidth={2.4} />
          </button>
        )}
      </div>

      {left !== null && plan && (
        <button className={`cam-glass cam-free ${left === 0 ? "empty" : ""}`} onClick={() => openPaywall(left === 0 ? "limit" : "info")}>
          <Icon name="sparkles" size={15} strokeWidth={2.4} /> {t("premium.left", { n: left, total: plan.limit })}
        </button>
      )}

      <div className="cam-frame">
        <span className="cam-hint">{t("cam.frameHint")}</span>
        <Brackets />
      </div>

      <div className="cam-lower">
        {noteOpen && (
          <input
            className="cam-glass cam-note"
            placeholder={t("scan.notePlaceholder")}
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            maxLength={200}
            autoFocus
          />
        )}
        {!noteOpen && (
          <button className="cam-tip" onClick={() => setTip((n) => (n + 1) % TIPS.length)} aria-live="polite">
            <Lew pose="point" size={62} />
            <span className="cam-tip-bubble">{t(TIPS[tip])}</span>
          </button>
        )}
        {pickError && <p className="cam-error">{pickError}</p>}

        <div className="cam-modes" role="tablist" ref={modesRef}>
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={m.id === "food"}
              className={m.id === "food" ? "on" : ""}
              onClick={() => m.id !== "food" && onMode(m.id)}
            >
              <Icon name={m.icon} size={15} strokeWidth={2.5} />
              {t(m.label)}
            </button>
          ))}
        </div>

        <div className="cam-bar">
          <button className="cam-side" onClick={() => void pick("library")}>
            <span className="cam-thumb">{lastPhoto ? <img src={lastPhoto} alt="" /> : <Icon name="image" size={24} strokeWidth={2.3} />}</span>
            <small>{t("scan.gallery")}</small>
          </button>
          <button className="cam-shutter" onClick={live ? snap : () => void pick("camera")} aria-label={t("scan.takePhoto")} disabled={camera === "starting"}>
            <i>
              <Icon name="camera" size={32} strokeWidth={2.4} />
            </i>
          </button>
          {live && canFlip ? (
            <button className="cam-side" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>
              <span className="cam-glass cam-thumb">
                <Icon name="refresh" size={22} strokeWidth={2.4} />
              </span>
              <small>{t("cam.flip")}</small>
            </button>
          ) : (
            <button className="cam-side" onClick={() => setNoteOpen((o) => !o)}>
              <span className={`cam-glass cam-thumb ${noteOpen ? "on" : ""}`}>
                <Icon name="pen" size={21} strokeWidth={2.4} />
              </span>
              <small>{t("cam.note")}</small>
            </button>
          )}
        </div>
      </div>

      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onFile(e)} />
      <input ref={galleryInput} type="file" accept="image/*" hidden onChange={(e) => void onFile(e)} />
    </div>
  );
}

/** How far along the analysis looks after `ms`: quick at first, then slower, never quite done. */
export function progressAt(ms: number): number {
  return Math.min(0.94, 1 - Math.exp(-ms / 4500));
}

/**
 * While the AI looks at the photo: the photo with a sweeping scan line, then what it found; below,
 * Bino walks through the steps with a progress bar and a nutrition fact.
 */
export function Analyzing({ image, result, onCancel }: { image: PreparedImage; result: AnalysisResult | null; onCancel: () => void }) {
  const { t, num } = useI18n();
  const [ms, setMs] = useState(0);
  const fact = useMemo(() => FACTS[Math.floor(Math.random() * FACTS.length)], []);

  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setMs(Date.now() - start), 120);
    return () => clearInterval(id);
  }, []);

  const done = result !== null;
  const step = done ? 3 : ms < 2500 ? 0 : ms < 6000 ? 1 : 2;
  const pct = done ? 100 : Math.round(progressAt(ms) * 100);
  const found = result?.isFood ? result.items : [];
  const steps: MessageKey[] = ["cam.step1", "cam.step2", "cam.step3"];

  return (
    <div className="cam game analyzing" role="dialog" aria-modal="true" aria-label={t("scan.analyzing")}>
      <img className="cam-video" src={image.dataUrl} alt={t("scan.yourMeal")} />
      <div className="cam-shade dim" aria-hidden="true" />
      <div className="cam-top">
        <button className="cam-glass cam-ib" onClick={onCancel} aria-label={t("common.cancel")}>
          <Icon name="x" size={22} strokeWidth={2.6} />
        </button>
      </div>
      <div className="cam-frame scanning">
        <Brackets tone="sun" />
        {!done && <span className="cam-scanline" aria-hidden="true" />}
        {found.length > 0 && (
          <div className="cam-found">
            {found.slice(0, 5).map((it, i) => (
              <span key={`${it.name}-${i}`} className="cam-tag" style={{ animationDelay: `${i * 120}ms` }}>
                <i className={`tone-${i % 4}`} />
                <b>{it.name}</b>
                <em>~ {num(Math.round(it.calories))} kcal</em>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="cam-sheet" aria-live="polite">
        <span className="cam-grab" aria-hidden="true" />
        <div className="cam-sheet-head">
          <Lew pose={done ? "cheer" : "think"} size={58} />
          <div>
            <strong>{done ? t("cam.doneTitle") : t("cam.analyzingTitle")}</strong>
            <span className="muted small">{done ? t("cam.found", { n: num(found.length) }) : t("cam.analyzingSub")}</span>
          </div>
        </div>
        <span className="g-bar thick cam-progress">
          <i style={{ width: `${pct}%` }} />
        </span>
        <ol className="cam-steps">
          {steps.map((k, i) => (
            <li key={k} className={i < step ? "done" : i === step ? "now" : "todo"}>
              <span className="cam-step-dot">{i < step ? <Icon name="check" size={15} strokeWidth={3.2} /> : i === step ? <Icon name="sparkles" size={14} strokeWidth={2.6} /> : i + 1}</span>
              {t(k)}
            </li>
          ))}
        </ol>
        <p className="cam-fact">
          <Icon name="lightbulb" size={18} strokeWidth={2.4} />
          <span>
            <b>{t("cam.didYouKnow")}</b> {t(fact)}
          </span>
        </p>
      </div>
    </div>
  );
}
