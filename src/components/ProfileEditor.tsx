import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/index.ts";
import {
  avatarUrl,
  BIO_MAX,
  NAME_MAX,
  removeAvatar,
  setAvatar,
  updateProfileInfo,
  USERNAME_PATTERN,
  type Profile,
} from "../lib/community.ts";
import AvatarCropper from "./AvatarCropper.tsx";
import { Icon } from "./Icon.tsx";
import Sheet from "./Sheet.tsx";

// The Community profile: a person's photo, and the sheet where I edit my own (photo, display name,
// ID and bio). Used by the Profile tab and by Community.

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Avatar({ name, path, size = "md" }: { name: string; path?: string | null; size?: "sm" | "md" | "lg" }) {
  const [broken, setBroken] = useState(false);
  const url = avatarUrl(path);
  if (url && !broken) {
    return <img className={`c-avatar ${size}`} src={url} alt="" loading="lazy" onError={() => setBroken(true)} />;
  }
  let hue = 0;
  for (const ch of name) hue = (hue * 31 + ch.codePointAt(0)!) % 360;
  return (
    <span className={`c-avatar ${size}`} style={{ background: `hsl(${hue} 55% 45%)` }} aria-hidden="true">
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export function EditProfile({ me, onClose }: { me: Profile; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(me.display_name);
  const [username, setUsername] = useState(me.username);
  const [bio, setBio] = useState(me.bio ?? "");
  const usernameOk = USERNAME_PATTERN.test(username);
  const canSave = name.trim().length > 0 && usernameOk;
  const changed = name.trim() !== me.display_name || username !== me.username || bio.trim() !== (me.bio ?? "").trim();
  // An old error (like a taken ID) goes away as soon as something is edited.
  useEffect(() => setError(""), [name, username, bio]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await fn();
      setSaved(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const [cropping, setCropping] = useState<File | null>(null);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) setCropping(file);
  }

  return (
    <Sheet title={t("community.editProfile")} onClose={onClose}>
      <div className="stack edit-profile">
        <div className="edit-avatar">
          <Avatar name={me.display_name || me.username} path={me.avatar_path} size="lg" />
          <div className="stack">
            <button className="btn" disabled={busy} onClick={() => fileInput.current?.click()}>
              <Icon name="camera" size={18} /> {me.avatar_path ? t("community.changeAvatar") : t("community.addAvatar")}
            </button>
            {me.avatar_path && (
              <button className="btn danger" disabled={busy} onClick={() => run(removeAvatar)}>
                {t("community.removeAvatar")}
              </button>
            )}
          </div>
        </div>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={pick} />
        {cropping && (
          <AvatarCropper
            file={cropping}
            onCancel={() => setCropping(null)}
            onDone={(photo) => {
              setCropping(null);
              void run(() => setAvatar(photo));
            }}
          />
        )}
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed && canSave) void run(() => updateProfileInfo(me, { displayName: name, username, bio }));
          }}
        >
          <label className="stack">
            <span className="label">{t("community.displayName")}</span>
            <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))} autoComplete="name" />
            <span className="muted tiny">{t("community.displayNameHint")}</span>
          </label>
          <label className="stack">
            <span className="label">{t("community.idLabel")}</span>
            <div className="input-prefix">
              <span aria-hidden="true">@</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 20))}
                autoCapitalize="off"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <span className={`tiny ${usernameOk ? "muted" : "error"}`}>{t("community.usernameRules")}</span>
          </label>
          <label className="stack">
            <span className="row between">
              <span className="label">{t("profile.bio")}</span>
              <span className={`muted tiny ${bio.length >= BIO_MAX ? "error" : ""}`}>
                {bio.length}/{BIO_MAX}
              </span>
            </span>
            <textarea
              className="bio-input"
              value={bio}
              rows={3}
              maxLength={BIO_MAX}
              placeholder={t("profile.bioPlaceholder")}
              onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
            />
          </label>
          <button className="btn primary" disabled={busy || !changed || !canSave}>
            {busy ? t("common.pleaseWait") : saved && !changed ? t("common.saved") : t("community.saveProfile")}
          </button>
        </form>
        {saved && !busy && !changed && <p className="small edit-saved">{t("community.profileSaved")}</p>}
        {error && <p className="error small">{error}</p>}
      </div>
    </Sheet>
  );
}
