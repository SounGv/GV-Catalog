-- GV Catalog schema.
-- Run via `npm run db:migrate` (web/db/migrate.mjs). Safe to re-run: every
-- statement is idempotent (CREATE TABLE/INDEX IF NOT EXISTS).

-- gen_random_uuid() lives here on older Postgres; harmless no-op on versions
-- (16+) that already ship it in core.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS products (
  sku text PRIMARY KEY,
  name text NOT NULL DEFAULT '',
  brand text NOT NULL DEFAULT 'Other' CHECK (brand IN ('UGREEN', 'Fantech', 'Other')),
  category text,
  gtin text,
  model text,
  color text,
  image_url text,
  weight_g numeric,
  length_cm numeric,
  width_cm numeric,
  height_cm numeric,
  product_type text,
  spu text,
  -- Original merchant "created" timestamp from the BigSeller export; kept as text
  -- since the source gives no timezone and we only ever display it, never sort by it.
  merchant_created_at text,
  needs_review text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS products_brand_idx ON products (brand);
CREATE INDEX IF NOT EXISTS products_category_idx ON products (category);

-- Free-text note an admin updates whenever the physical package changes
-- between incoming lots even though the barcode stayed the same (e.g. box
-- got noticeably thinner) — lets receiving staff see "this lot is expected
-- to look different" instead of filing an unnecessary discrepancy report.
ALTER TABLE products ADD COLUMN IF NOT EXISTS current_lot_note text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS current_lot_updated_at timestamptz;

-- Pieces per carton, sourced from the merchant SKU export's "Carton" unit
-- conversion rule — used for warehouse packing/labeling (e.g. the box-label
-- print tool). Null means unknown, not zero.
ALTER TABLE products ADD COLUMN IF NOT EXISTS qty_per_carton integer;
-- How the unit is packed: 'box' (กล่อง), 'pouch' (ซอง) or 'both' (กล่อง+ซอง); null = not set yet. Shown as a corner badge on the catalog card.
ALTER TABLE products ADD COLUMN IF NOT EXISTS package_kind text;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_package_kind_check;
ALTER TABLE products ADD CONSTRAINT products_package_kind_check CHECK (package_kind IN ('box', 'pouch', 'both'));

-- Alternate barcodes some big offline retail chains (COM7, IT City, Jaymart,
-- AIS, OfficeMate, etc.) require printed on the package before shipment,
-- distinct from the default barcode in products.gtin. `retailer` is free
-- text (not a CHECK enum) since new chains get added over time without a
-- migration; the admin UI offers the common names as suggestions only.
CREATE TABLE IF NOT EXISTS product_barcodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL REFERENCES products (sku) ON DELETE CASCADE,
  retailer text NOT NULL,
  barcode text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sku, retailer)
);

CREATE INDEX IF NOT EXISTS product_barcodes_sku_idx ON product_barcodes (sku);

-- The catalog and admin product search both do `column ILIKE '%term%'`,
-- which a plain btree index can't help with (no fixed prefix to seek on) —
-- it falls back to a full table scan on every keystroke-triggered search as
-- the table grows. pg_trgm's GIN indexes make ILIKE substring matches use an
-- index scan instead.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS products_sku_trgm_idx ON products USING gin (sku gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_name_trgm_idx ON products USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_model_trgm_idx ON products USING gin (model gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_gtin_trgm_idx ON products USING gin (gtin gin_trgm_ops);

-- Reference package photos per SKU: the fixed 6-angle set
-- (front/back/barcode/thai_label/top/bottom) plus a separate "unit" photo of
-- the device itself. One current photo per (sku, angle) — re-uploading
-- replaces it; no version history yet (see README's "package history" note
-- for a possible later addition).
CREATE TABLE IF NOT EXISTS product_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL REFERENCES products (sku) ON DELETE CASCADE,
  angle text NOT NULL CHECK (angle IN ('front', 'back', 'barcode', 'thai_label', 'top', 'bottom', 'unit')),
  url text NOT NULL,
  -- Which choice the admin made on that upload (README's photo-intake
  -- requirement) — kept for reference, not re-derived from the image.
  background_removed boolean NOT NULL DEFAULT false,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sku, angle)
);

