"use server";

import { revalidatePath } from "next/cache";
import { put, del } from "@vercel/blob";
import { pool } from "@/lib/db";
import { SUPPLY_ID_PATTERN } from "@/lib/supplies";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // Vercel rejects request bodies over ~4.5MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type PhotoResult = { ok: boolean; message?: string; at: number };
export type AdjustResult = { ok: boolean; message?: string; at: number };

const MAX_QTY = 1_000_000_000; // well inside int4, so a typo can never overflow the column

/**
 * เพิ่ม / ลด from a list card, same as the sticker page: applied as a difference in one
 * UPDATE (simultaneous edits are kept, stock never goes below zero) and logged. The next
 * sheet sync keeps this number unless someone changes "คงเหลือ" in the sheet.
 */
export async function changeSupplyQtyAction(id: string, _previous: AdjustResult | null, formData: FormData): Promise<AdjustResult> {
  if (!SUPPLY_ID_PATTERN.test(id)) throw new Error("Invalid supply id");
  const direction = String(formData.get("direction") ?? "");
  const amount = Number(String(formData.get("amount") ?? "").trim());
  if (direction !== "add" && direction !== "remove") return { ok: false, message: "เลือกเพิ่มหรือลด", at: Date.now() };
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_QTY) return { ok: false, message: "ใส่จำนวนที่จะเพิ่ม/ลด (เลขจำนวนเต็ม 1 ขึ้นไป)", at: Date.now() };

  const delta = direction === "add" ? amount : -amount;
  const { rows } = await pool.query<{ qty: number }>("UPDATE supplies SET qty = qty + $2 WHERE id = $1 AND qty + $2 >= 0 RETURNING qty", [id, delta]);
  if (!rows[0]) return { ok: false, message: "จำนวนคงเหลือไม่พอให้ลด", at: Date.now() };

  await pool.query("INSERT INTO supply_stock_log (supply_id, qty_before, qty_after, reason) VALUES ($1, $2, $3, $4)", [
    id,
    rows[0].qty - delta,
    rows[0].qty,
    direction === "add" ? "เพิ่ม (หน้ารายการ)" : "ลด (หน้ารายการ)",
  ]);
  revalidatePath("/supplies");
  return { ok: true, at: Date.now() };
}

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
