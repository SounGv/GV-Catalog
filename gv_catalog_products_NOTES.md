# gv_catalog_products.json — handoff notes

Source: `SKU_Merchant20261123081614197.xlsx` (BigSeller SKU Merchant export, 3,206 SKUs, pulled 2026-11-23).
`build_catalog_data.py` writes both `gv_catalog_products.json` and `web/data/products.json`. Live catalog reads Postgres via `npm run db:seed:products`.
Field mapping follows the Product data model in `_wireframe_extract/design_handoff_gv_catalog/README.md` ("Data Model" section), plus a few extra columns the "Add Product" photo-intake modal can pre-fill.

## Field mapping
| Output field | Source | Notes |
|---|---|---|
| `sku` | เลข SKU | Primary key. No duplicates found in the export. |
| `name` | ชื่อ SKU | Raw merchant listing name — README flags this as often needing a cleaner display name; left as-is here. |
| `brand` | derived | `"UGREEN"` if SKU/name contains UGREEN, `"Fantech"` if SKU starts with `FAN-` or name contains Fantech, else `"Other"`. The source "แบรนด์" column is 100% blank across all 2,937 rows — not usable. |
| `category` | หมวดหมู่ | `null` when blank or `"ไม่มีหมวดหมู่"`. |
| `gtin` | GTIN, falls back to บาร์โค้ด 1 | `null` if both are blank. |
| `model`, `color` | — | Left `null` on purpose. The export has no discrete columns for these and the raw name isn't consistent enough to split reliably without guessing — flag for manual cleanup or Cursor-side parsing. |
| `imageUrl` | Image URL | Merchant CDN URL (Shopee/BigSeller), per README to be used only as a placeholder until real photos are added. |
| `weightG`, `lengthCm`, `widthCm`, `heightCm` | น้ำหนักสุทธิ(g), ความยาว/กว้าง/สูง(cm) | `null` when the source value is 0 or blank (0 isn't a real measurement here). |
| `productType`, `spu`, `createdAt` | ประเภทSKU, เลข SPU, เวลาสร้าง | Kept for reference; `spu` groups color/size variants of the same base product if needed later. |
| `qtyPerCarton` | หน่วยเสริม n = Carton → กฎการแปลงหน่วย n | Pieces per carton when BigSeller has a Carton conversion slot. |
| `needsReview` | derived | `"missing_gtin"` and/or `"missing_image"` flags — mirrors the Import Excel modal's "rows needing manual review" step. |

## Counts (of 3,206 rows, 2026-11-23)
- Missing GTIN (and no barcode fallback): 352
- Missing image URL: 187
- No category assigned: 1,213
- Brand resolved as "Other" (not UGREEN/Fantech): 487
- With Carton qty: 1,607
- New SKUs vs 2026-09-22 export: 269 (none removed)

## Not done here
- No image files were fetched or generated — `imageUrl` values are the merchant's existing remote URLs only, per the README's "placeholders" note.
- No model/color extraction — flagged above, not guessed.