-- Migrating an already-created table: CREATE TABLE IF NOT EXISTS above won't
-- add a column to a table that already exists, so add it explicitly.
ALTER TABLE product_photos ADD COLUMN IF NOT EXISTS background_removed boolean NOT NULL DEFAULT false;
-- The production lot this photo shows (packaging can change between lots). Free text, optional.
ALTER TABLE product_photos ADD COLUMN IF NOT EXISTS lot text;
-- 'dimensions': the box photo with its measured size drawn on (measuring screen).
ALTER TABLE product_photos DROP CONSTRAINT IF EXISTS product_photos_angle_check;
ALTER TABLE product_photos ADD CONSTRAINT product_photos_angle_check
  CHECK (angle IN ('front', 'back', 'barcode', 'thai_label', 'top', 'bottom', 'unit', 'dimensions'));

-- Receiving-discrepancy reports ("ของที่รับมาไม่ตรงรูป") filed by warehouse staff
-- against a SKU, reviewed by an admin. Report photo attachments are still
-- deferred (separate from the package reference photos above).
CREATE TABLE IF NOT EXISTS discrepancy_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL REFERENCES products (sku) ON DELETE CASCADE,
  lot text,
  reporter_name text NOT NULL,
  issue_type text NOT NULL CHECK (issue_type IN ('box_or_hangtab', 'label_or_barcode', 'other')),
  detail text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed')),
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS discrepancy_reports_sku_idx ON discrepancy_reports (sku);
CREATE INDEX IF NOT EXISTS discrepancy_reports_status_idx ON discrepancy_reports (status);

-- Holds one parsed-but-not-yet-committed Excel upload between the "preview"
-- and "confirm" steps of Import Excel. Needed because the app runs on
-- Vercel serverless: there is no shared disk between the upload request and
-- the later confirm request, so the parsed rows have to live somewhere both
-- requests can reach — here, instead of a local temp file.
CREATE TABLE IF NOT EXISTS import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename text NOT NULL,
  rows jsonb NOT NULL,
  insert_count int NOT NULL,
  update_count int NOT NULL,
  review_skus text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied')),
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz
);

-- Keeps `updated_at` honest on every UPDATE, regardless of which admin code path
-- performed it — a trigger can't be forgotten the way a manual `SET updated_at`
-- in each query can.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS products_set_updated_at ON products;
CREATE TRIGGER products_set_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- Packaging-supply stock (warranty/MOK stickers, pouches, hooks, tape...) with a
-- photo and a current quantity per item. `qty` is the live number; every change
-- is also appended to sticker_stock_log so "who/when/how much" stays traceable.
CREATE TABLE IF NOT EXISTS stickers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  detail text,
  image_url text,
  qty integer NOT NULL DEFAULT 0,
  note text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sticker_stock_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sticker_id uuid NOT NULL REFERENCES stickers (id) ON DELETE CASCADE,
  qty_before integer NOT NULL,
  qty_after integer NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sticker_stock_log_sticker_idx ON sticker_stock_log (sticker_id, created_at DESC);

DROP TRIGGER IF EXISTS stickers_set_updated_at ON stickers;
CREATE TRIGGER stickers_set_updated_at
  BEFORE UPDATE ON stickers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- Scan-to-pack: staff scan each unit against one branch's share of a customer PO
-- file before it goes into the carton. "Scanned" is never stored as a number —
-- it is always count(scan_events WHERE result = 'counted') per pack line, so the
-- total can't drift from the audit trail.
CREATE TABLE IF NOT EXISTS pack_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer text NOT NULL,
  source_file text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A display name and a short note staff can edit after the job is created.
ALTER TABLE pack_jobs ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE pack_jobs ADD COLUMN IF NOT EXISTS note text;

CREATE TABLE IF NOT EXISTS pack_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES pack_jobs (id) ON DELETE CASCADE,
  branch text NOT NULL,
  branch_name text NOT NULL DEFAULT '',
  po_number text,
  trb text,
  part text NOT NULL,
  sku text,
  description text NOT NULL DEFAULT '',
  -- Barcodes that count for this line: the customer's barcode when the PO has one,
  -- otherwise the system GTIN. `gtin` is kept only to explain a rejected scan.
  barcodes text[] NOT NULL,
  gtin text,
  qty_required integer NOT NULL CHECK (qty_required > 0)
);
CREATE INDEX IF NOT EXISTS pack_lines_job_branch_idx ON pack_lines (job_id, branch);

CREATE TABLE IF NOT EXISTS scan_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES pack_jobs (id) ON DELETE CASCADE,
  branch text NOT NULL,
  barcode text NOT NULL,
  pack_line_id uuid REFERENCES pack_lines (id) ON DELETE CASCADE,
  result text NOT NULL CHECK (result IN ('counted', 'over', 'unknown', 'ambiguous')),
  scanned_by text,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  station_id text,
  clip_offset_sec numeric
);
CREATE INDEX IF NOT EXISTS scan_events_job_branch_idx ON scan_events (job_id, branch, scanned_at DESC);
CREATE INDEX IF NOT EXISTS scan_events_counted_idx ON scan_events (pack_line_id) WHERE result = 'counted';

