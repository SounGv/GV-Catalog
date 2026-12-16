"""Build a clean product data file for the Cursor team from BigSeller's SKU Merchant export.

Maps xlsx columns to the Product data model defined in
_wireframe_extract/design_handoff_gv_catalog/README.md ("Data Model" section).

model/color are intentionally left null: the source export has no discrete
columns for them and the raw name is too inconsistent to parse reliably
without guessing (see README: name "often needs a cleaner display name").
"""
import json
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent
SRC_XLSX = ROOT / "SKU_Merchant20261123081614197.xlsx"
OUT_JSONS = (
    ROOT / "gv_catalog_products.json",
    ROOT / "web" / "data" / "products.json",
)


def to_float_or_none(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f > 0 else None


def to_int_or_none(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f <= 0 or not f.is_integer():
        return None
    return int(f)


def brand_of(sku, name):
    s = (sku or "").upper()
    n = (name or "").upper()
    if s.startswith("FAN-") or "FANTECH" in n:
        return "Fantech"
    if "UGREEN" in n or "UGREEN" in s:
        return "UGREEN"
    return "Other"


def qty_per_carton_of(col):
    """Pieces per Carton from BigSeller multi-unit conversion slots 1–5."""
    for n in range(1, 6):
        unit = col(f"หน่วยเสริม {n}")
        if not unit or str(unit).strip().lower() != "carton":
            continue
        return to_int_or_none(col(f"กฎการแปลงหน่วย {n}"))
    return None


def main():
    # read_only=False: this BigSeller export uses inlineStr cells; read_only
    # collapses them to a single header column and zero data rows.
    wb = openpyxl.load_workbook(SRC_XLSX, read_only=False, data_only=True)
    ws = wb["SKU"] if "SKU" in wb.sheetnames else wb.worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    headers = rows[0]
    idx = {h: i for i, h in enumerate(headers)}

    def col(r, name):
        return r[idx[name]] if name in idx else None

    products = []
    counts = {
        "total": 0,
        "missing_gtin": 0,
        "missing_image": 0,
        "missing_category": 0,
        "other_brand": 0,
        "with_carton": 0,
    }

    for r in rows[1:]:
        sku = col(r, "เลข SKU")
        if not sku:
            continue
        name = col(r, "ชื่อ SKU")
        category_raw = col(r, "หมวดหมู่")
        category = None if (not category_raw or category_raw == "ไม่มีหมวดหมู่") else category_raw
        gtin = col(r, "GTIN") or col(r, "บาร์โค้ด 1") or None
        image_url = col(r, "Image URL") or None
        brand = brand_of(sku, name)
        qty_per_carton = qty_per_carton_of(lambda name, _r=r: col(_r, name))

        needs_review = []
        if not gtin:
            needs_review.append("missing_gtin")
            counts["missing_gtin"] += 1
        if not image_url:
            needs_review.append("missing_image")
            counts["missing_image"] += 1
        if category is None:
            counts["missing_category"] += 1
        if brand == "Other":
            counts["other_brand"] += 1
        if qty_per_carton is not None:
            counts["with_carton"] += 1

        products.append({
            "sku": sku,
            "name": name,
            "brand": brand,
            "category": category,
            "gtin": gtin,
            "model": None,
            "color": None,
            "imageUrl": image_url,
            "weightG": to_float_or_none(col(r, "น้ำหนักสุทธิ(g)")),
            "lengthCm": to_float_or_none(col(r, "ความยาว(cm)")),
            "widthCm": to_float_or_none(col(r, "ความกว้าง(cm)")),
            "heightCm": to_float_or_none(col(r, "ความสูง(cm)")),
            "productType": col(r, "ประเภทSKU") or None,
            "spu": col(r, "เลข SPU") or None,
            "createdAt": col(r, "เวลาสร้าง") or None,
            "qtyPerCarton": qty_per_carton,
            "needsReview": needs_review,
        })
        counts["total"] += 1

    for out_json in OUT_JSONS:
        out_json.parent.mkdir(parents=True, exist_ok=True)
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump(products, f, ensure_ascii=False, indent=2)
        print("WROTE", out_json)

    print("TOTAL", counts["total"])
    print("MISSING_GTIN", counts["missing_gtin"])
    print("MISSING_IMAGE", counts["missing_image"])
    print("MISSING_CATEGORY", counts["missing_category"])
    print("OTHER_BRAND", counts["other_brand"])
    print("WITH_CARTON", counts["with_carton"])


if __name__ == "__main__":
    main()
