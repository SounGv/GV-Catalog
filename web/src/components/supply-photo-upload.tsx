"use client";

import { useActionState, useRef } from "react";
import { setSupplyPhotoAction, type PhotoResult } from "@/app/supplies/actions";

/** Tap to take or pick a picture of the real box/bag; uploads right away. */
export function SupplyPhotoUpload({ id, hasPhoto }: { id: string; hasPhoto: boolean }) {
  const [state, formAction, pending] = useActionState<PhotoResult | null, FormData>(setSupplyPhotoAction.bind(null, id), null);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction} className="absolute bottom-0 right-0 flex flex-col items-end gap-1 p-2">
      <label
        className={
          "inline-flex h-9 cursor-pointer items-center rounded-[8px] border border-line bg-surface/90 px-3 text-sm text-ink shadow-[var(--shadow-sm)] " +
          (pending ? "opacity-50" : "")
        }
      >
        {pending ? "กำลังอัปโหลด…" : hasPhoto ? "เปลี่ยนรูป" : "＋ ใส่รูป"}
        <input
          type="file"
          name="photo"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={pending}
          onChange={() => formRef.current?.requestSubmit()}
        />
      </label>
      {state && !state.ok ? <span className="rounded bg-surface px-1 text-xs text-red-600">{state.message}</span> : null}
    </form>
  );
}
