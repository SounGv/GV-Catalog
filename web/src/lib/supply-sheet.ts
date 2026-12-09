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
 *   F order date · G arrival date · H minimum · K cost per piece (บาท, may have decimals).
 * A row with nothing in A (the totals row) is skipped; a row with a name but an empty E is a
 * new item with 0 left.
 *
 * Quantities: staff can also เพิ่ม/ลด on the website. So the sync only overwrites the website
 * quantity when the sheet's "คงเหลือ" has CHANGED since the last sync (sheet_qty remembers the
 * value last read). If someone edited the sheet, the sheet wins; if not, the website's +/-
 * are kept. Every quantity change is logged. Items are keyed by table title + code (or name when there is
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
  /** Cost per piece in baht (column K), e.g. 7.75. */
  cost: number | null;
  /** Where the stock is kept (column I "ตำแหน่งเก็บ"), free text. */
  location: string | null;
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
  /** Sheet number did not move but the website was changed with เพิ่ม/ลด: the website number is kept. */
  kept_web_qty: string[];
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
/** "7.75" / "1,320" → number; anything else → null. */
const money = (v: string | undefined) => {
  const s = (clean(v) ?? "").replace(/,/g, "");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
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
      // A trailing "สั่งกับพี่ใหม่" note after the bracket ("เทปใส (เบ้น,ใหม่) สั่งกับพี่โน็ต") is not part of
      // the section or the owner: drop it first so the section stays "เทปใส" and old items still match.
      const m = a.replace(/\s*สั่งกับ.*$/, "").match(/^(.*)\(([^()]*)\)\s*$/);
      section = (m ? m[1] : a.replace(/\s*สั่งกับ.*$/, "")).replace(/\s+/g, " ").trim();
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
    // A phone number jotted under a table ("n0884769450") is not an item.
    if (/^[a-z]?\d{9,}$/i.test(a.replace(/[\s-]/g, ""))) {
      skipped.push(`แถว ${rowNo}: ${a}`);
      return;
    }
    // A new item typed with its name only ("เทปชมพูรับเข้า") counts as 0 until someone fills E;
    // text in E that is not a number is skipped so it is never read as a wrong quantity.
    const qtyCell = clean(cells[4]);
    const qty = qtyCell === null ? 0 : whole(cells[4]);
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
      cost: money(cells[10]),
      location: clean(cells[8]),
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
  sheet_qty: number | null;
  min_qty: number | null;
  cost: number | null;
  storage_location: string | null;
  order_date: string | null;
  arrive_date: string | null;
  in_sheet: boolean;
};

type Plan = {
  item: SheetItem;
  existing: DbRow | undefined;
  changes: string[];
  sortOrder: number;
  /** Website quantity after the sync. */
  qtyAfter: number;
};

const n = (v: number | null) => (v === null ? "-" : v.toLocaleString("th-TH"));

async function planSync(db: Pick<PoolClient, "query">, lock: boolean) {
  const { items, skipped, duplicates } = await readSupplySheet();
  const { rows } = await db.query<DbRow>(
    `SELECT id, sheet_key, section, name, code, owner, per_pack, packs, qty, sheet_qty, min_qty, cost::float8 AS cost, storage_location, order_date, arrive_date, in_sheet
     FROM supplies${lock ? " FOR UPDATE" : ""}`,
  );
  const byKey = new Map(rows.map((r) => [r.sheet_key, r]));

  const plans: Plan[] = items.map((item, sortOrder) => {
    const existing = byKey.get(item.key);
    const changes: string[] = [];
    // The sheet only wins when its number moved since the last sync; otherwise keep the website's +/-.
    const sheetMoved = !existing || existing.sheet_qty === null || existing.sheet_qty !== item.qty;
    const qtyAfter = sheetMoved || !existing ? item.qty : existing.qty;
    if (!existing) changes.push(`เพิ่มใหม่ · คงเหลือ ${n(item.qty)}`);
    else {
      if (existing.qty !== qtyAfter) changes.push(`คงเหลือ ${n(existing.qty)} → ${n(qtyAfter)} (ยอดในชีตเปลี่ยน)`);
      else if (existing.sheet_qty !== item.qty) changes.push(`ยอดในชีต ${n(existing.sheet_qty)} → ${n(item.qty)} (ตรงกับเว็บอยู่แล้ว)`);
      if (existing.cost !== item.cost) changes.push(`ต้นทุน ${existing.cost ?? "-"} → ${item.cost ?? "-"} บาท/ชิ้น`);
      if (existing.min_qty !== item.minQty) changes.push(`ขั้นต่ำ ${n(existing.min_qty)} → ${n(item.minQty)}`);
      if (existing.name !== item.name) changes.push(`ชื่อ ${existing.name} → ${item.name}`);
      if (existing.per_pack !== item.perPack) changes.push(`ต่อแพ็ค ${n(existing.per_pack)} → ${n(item.perPack)}`);
      if (existing.packs !== item.packs) changes.push(`แพ็ค ${n(existing.packs)} → ${n(item.packs)}`);
      if (existing.owner !== item.owner) changes.push(`ผู้ดูแล → ${item.owner ?? "-"}`);
      if (existing.storage_location !== item.location) changes.push(`ตำแหน่งเก็บ ${existing.storage_location ?? "-"} → ${item.location ?? "-"}`);
      if (existing.order_date !== item.orderDate) changes.push(`วันที่สั่งของ → ${item.orderDate ?? "(ว่าง)"}`);
      if (existing.arrive_date !== item.arriveDate) changes.push(`วันที่ของมาส่ง → ${item.arriveDate ?? "(ว่าง)"}`);
      if (!existing.in_sheet) changes.push("กลับมาอยู่ในชีต");
    }
    return { item, existing, changes, sortOrder, qtyAfter };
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
    kept_web_qty: plans
      .filter((p) => p.existing && p.existing.sheet_qty === p.item.qty && p.existing.qty !== p.item.qty)
      .map((p) => `${label(p.item)}: เว็บ ${n(p.existing!.qty)} · ชีต ${n(p.item.qty)}`),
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
    for (const { item, existing, sortOrder, qtyAfter } of plans) {
      const values = [item.section, item.owner, item.name, item.code, item.perPack, item.packs, qtyAfter, item.minQty, item.orderDate, item.arriveDate, sortOrder, item.qty, item.cost, item.location];
      if (!existing) {
        const {
          rows: [created],
        } = await client.query<{ id: string }>(
          `INSERT INTO supplies (section, owner, name, code, per_pack, packs, qty, min_qty, order_date, arrive_date, sort_order, sheet_qty, cost, storage_location, sheet_key, in_sheet, sheet_synced_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, true, now()) RETURNING id`,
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
           order_date = $9, arrive_date = $10, sort_order = $11, sheet_qty = $12, cost = $13, storage_location = $14, in_sheet = true, sheet_synced_at = now()
         WHERE id = $15`,
        [...values, existing.id],
      );
      if (existing.qty !== qtyAfter) {
        await client.query("INSERT INTO supply_stock_log (supply_id, qty_before, qty_after, reason) VALUES ($1, $2, $3, $4)", [
          existing.id,
          existing.qty,
          qtyAfter,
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
