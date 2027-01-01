"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { PHOTO_ACCEPT } from "@/lib/account/photo";
import {
  photoErrorMessage,
  photoFileError,
  uploadPhoto,
} from "@/lib/account/photo-client";

/**
 * Uploading the owner's photo. `element` holds the file input;
 * render it outside anything that closes, or it unmounts.
 */
export function usePhoto() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await task();
      router.refresh();
    } catch (cause) {
      setError(photoErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    const invalid = photoFileError(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    void run(() => uploadPhoto(file));
  }

  return {
    error,
    busy,
    choose: () => fileInput.current?.click(),
    element: (
      <input
        ref={fileInput}
        type="file"
        accept={PHOTO_ACCEPT}
        className="hidden"
        onChange={(event) => {
          handleFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    ),
  };
}
