"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type HeaderNavProps = {
  pendingReports: number;
};

const NAV_ITEMS = [
  { href: "/", label: "แค็ตตาล็อก" },
  { href: "/admin/products", label: "จัดการสินค้า" },
  { href: "/admin/photo-station", label: "ถ่ายรูปแพ็กเกจ" },
  { href: "/stickers", label: "สต็อกสติกเกอร์" },
  { href: "/supplies", label: "อุปกรณ์แพ็ค" },
];

/**
 * Static offline tools (plain HTML/JS under public/tools/, no server logic)
 * open in a new tab rather than through the Next.js router — they're not
 * app routes, and a new tab keeps the catalog open for staff to switch back to.
 */
/** Report submenu: discrepancy reports, then each store's scan history (static page, same tab). */
const REPORT_LINKS = [
  { href: "/admin/reports", label: "รายงานความต่าง", badge: true },
  { href: "/tools/shared/scan-report.html?customer=Jaymart", label: "ประวัติยิงสแกน · Jaymart" },
  { href: "/tools/shared/scan-report.html?customer=ITCity", label: "ประวัติยิงสแกน · IT City" },
  { href: "/tools/shared/scan-report.html?customer=Com7", label: "ประวัติยิงสแกน · Com7" },
  { href: "/docs/system-summary.html", label: "สรุประบบแปลงไฟล์ PO" },
];

/** Product barcode sticker printing: its own menu item (not under the PO converters). Static page, opens in a new tab like the other tools. */
const STICKER_PRINT = { href: "/tools/sticker-print/index.html", label: "พิมพ์สติกเกอร์สินค้า" };
/** Warehouse map: whole-warehouse positions and stock, used by every team, so its own top-level item. */
const WAREHOUSE_MAP = { href: "/tools/warehouse-map/index.html", label: "ผังคลังและสต็อก" };
const TOP_STATIC = [STICKER_PRINT, WAREHOUSE_MAP];

const STATIC_TOOLS = [
  { href: "/tools/model-print/index.html", label: "พิมพ์ชื่อรุ่น (สติกเกอร์)" },
  { href: "/tools/switch-print/index.html", label: "พิมพ์สติกเกอร์สวิตช์" },
  { href: "/tools/jaymart/branch-order-validator.html", label: "แปลงไฟล์ PO Jaymart" },
  { href: "/tools/ais/gv-po-label-system.html", label: "แปลงไฟล์ PO AIS" },
  { href: "/tools/itcity/index.html", label: "แปลงไฟล์ PO IT City" },
  { href: "/tools/officemate/GV-OfficeMate-PDF-to-Excel.html", label: "แปลงไฟล์ PO OfficeMate" },
  { href: "/tools/com-7/index.html", label: "ตรวจบาร์โค้ด PO Com7" },
  { href: "/tools/box-label/label_print_edit.html", label: "พิมพ์ใบแปะกล่อง" },
  { href: "/tools/carton-note/index.html", label: "ใบแปะลัง · ข้อความ (ส่งที่ / เข้างาน)" },
  { href: "/tools/print-agent/index.html", label: "ดาวน์โหลดโปรแกรมพิมพ์ (TSC TE210)" },
];

/** Shipping (จัดส่ง) tools — forms handed to the carrier; its own menu. */
const SHIPPING_TOOLS = [
  { href: "/tools/itcity-ship/index.html", label: "ใบส่งสาขา IT City (ฟอร์ม ORDER ขนส่ง)" },
  { href: "/tools/doc-return/index.html", label: "ใบแปะนำเอกสารกลับ 4×6 (DHL)" },
];

/** Receiving department (ฝ่ายรับเข้า) tools — its own menu, separate from the PO converters. */
const RECEIVING_TOOLS = [
  { href: "/tools/receiving/packinglist-converter.html", label: "แปลง Packing List · ใบแปะลัง", external: true },
  { href: "/tools/receiving/label-reprint.html", label: "พิมพ์ใบแปะลัง · พิมพ์เพิ่ม/แก้งาน", external: true },
  { href: "/receiving/pick-locations", label: "ตำแหน่งหยิบ · ซิงค์จาก BigSeller", external: false },
];

/**
 * Offline warehouse / PO Trace — new workflow from the GV PO Trace plan.
 * The PO Trace page is an interactive mockup (sample data) until the live
 * backend ships; pack + warehouse map are already live.
 */
