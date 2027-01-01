import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n/index.ts";
import Sheet from "./Sheet.tsx";

const AVATAR_OUTPUT = 320; // saved profile photo size (px)
const MAX_ZOOM = 4;
const MAX_FRAME = 320; // the frame's longest side on screen (px)

/** Shapes a photo can be cut to. "original" keeps the photo's own shape. */
export type CropAspect = "square" | "portrait" | "landscape" | "original";
const ASPECT_RATIO: Record<Exclude<CropAspect, "original">, number> = { square: 1, portrait: 4 / 5, landscape: 16 / 9 };
const ASPECT_LABEL: Record<CropAspect, string> = { square: "1:1", portrait: "4:5", landscape: "16:9", original: "" };

interface Pos {
  x: number; // image's top-left corner inside the frame (px, ≤ 0)
  y: number;
  zoom: number; // 1 = the photo just covers the frame
}

/**
 * Lets someone pick the part of a photo to keep: drag to move, pinch, scroll or use the slider to zoom.
 * By default it makes a square profile photo (shown in a circle). Given `aspects`, it crops post photos
 * instead, with a choice of shapes, and saves up to `maxEdge` pixels on the longest side.
 */
export default function AvatarCropper({
  file,
  onCancel,
  onDone,
  aspects,
  maxEdge = AVATAR_OUTPUT,
}: {
  file: Blob;
  onCancel: () => void;
  onDone: (photo: Blob) => void;
  aspects?: CropAspect[];
  maxEdge?: number;
}) {
  const { t } = useI18n();
  const frameRef = useRef<HTMLDivElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [url, setUrl] = useState("");
  const [room, setRoom] = useState(280); // width available for the frame
  const round = !aspects;
  const [aspect, setAspect] = useState<CropAspect>(aspects?.[0] ?? "square");
  const [pos, setPos] = useState<Pos>({ x: 0, y: 0, zoom: 1 });
  const [error, setError] = useState("");
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  // Load the photo (turned the right way up) and show it.
  useEffect(() => {
    let done = false;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    createImageBitmap(file, { imageOrientation: "from-image" }).then(
      (b) => (done ? b.close() : setBitmap(b)),
      () => setError(t("crop.unreadable")),
    );
    return () => {
      done = true;
      URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  // Scrolling over the photo zooms it instead of scrolling the sheet.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const stop = (e: WheelEvent) => e.preventDefault();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, [bitmap]);

  useEffect(() => () => bitmap?.close(), [bitmap]);

  // The frame is as wide as the sheet allows (max 320 px).
  useEffect(() => {
    const el = frameRef.current?.parentElement;
    if (el) setRoom(Math.min(MAX_FRAME, Math.floor(el.clientWidth)));
  }, [bitmap]);

  const w = bitmap?.width ?? 1;
  const h = bitmap?.height ?? 1;
  // The frame's shape, fitted inside room × MAX_FRAME.
  const ratio = aspect === "original" ? w / h : ASPECT_RATIO[aspect];
  const frameW = Math.round(ratio >= 1 ? room : Math.min(room, MAX_FRAME * ratio));
  const frameH = Math.round(frameW / ratio);
  const baseScale = Math.max(frameW / w, frameH / h); // at zoom 1 the photo just covers the frame

  /** Keeps the photo covering the whole frame. */
  function clamp(p: Pos): Pos {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, p.zoom));
    const scale = baseScale * zoom;
    return {
      zoom,
      x: Math.min(0, Math.max(frameW - w * scale, p.x)),
      y: Math.min(0, Math.max(frameH - h * scale, p.y)),
    };
  }

  // Start centred whenever the photo or frame changes.
  useEffect(() => {
    if (!bitmap) return;
    setPos({ zoom: 1, x: (frameW - bitmap.width * baseScale) / 2, y: (frameH - bitmap.height * baseScale) / 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bitmap, frameW, frameH]);

  /** Zooms keeping the point (cx, cy) of the frame where it is. */
  function zoomTo(zoom: number, cx = frameW / 2, cy = frameH / 2) {
    setPos((p) => {
      const old = baseScale * p.zoom;
      const next = baseScale * Math.min(MAX_ZOOM, Math.max(1, zoom));
      const ix = (cx - p.x) / old;
      const iy = (cy - p.y) / old;
      return clamp({ zoom, x: cx - ix * next, y: cy - iy * next });
    });
  }

  function local(e: React.PointerEvent) {
    const r = frameRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: pos.zoom };
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = local(e);
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo((pinch.current.zoom * dist) / pinch.current.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else {
      setPos((p) => clamp({ ...p, x: p.x + now.x - prev.x, y: p.y + now.y - prev.y }));
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  function onWheel(e: React.WheelEvent) {
    const r = frameRef.current!.getBoundingClientRect();
    zoomTo(pos.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setPos((p) => clamp({ ...p, x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }));
    } else if (e.key === "+" || e.key === "=") zoomTo(pos.zoom * 1.1);
    else if (e.key === "-") zoomTo(pos.zoom / 1.1);
  }

  function save() {
    if (!bitmap) return;
    const scale = baseScale * pos.zoom;
    // The part of the photo inside the frame, in photo pixels.
    const sw = Math.min(w, frameW / scale);
    const sh = Math.min(h, frameH / scale);
    const sx = Math.max(0, -pos.x / scale);
    const sy = Math.max(0, -pos.y / scale);
    const shrink = Math.min(1, maxEdge / Math.max(sw, sh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw * shrink));
    canvas.height = Math.max(1, Math.round(sh * shrink));
    const ctx = canvas.getContext("2d");
    if (!ctx) return setError(t("crop.unreadable"));
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => (blob ? onDone(blob) : setError(t("crop.unreadable"))), "image/jpeg", 0.9);
  }

  const scale = baseScale * pos.zoom;

  // Rendered at the top level so it sits above the sheet that opened it.
  return createPortal(
    <Sheet title={t("crop.title")} onClose={onCancel}>
      <div className="stack cropper-wrap">
        {error ? (
          <p className="error">{error}</p>
        ) : (
          <>
            {aspects && aspects.length > 1 && (
              <div className="segmented cropper-aspects" role="radiogroup" aria-label={t("crop.shape")}>
                {aspects.map((a) => (
                  <button key={a} role="radio" aria-checked={aspect === a} className={aspect === a ? "active" : ""} onClick={() => setAspect(a)}>
                    <span className={`aspect-glyph ${a}`} aria-hidden="true" />
                    {a === "original" ? t("crop.original") : ASPECT_LABEL[a]}
                  </button>
                ))}
              </div>
            )}
            <div
              ref={frameRef}
              className="cropper"
              style={{ width: frameW, height: frameH }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={onWheel}
              onKeyDown={onKeyDown}
              tabIndex={0}
              role="application"
              aria-label={t("crop.hint")}
            >
              {bitmap && url && (
                <img
                  src={url}
                  alt=""
                  draggable={false}
                  style={{ width: w, height: h, transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})` }}
                />
              )}
              <div className={`cropper-mask ${round ? "" : "rect"}`} aria-hidden="true" />
              {!bitmap && <div className="spinner dark center-spinner" />}
            </div>
            <p className="muted small center">{t("crop.hint")}</p>
            <label className="cropper-zoom">
              <span aria-hidden="true">−</span>
              <input
                type="range"
                min={1}
                max={MAX_ZOOM}
                step={0.01}
                value={pos.zoom}
                onChange={(e) => zoomTo(Number(e.target.value))}
                aria-label={t("crop.zoom")}
              />
              <span aria-hidden="true">+</span>
            </label>
          </>
        )}
        <div className="row gap">
          <button className="btn" onClick={onCancel}>
            {t("common.cancel")}
          </button>
          <button className="btn primary grow" disabled={!bitmap} onClick={save}>
            {t("crop.use")}
          </button>
        </div>
      </div>
    </Sheet>,
    document.body,
  );
}