-- A branch is closed while it has a closure row with reopened_at IS NULL.
CREATE TABLE IF NOT EXISTS branch_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES pack_jobs (id) ON DELETE CASCADE,
  branch text NOT NULL,
  closed_by text,
  closed_at timestamptz NOT NULL DEFAULT now(),
  reopened_by text,
  reopened_at timestamptz,
  reopen_reason text
);
CREATE UNIQUE INDEX IF NOT EXISTS branch_closures_one_open_idx ON branch_closures (job_id, branch) WHERE reopened_at IS NULL;

-- Evidence video recorded at the packing station: the file name (saved on the
-- station's own disk) and the second within it at which this barcode was read.
ALTER TABLE scan_events ADD COLUMN IF NOT EXISTS video_file text;

-- Who is packing a branch right now: one holder per branch, one branch per
-- station per job. Nobody else can open, scan, close or reopen a held branch.
-- Released only by the holder (switching branch, closing it, or "leave");
-- never by timeout. The same station or the same scanner name may return to it.
CREATE TABLE IF NOT EXISTS branch_claims (
  job_id uuid NOT NULL REFERENCES pack_jobs (id) ON DELETE CASCADE,
  branch text NOT NULL,
  station_id text NOT NULL,
  claimed_by text NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, branch)
);
CREATE UNIQUE INDEX IF NOT EXISTS branch_claims_station_idx ON branch_claims (job_id, station_id);

-- "แก้ไขจำนวน" (remove a piece from the box): the line's latest counted scan
-- becomes 'removed' and records who took it out and when. Counts only ever
-- use result = 'counted', so it simply stops counting; the row stays for the report.
ALTER TABLE scan_events ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE scan_events ADD COLUMN IF NOT EXISTS removed_by text;
ALTER TABLE scan_events DROP CONSTRAINT IF EXISTS scan_events_result_check;
ALTER TABLE scan_events ADD CONSTRAINT scan_events_result_check CHECK (result IN ('counted', 'over', 'unknown', 'ambiguous', 'removed'));

-- Sticker stock synced one way from the team's Google Sheet ("plan sticker" tab,
-- CSV link in env STICKER_SHEET_CSV_URL): the latest weekly count and its date,
-- the raw cell when it is not a plain number, and the order / incoming notes.
ALTER TABLE stickers ADD COLUMN IF NOT EXISTS counted_on date;
ALTER TABLE stickers ADD COLUMN IF NOT EXISTS count_text text;
ALTER TABLE stickers ADD COLUMN IF NOT EXISTS order_note text;
ALTER TABLE stickers ADD COLUMN IF NOT EXISTS incoming_note text;
ALTER TABLE stickers ADD COLUMN IF NOT EXISTS sheet_synced_at timestamptz;

-- Pick locations (ตำแหน่งหยิบ) mirrored from BigSeller's shelf data. BigSeller-Inventory
-- already scrapes the shelf page into the Google Sheet tab DB_LOCATION_CURRENT; the
-- receiving tools read this table instead of a copy baked into their HTML.
CREATE TABLE IF NOT EXISTS pick_locations (
  sku text NOT NULL,
  position text NOT NULL,
  position_type text,
  area text,
  warehouse text,
  source_updated_at text,
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sku, position)
);

-- Stock per pick location (สต็อกตำแหน่ง) for the warehouse map (public/tools/warehouse-map). Staff upload
-- BigSeller's "สต็อกตำแหน่ง_*.xlsx" export on the map page; each upload replaces the whole snapshot (one row per
-- SKU x position), and location_stock_imports keeps when and from which file it came.
CREATE TABLE IF NOT EXISTS location_stock (
  id bigserial PRIMARY KEY,
  sku text NOT NULL,
  gtin text,
  name text,
  warehouse text,
  area text,
  position text NOT NULL,
  position_type text,
  qty integer NOT NULL DEFAULT 0,
  locked integer NOT NULL DEFAULT 0,
  avail integer NOT NULL DEFAULT 0,
  unshelved integer NOT NULL DEFAULT 0,
  max_qty integer,
  min_qty integer
);
CREATE INDEX IF NOT EXISTS location_stock_position_idx ON location_stock (position);

