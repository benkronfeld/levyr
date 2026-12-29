"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CameraIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { profileUpdateSchema } from "@/lib/account/schema";
import { LINK_FIELDS, type Profile } from "@/lib/account/types";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { personInitials } from "@/lib/contacts/avatar";

const PHOTO_SIZE = 256;
const FIELDS = [
  { key: "full_name", label: "Name", placeholder: "Your name" },
  ...LINK_FIELDS,
] as const;

type Draft = Record<(typeof FIELDS)[number]["key"], string>;

function toDraft(profile: Profile): Draft {
  return Object.fromEntries(
    FIELDS.map(({ key }) => [key, profile[key] ?? ""]),
  ) as Draft;
}

/** Center-crops to a small square JPEG, so the row stays light. */
async function resizePhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_SIZE;
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency; keep clear areas white.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  context.drawImage(
    image,
    (image.width - side) / 2,
    (image.height - side) / 2,
    side,
    side,
    0,
    0,
    PHOTO_SIZE,
    PHOTO_SIZE,
  );
  image.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Photo, name and social links. */
export function ProfileDetails({
  profile,
  fallbackPhoto = null,
  email = "",
  disabled = false,
}: {
  profile: Profile;
  /** The Google account photo, shown until one is uploaded. */
  fallbackPhoto?: string | null;
  email?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState(() => toDraft(profile));
  const [draft, setDraft] = useState(saved);
  const [photo, setPhoto] = useState(profile.photo);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const dirty = FIELDS.some(({ key }) => draft[key] !== saved[key]);
  const shownPhoto = photo ?? fallbackPhoto;
  const initials = personInitials(saved.full_name || email);

  async function patch(body: Record<string, unknown>): Promise<Profile | null> {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        setError(await friendlyApiErrorResponse(response));
        return null;
      }
      const result = (await response.json()) as { profile: Profile };
      router.refresh();
      return result.profile;
    } catch {
      setError("Something went wrong. Try again.");
      return null;
    } finally {
      setPending(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const parsed = profileUpdateSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [issue.path[0], issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    const next = await patch(draft);
    if (next) {
      setSaved(toDraft(next));
      setDraft(toDraft(next));
    }
  }

  async function handlePhoto(file: File | undefined) {
    if (!file) return;
    let data: string;
    try {
      data = await resizePhoto(file);
    } catch {
      setError("That file is not a photo this browser can read.");
      return;
    }
    const next = await patch({ photo: data });
    if (next) setPhoto(next.photo);
  }

  return (
    <form
      onSubmit={(event) => void handleSave(event)}
      aria-label="Profile details"
      noValidate
      className="flex flex-col gap-5 sm:flex-row sm:items-start"
    >
      <div className="flex shrink-0 flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={disabled || pending}
          aria-label="Change profile photo"
          className="group relative flex size-24 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-secondary text-2xl text-secondary-foreground focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none disabled:cursor-default"
        >
          {initials}
          {shownPhoto ? (
            // A plain img: a data URL or a Google photo that must send no referrer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shownPhoto}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 size-full object-cover"
            />
          ) : null}
          <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:hidden">
            <CameraIcon aria-hidden="true" className="size-5" />
          </span>
        </button>
        {photo && !disabled ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              void patch({ photo: null }).then((next) => {
                if (next) setPhoto(null);
              });
            }}
            className="cursor-pointer text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            Remove
          </button>
        ) : null}
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(event) => {
            void handlePhoto(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>

      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
        {FIELDS.map(({ key, label, placeholder }) => {
          const last = key === "website_url";
          return (
            <div
              key={key}
              className={`flex flex-col gap-1.5 ${last ? "sm:col-span-2" : ""}`}
            >
              <Label htmlFor={`profile-${key}`}>{label}</Label>
              <div className="flex items-center gap-3">
                <Input
                  id={`profile-${key}`}
                  value={draft[key]}
                  placeholder={placeholder}
                  disabled={disabled}
                  aria-invalid={errors[key] !== undefined}
                  onChange={(event) =>
                    setDraft({ ...draft, [key]: event.target.value })
                  }
                />
                {/* Save shares the last row, so that box runs up to it. */}
                {last ? (
                  <Button type="submit" disabled={disabled || pending || !dirty}>
                    {pending ? "Saving…" : "Save"}
                  </Button>
                ) : null}
              </div>
              {errors[key] ? (
                <p role="alert" className="text-xs text-destructive">
                  {errors[key]}
                </p>
              ) : null}
            </div>
          );
        })}
        {error ? (
          <p role="alert" className="text-xs text-destructive sm:col-span-2">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
