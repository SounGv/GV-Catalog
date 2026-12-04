import type { PoolClient } from "pg";
import { pool } from "@/lib/db";

/**
 * One-way sync of packing-supply stock (boxes, bubble bags, clear tape, Lazada stickers)
 * from the team's Google Sheet, tab "แผ่น1". The CSV export link lives in env
 * SUPPLY_SHEET_CSV_URL — the repo is public, so the link must never be committed.
 *
 * The tab is several small tables stacked vertically. Each starts with a title row
 * ("กล่อง (ตอม+นุช)" — the people in brackets look after it) whose column F reads
 * "วันที่สั่งของ", then a header row whose column E reads "คงเหลือ", then one row per item:
 *   A name/size · B short code · C pieces per pack · D packs · E pieces left ·
 *   F order date · G arrival date · H minimum.
 * A row with nothing in A (the totals row) or no number in E ends nothing — it is skipped.
 *
 * The sheet is the master: when its "คงเหลือ" differs from the website, the website follows
 * and the change is logged. Items are keyed by table title + code (or name when there is
 * no code), so renaming an item in the sheet shows up as a new item; the old one is kept
 * but marked as no longer in the sheet.
 */

type SheetItem = {
  key: string;
  row: number;
  section: string;
  owner: string | null;
  name: string;
  code: string | null;
  perPack: number | null;
  packs: number | null;
  qty: number;
  orderDate: string | null;
  arriveDate: string | null;
  minQty: number | null;
};

export type SupplySheetPreview = {
  rows_in: number;
  matched: number;
  to_insert: number;
  to_update: number;
  skipped: number;
  null_count: number;
  duplicate_count: number;
  sample_diff: { name: string; changes: string[] }[];
  skipped_rows: string[];
  missing_from_sheet: string[];
};

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const clean = (v: string | undefined) => {
  const s = (v ?? "").replace(/\s+/g, " ").trim();
  return s && s !== "-" ? s : null;
};
/** "13,440" → 13440; anything that is not a plain whole number → null. */
const whole = (v: string | undefined) => {
  const s = (clean(v) ?? "").replace(/,/g, "");
  return /^\d+$/.test(s) ? Number(s) : null;
};
const keyOf = (section: string, codeOrName: string) => `${section}::${codeOrName}`.replace(/\s+/g, "").toLowerCase();