CREATE TABLE IF NOT EXISTS location_stock_imports (
  id bigserial PRIMARY KEY,
  file_name text NOT NULL,
  file_date timestamptz,
  rows integer NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

-- Warehouse team shown on the warehouse map: who looks after (counts, refills) each floor plan.
-- Staff type the names on the map page themselves; nothing about them lives in the repo.
CREATE TABLE IF NOT EXISTS warehouse_staff (
  id bigserial PRIMARY KEY,
  scene text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Warehouse walk log from the map's "งานวันนี้" tab: refills and cycle counts (สุ่มนับ) per staff member.
-- Records only; BigSeller stock is not changed from here.
CREATE TABLE IF NOT EXISTS warehouse_task_log (
  id bigserial PRIMARY KEY,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Bangkok')::date,
  staff text NOT NULL,
  scene text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('count', 'refill')),
  position text NOT NULL,
  sku text,
  system_qty integer,
  counted_qty integer,
  filled_qty integer,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS warehouse_task_log_day_idx ON warehouse_task_log (day);
CREATE INDEX IF NOT EXISTS warehouse_task_log_position_idx ON warehouse_task_log (position, day);

-- Every position that exists in BigSeller (including ones with no SKU yet), from the last "นำเข้าตำแหน่ง_*.xlsx"
-- imported on the pick-locations page. The warehouse map draws only these positions, so a slot the drawing
-- assumes but BigSeller does not have is not shown.
CREATE TABLE IF NOT EXISTS warehouse_positions (
  code text PRIMARY KEY,
  area text,
  position_type text,
  sku_count integer NOT NULL DEFAULT 0,
  source_date text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Check jobs handed to a staff member from the warehouse map ("มอบหมายให้ไปเช็ก"): go to this position and count this SKU.
-- Done jobs keep their result in warehouse_task_log (kind 'count').
CREATE TABLE IF NOT EXISTS warehouse_assignments (
  id bigserial PRIMARY KEY,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Bangkok')::date,
  staff text NOT NULL,
  scene text NOT NULL,
  position text NOT NULL,
  sku text,
  note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);
CREATE INDEX IF NOT EXISTS warehouse_assignments_open_idx ON warehouse_assignments (status, day);

-- Scan-to-pick (/pick/[job]): one row per scan or manual action while picking a pack job
-- off the shelves. Picked = sum(qty) of counted scan/manual/undo rows (undo is -1);
-- short = sum(qty) of short rows (a negative row clears a shortage). `sku` holds the
-- pack line's sku, or its customer part code when the line has no sku.
CREATE TABLE IF NOT EXISTS pick_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES pack_jobs (id) ON DELETE CASCADE,
  sku text NOT NULL,
  barcode text,
  qty integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('scan', 'manual', 'short', 'undo')),
  result text NOT NULL CHECK (result IN ('counted', 'over', 'wrong', 'unknown')),
  position text,
  picked_by text,
  picked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pick_events_job_idx ON pick_events (job_id, sku);

-- Packing supplies (box sizes, bubble bags, clear tape, Lazada stickers) synced one way
-- from the team Google Sheet tab "แผ่น1" (CSV link in env SUPPLY_SHEET_CSV_URL).
-- The sheet is the master for quantities; sheet_key = table title + code (or name).
CREATE TABLE IF NOT EXISTS supplies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_key text NOT NULL UNIQUE,
  section text NOT NULL,
  owner text,
  name text NOT NULL,
  code text,
  per_pack integer,
  packs integer,
  qty integer NOT NULL DEFAULT 0,
  min_qty integer,
  order_date text,
  arrive_date text,
  image_url text,
  sort_order integer NOT NULL DEFAULT 0,
  in_sheet boolean NOT NULL DEFAULT true,
  sheet_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supply_stock_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supply_id uuid NOT NULL REFERENCES supplies (id) ON DELETE CASCADE,
  qty_before integer NOT NULL,
  qty_after integer NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- "คงเหลือ" as last read from the sheet. The sync only overwrites qty when the sheet's
-- number moved since then, so เพิ่ม/ลด made on the website are not lost.
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS sheet_qty integer;
-- Cost per piece in baht (sheet column K); value on hand = qty × cost.
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS cost numeric(12, 2);
-- "ตำแหน่งเก็บ" (sheet column I): where the stock is kept, free text, e.g. "ตึกGV28 ตึกป๋า19".
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS storage_location text;

CREATE INDEX IF NOT EXISTS supply_stock_log_supply_idx ON supply_stock_log (supply_id, created_at DESC);

DROP TRIGGER IF EXISTS supplies_set_updated_at ON supplies;
CREATE TRIGGER supplies_set_updated_at
  BEFORE UPDATE ON supplies
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
