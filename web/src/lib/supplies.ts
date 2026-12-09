import { pool } from "@/lib/db";

/** One packing supply (box size, bubble bag, tape...) as last synced from the Google Sheet. */
export type Supply = {
  id: string;
  section: string;
  owner: string | null;
  name: string;
  code: string | null;
  perPack: number | null;
  packs: number | null;
  qty: number;
  /** "คงเหลือ" as last read from the sheet; differs from qty after เพิ่ม/ลด on the website. */
  sheetQty: number | null;
  minQty: number | null;
  /** Cost per piece in baht, from the sheet column K. */
  cost: number | null;
  /** Where the stock is kept, from the sheet column I "ตำแหน่งเก็บ". */
  storageLocation: string | null;
  orderDate: string | null;
  arriveDate: string | null;
  imageUrl: string | null;
  inSheet: boolean;
  sheetSyncedAt: string | null;
};

type SupplyRow = {
  id: string;
  section: string;
  owner: string | null;
  name: string;
  code: string | null;
  per_pack: number | null;
  packs: number | null;
  qty: number;
  sheet_qty: number | null;
  min_qty: number | null;
  cost: number | null;
  storage_location: string | null;
  order_date: string | null;
  arrive_date: string | null;
  image_url: string | null;
  in_sheet: boolean;
  sheet_synced_at: Date | null;
};

export async function listSupplies(q: string): Promise<Supply[]> {
  const { rows } = await pool.query<SupplyRow>(
    `SELECT id, section, owner, name, code, per_pack, packs, qty, sheet_qty, min_qty, cost::float8 AS cost, storage_location, order_date, arrive_date, image_url, in_sheet, sheet_synced_at
     FROM supplies
     WHERE $1 = '' OR name ILIKE $2 OR code ILIKE $2 OR section ILIKE $2
     ORDER BY in_sheet DESC, sort_order, name`,
    [q, `%${q}%`],
  );
  return rows.map((r) => ({
    id: r.id,
    section: r.section,
    owner: r.owner,
    name: r.name,
    code: r.code,
    perPack: r.per_pack,
    packs: r.packs,
    qty: r.qty,
    sheetQty: r.sheet_qty,
    minQty: r.min_qty,
    cost: r.cost,
    storageLocation: r.storage_location,
    orderDate: r.order_date,
    arriveDate: r.arrive_date,
    imageUrl: r.image_url,
    inSheet: r.in_sheet,
    sheetSyncedAt: r.sheet_synced_at?.toISOString() ?? null,
  }));
}

export const SUPPLY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