export async function readSupplySheet(): Promise<{ items: SheetItem[]; skipped: string[]; duplicates: number }> {
  const url = process.env.SUPPLY_SHEET_CSV_URL;
  if (!url) throw new Error("ยังไม่ได้ตั้งค่าลิงก์ Google Sheet (SUPPLY_SHEET_CSV_URL)");
  const response = await fetch(url, { cache: "no-store", redirect: "follow" });
  if (!response.ok) throw new Error(`อ่าน Google Sheet ไม่สำเร็จ (HTTP ${response.status}) — ตรวจว่าชีตเปิดให้ทุกคนที่มีลิงก์ดูได้`);
  const table = parseCsv(await response.text());

  const items: SheetItem[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  let section: string | null = null;
  let owner: string | null = null;
  let inItems = false;

  table.forEach((cells, index) => {
    const rowNo = index + 1;
    const a = clean(cells[0]);
    if (clean(cells[5])?.includes("สั่งของ") && a) {
      // Title row: "กล่อง (ตอม+นุช)" → section "กล่อง", owner "ตอม, นุช". Only the LAST
      // bracket is the owner: "สติ๊กเกอร์ ลาซาด้า ( ND ) (น็อต)" → owner "น็อต".
      const m = a.match(/^(.*)\(([^()]*)\)\s*$/);
      section = (m ? m[1] : a).replace(/\s+/g, " ").trim();
      owner = m ? m[2].split(/[+,]/).map((s) => s.trim()).filter(Boolean).join(", ") || null : null;
      // "บับเบิ้ลใส" has no separate header row: its title row already reads "คงเหลือ" in E.
      inItems = clean(cells[4]) === "คงเหลือ";
      return;
    }
    if (!section) return;
    if (clean(cells[4]) === "คงเหลือ") {
      inItems = true;
      return;
    }
    if (!inItems || !a) return;
    const qty = whole(cells[4]);
    if (qty === null) {
      skipped.push(`แถว ${rowNo}: ${a}`);
      return;
    }
    const code = clean(cells[1]);
    const key = keyOf(section, code ?? a);
    if (seen.has(key)) {
      duplicates++;
      skipped.push(`แถว ${rowNo}: ${a} (ซ้ำ)`);
      return;
    }
    seen.add(key);
    items.push({
      key,
      row: rowNo,
      section,
      owner,
      name: a,
      code,
      perPack: whole(cells[2]),
      packs: whole(cells[3]),
      qty,
      orderDate: clean(cells[5]),
      arriveDate: clean(cells[6]),
      minQty: whole(cells[7]),
    });
  });
  if (!items.length) throw new Error("รูปแบบชีตไม่ตรง (ไม่พบตารางที่มีหัวคอลัมน์ \"คงเหลือ\")");
  return { items, skipped, duplicates };
}

type DbRow = {
  id: string;
  sheet_key: string;
  section: string;
  name: string;
  code: string | null;
  owner: string | null;
  per_pack: number | null;
  packs: number | null;
  qty: number;
  min_qty: number | null;
  order_date: string | null;
  arrive_date: string | null;
  in_sheet: boolean;
};

type Plan = {
  item: SheetItem;
  existing: DbRow | undefined;
  changes: string[];
  sortOrder: number;
};

const n = (v: number | null) => (v === null ? "-" : v.toLocaleString("th-TH"));

async function planSync(db: Pick<PoolClient, "query">, lock: boolean) {
  const { items, skipped, duplicates } = await readSupplySheet();
  const { rows } = await db.query<DbRow>(
    `SELECT id, sheet_key, section, name, code, owner, per_pack, packs, qty, min_qty, order_date, arrive_date, in_sheet
     FROM supplies${lock ? " FOR UPDATE" : ""}`,
  );
  const byKey = new Map(rows.map((r) => [r.sheet_key, r]));

  const plans: Plan[] = items.map((item, sortOrder) => {
    const existing = byKey.get(item.key);
    const changes: string[] = [];
    if (!existing) changes.push(`เพิ่มใหม่ · คงเหลือ ${n(item.qty)}`);
    else {
      if (existing.qty !== item.qty) changes.push(`คงเหลือ ${n(existing.qty)} → ${n(item.qty)}`);
      if (existing.min_qty !== item.minQty) changes.push(`ขั้นต่ำ ${n(existing.min_qty)} → ${n(item.minQty)}`);
      if (existing.name !== item.name) changes.push(`ชื่อ ${existing.name} → ${item.name}`);
      if (existing.per_pack !== item.perPack) changes.push(`ต่อแพ็ค ${n(existing.per_pack)} → ${n(item.perPack)}`);
      if (existing.packs !== item.packs) changes.push(`แพ็ค ${n(existing.packs)} → ${n(item.packs)}`);
      if (existing.owner !== item.owner) changes.push(`ผู้ดูแล → ${item.owner ?? "-"}`);
      if (existing.order_date !== item.orderDate) changes.push(`วันที่สั่งของ → ${item.orderDate ?? "(ว่าง)"}`);
      if (existing.arrive_date !== item.arriveDate) changes.push(`วันที่ของมาส่ง → ${item.arriveDate ?? "(ว่าง)"}`);
      if (!existing.in_sheet) changes.push("กลับมาอยู่ในชีต");
    }
    return { item, existing, changes, sortOrder };
  });

  const keys = new Set(items.map((i) => i.key));
  const gone = rows.filter((r) => r.in_sheet && !keys.has(r.sheet_key));
  const touched = plans.filter((p) => p.changes.length);
  const label = (i: SheetItem) => `${i.section} ${i.code ?? i.name}`;
  const preview: SupplySheetPreview = {
    rows_in: items.length + skipped.length,
    matched: plans.filter((p) => p.existing).length,
    to_insert: plans.filter((p) => !p.existing).length,
    to_update: touched.filter((p) => p.existing).length + gone.length,
    skipped: skipped.length,
    null_count: items.filter((i) => i.minQty === null).length,
    duplicate_count: duplicates,
    sample_diff: [
      ...touched.map((p) => ({ name: label(p.item), changes: p.changes })),
      ...gone.map((r) => ({ name: `${r.section} ${r.code ?? r.name}`, changes: ["ไม่อยู่ในชีตแล้ว (เก็บไว้ ไม่ลบ)"] })),
    ].slice(0, 40),
    skipped_rows: skipped,
    missing_from_sheet: gone.map((r) => `${r.section} ${r.code ?? r.name}`),
  };
  return { preview, plans, gone };
}

/** DryRun: what a sync would change, without writing. */
export async function previewSupplySheetSync(): Promise<SupplySheetPreview> {
  return (await planSync(pool, false)).preview;
}

/** Applies the sync in one transaction; every quantity change is logged. */
export async function applySupplySheetSync(): Promise<SupplySheetPreview> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { preview, plans, gone } = await planSync(client, true);
    for (const { item, existing, changes, sortOrder } of plans) {
      const values = [item.section, item.owner, item.name, item.code, item.perPack, item.packs, item.qty, item.minQty, item.orderDate, item.arriveDate, sortOrder];
      if (!existing) {
        const {
          rows: [created],
        } = await client.query<{ id: string }>(
          `INSERT INTO supplies (section, owner, name, code, per_pack, packs, qty, min_qty, order_date, arrive_date, sort_order, sheet_key, in_sheet, sheet_synced_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, now()) RETURNING id`,
          [...values, item.key],
        );
        await client.query("INSERT INTO supply_stock_log (supply_id, qty_before, qty_after, reason) VALUES ($1, 0, $2, $3)", [
          created.id,
          item.qty,
          "เพิ่มจาก Google Sheet",
        ]);
        continue;
      }
      await client.query(
        `UPDATE supplies SET section = $1, owner = $2, name = $3, code = $4, per_pack = $5, packs = $6, qty = $7, min_qty = $8,
           order_date = $9, arrive_date = $10, sort_order = $11, in_sheet = true, sheet_synced_at = now()
         WHERE id = $12`,
        [...values, existing.id],
      );
      if (changes.length && existing.qty !== item.qty) {
        await client.query("INSERT INTO supply_stock_log (supply_id, qty_before, qty_after, reason) VALUES ($1, $2, $3, $4)", [
          existing.id,
          existing.qty,
          item.qty,
          "ซิงค์จาก Google Sheet",
        ]);
      }
    }
    if (gone.length) {
      await client.query("UPDATE supplies SET in_sheet = false WHERE id = ANY($1::uuid[])", [gone.map((r) => r.id)]);
    }
    await client.query("COMMIT");
    return preview;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