const WAREHOUSE_TOOLS = [
  { href: "/tools/po-trace/index.html", label: "หยิบของก่อน (ไม่ผ่าน Wave)", external: true },
  { href: "/pack", label: "ยิงสแกนลงลัง", external: false },
  { href: "/tools/position-label/index.html", label: "พิมพ์ป้ายตำแหน่ง (ติดชั้น / ติดพื้น)", external: true },
];

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Nav links, merged into the single site header. No login gate — every
 * staff member sees the same nav. A client component because active-link
 * highlighting needs the current pathname and the mobile menu needs
 * open/close state.
 */
export function HeaderNav({ pendingReports }: HeaderNavProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<"" | "reports" | "receiving" | "warehouse" | "shipping" | "tools">("");
  const menuRef = useRef<HTMLDivElement>(null);

  // A submenu closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!openMenu) return;
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpenMenu("");
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu("");
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  function isActive(href: string) {
    return href === "/" ? pathname === "/" : pathname.startsWith(href);
  }

  function reportsBadge(href: string) {
    if (href !== "/admin/reports" || pendingReports === 0) return null;
    return (
      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-medium text-white">
        {pendingReports}
      </span>
    );
  }

  return (
    <div className="relative flex flex-1 items-center justify-between gap-4">
      <nav className="hidden items-center gap-6 md:flex">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={
              isActive(item.href)
                ? "flex items-center gap-1.5 whitespace-nowrap border-b-2 border-[#cdeb03] py-1 text-base font-semibold text-[#cdeb03]"
                : "flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-1 text-base text-[#d6e3ec] hover:text-white"
            }
          >
            {item.label}
            {reportsBadge(item.href)}
          </Link>
        ))}
        {TOP_STATIC.map((link) => (
          <a
            key={link.href}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-1 text-base text-[#d6e3ec] hover:text-white"
          >
            {link.label}
          </a>
        ))}
        <div ref={menuRef} className="flex items-center gap-6">
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "reports" ? "" : "reports"))}
              aria-haspopup="menu"
              aria-expanded={openMenu === "reports"}
              className={`flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 py-1 text-base ${isActive("/admin/reports") ? "border-[#cdeb03] font-semibold text-[#cdeb03]" : "border-transparent text-[#d6e3ec] hover:text-white"}`}
            >
              รายงาน
              {pendingReports > 0 ? reportsBadge("/admin/reports") : null}
              <Chevron open={openMenu === "reports"} />
            </button>
            {openMenu === "reports" ? (
              <div role="menu" className="absolute top-full right-0 z-30 mt-2 flex min-w-64 flex-col rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--shadow-sm)]">
                {REPORT_LINKS.map((link) => (
                  <a key={link.href} role="menuitem" href={link.href} onClick={() => setOpenMenu("")} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-3 py-2 text-base text-accent hover:bg-accent-soft">
                    {link.label}
                    {link.badge ? reportsBadge("/admin/reports") : null}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "receiving" ? "" : "receiving"))}
              aria-haspopup="menu"
              aria-expanded={openMenu === "receiving"}
              className="flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-1 text-base text-[#d6e3ec] hover:text-white"
            >
              ฝ่ายรับเข้า
              <Chevron open={openMenu === "receiving"} />
            </button>
            {openMenu === "receiving" ? (
              <div role="menu" className="absolute top-full right-0 z-30 mt-2 flex min-w-64 flex-col rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--shadow-sm)]">
                {RECEIVING_TOOLS.map((tool) => (
                  <a key={tool.href} role="menuitem" href={tool.href} {...(tool.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => setOpenMenu("")} className="flex min-h-11 items-center rounded-md px-3 py-2 text-base text-accent hover:bg-accent-soft">
                    {tool.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "warehouse" ? "" : "warehouse"))}
              aria-haspopup="menu"
              aria-expanded={openMenu === "warehouse"}
              className={`flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 py-1 text-base ${isActive("/pack") ? "border-[#cdeb03] font-semibold text-[#cdeb03]" : "border-transparent text-[#d6e3ec] hover:text-white"}`}
            >
              คลังออฟไลน์
              <Chevron open={openMenu === "warehouse"} />
            </button>
            {openMenu === "warehouse" ? (
              <div role="menu" className="absolute top-full right-0 z-30 mt-2 flex min-w-64 flex-col rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--shadow-sm)]">
                {WAREHOUSE_TOOLS.map((tool) => (
                  <a key={tool.href} role="menuitem" href={tool.href} {...(tool.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => setOpenMenu("")} className="flex min-h-11 items-center rounded-md px-3 py-2 text-base text-accent hover:bg-accent-soft">
                    {tool.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "shipping" ? "" : "shipping"))}
              aria-haspopup="menu"
              aria-expanded={openMenu === "shipping"}
              className="flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-1 text-base text-[#d6e3ec] hover:text-white"
            >
              จัดส่ง
              <Chevron open={openMenu === "shipping"} />
            </button>
            {openMenu === "shipping" ? (
              <div role="menu" className="absolute top-full right-0 z-30 mt-2 flex min-w-64 flex-col rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--shadow-sm)]">
                {SHIPPING_TOOLS.map((tool) => (
                  <a key={tool.href} role="menuitem" href={tool.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu("")} className="flex min-h-11 items-center rounded-md px-3 py-2 text-base text-accent hover:bg-accent-soft">
                    {tool.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "tools" ? "" : "tools"))}
              aria-haspopup="menu"
              aria-expanded={openMenu === "tools"}
              className="flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-1 text-base text-[#d6e3ec] hover:text-white"
            >
              เครื่องมือ
              <Chevron open={openMenu === "tools"} />
            </button>
            {openMenu === "tools" ? (
              <div role="menu" className="absolute top-full right-0 z-30 mt-2 flex min-w-64 flex-col rounded-[10px] border border-line bg-surface p-1.5 shadow-[var(--shadow-sm)]">
                {STATIC_TOOLS.map((tool) => (
                  <a key={tool.href} role="menuitem" href={tool.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu("")} className="flex min-h-11 items-center rounded-md px-3 py-2 text-base text-accent hover:bg-accent-soft">
                    {tool.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </nav>

      <button
        type="button"
        onClick={() => setMobileOpen((o) => !o)}
        aria-label="เมนู"
        aria-expanded={mobileOpen}
        className="flex h-10 w-10 items-center justify-center rounded-md border border-white/30 text-white md:hidden"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
        </svg>
      </button>

      {mobileOpen ? (
        <div className="absolute top-full right-0 left-0 z-30 flex max-h-[calc(100dvh-5rem)] flex-col gap-1 overflow-y-auto overscroll-contain rounded-b-[10px] border-b border-line bg-surface p-3 pb-6 shadow-[var(--shadow-sm)] md:hidden">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={
                isActive(item.href)
                  ? "flex items-center justify-between rounded-md bg-accent-soft px-3 py-2 text-base font-semibold text-accent"
                  : "flex items-center justify-between rounded-md px-3 py-2 text-base text-accent"
              }
            >
              {item.label}
              {reportsBadge(item.href)}
            </Link>
          ))}
          {TOP_STATIC.map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" onClick={() => setMobileOpen(false)} className="flex items-center justify-between rounded-md px-3 py-2 text-base text-accent">
              {link.label}
            </a>
          ))}
          <p className="px-3 pt-2 text-sm text-muted">รายงาน</p>
          {REPORT_LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className="flex items-center justify-between rounded-md px-3 py-2 text-base text-accent">
              {link.label}
              {link.badge ? reportsBadge("/admin/reports") : null}
            </a>
          ))}
          <p className="px-3 pt-2 text-sm text-muted">ฝ่ายรับเข้า</p>
          {RECEIVING_TOOLS.map((tool) => (
            <a key={tool.href} href={tool.href} {...(tool.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => setMobileOpen(false)} className="flex items-center justify-between rounded-md px-3 py-2 text-base text-accent">
              {tool.label}
            </a>
          ))}
          <p className="px-3 pt-2 text-sm text-muted">คลังออฟไลน์</p>
          {WAREHOUSE_TOOLS.map((tool) => (
            <a key={tool.href} href={tool.href} {...(tool.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => setMobileOpen(false)} className="flex items-center justify-between rounded-md px-3 py-2 text-base text-accent">
              {tool.label}
            </a>
          ))}
          <p className="px-3 pt-2 text-sm text-muted">จัดส่ง</p>
          {SHIPPING_TOOLS.map((tool) => (
            <a key={tool.href} href={tool.href} target="_blank" rel="noopener noreferrer" onClick={() => setMobileOpen(false)} className="flex items-center justify-between rounded-md px-3 py-2 text-base text-accent">
              {tool.label}
            </a>
          ))}
          <p className="px-3 pt-2 text-sm text-muted">เครื่องมือ</p>
          {STATIC_TOOLS.map((tool) => (
            <a
              key={tool.href}
              href={tool.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-between rounded-md px-3 py-2 text-base text-accent"
            >
              {tool.label}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
