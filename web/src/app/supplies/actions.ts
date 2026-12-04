"use server";

import { revalidatePath } from "next/cache";
import { put, del } from "@vercel/blob";
import { pool } from "@/lib/db";
import { SUPPLY_ID_PATTERN } from "@/lib/supplies";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // Vercel rejects request bodies over ~4.5MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type PhotoResult = { ok: boolean; message?: string; at: number };

/** Sets (or replaces) the photo of one supply; the quantities stay owned by the Google Sheet. */
export async function setSupplyPhotoAction(id: string, _previous: PhotoResult | null, formData: FormData): Promise<PhotoResult> {
  if (!SUPPLY_ID_PATTERN.test(id)) throw new Error("Invalid supply id");
  const photo = formData.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { ok: false, message: "เลือกรูปก่อน", at: Date.now() };
  if (photo.size > MAX_PHOTO_BYTES) return { ok: false, message: "ไฟล์รูปใหญ่เกินไป (จำกัด 4MB)", at: Date.now() };
  if (!ALLOWED_TYPES.has(photo.type)) return { ok: false, message: "รองรับเฉพาะไฟล์ JPG, PNG, WEBP", at: Date.now() };

  const {
    rows: [current],
  } = await pool.query<{ image_url: string | null }>("SELECT image_url FROM supplies WHERE id = $1", [id]);
  if (!current) return { ok: false, message: "ไม่พบรายการนี้", at: Date.now() };
  const blob = await put(`supplies/${id}-${Date.now()}`, photo, { access: "public", contentType: photo.type });
  await pool.query("UPDATE supplies SET image_url = $1 WHERE id = $2", [blob.url, id]);
  if (current.image_url) {
    try {
      await del(current.image_url);
    } catch {
      // An orphaned blob only costs storage; it must never fail the save that already succeeded.
    }
  }
  revalidatePath("/supplies");
  return { ok: true, at: Date.now() };
}
