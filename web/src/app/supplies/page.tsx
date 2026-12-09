import Image from "next/image";
import { SupplyArt } from "@/components/supply-art";
import { SupplyQuickAdjust } from "@/components/supply-quick-adjust";
import { SupplyPhotoUpload } from "@/components/supply-photo-upload";
import { SupplySheetSync } from "@/components/supply-sheet-sync";
import { listSupplies, type Supply } from "@/lib/supplies";

type SuppliesPageProps = {
  searchParams: Promise<{ q?: string; low?: string }>;
};

/** The sheet's edit link, built from the CSV link in env (the repo is public, so no sheet id here). */
function sheetEditUrl(): string | null {
  const id = process.env.SUPPLY_SHEET_CSV_URL?.match(/\/spreadsheets\/d\/([\w-]+)/)?.[1];
  return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null;
}
const th = (n: number) => n.toLocaleString("th-TH");
const baht = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const isLow = (s: Supply) => s.minQty !== null && s.qty < s.minQty;

function status(s: Supply): { tone: string; text: string } {
  if (s.minQty === null) return { tone: "bg-neutral-100 text-muted", text: "ยังไม่ตั้งขั้นต่ำ" };
  if (s.qty < s.minQty) return { tone: "bg-red-50 text-red-700", text: "⚠ ต่ำกว่าขั้นต่ำ" };
  if (s.qty < s.minQty * 1.3) return { tone: "bg-amber-50 text-amber-800", text: "ใกล้ขั้นต่ำ" };
  return { tone: "bg-accent-soft text-accent", text: "✓ พอใช้" };
}

export default async function SuppliesPage({ searchParams }: SuppliesPageProps) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const onlyLow = params.low === "1";
  const all = await listSupplies(q);
  const supplies = onlyLow ? all.filter(isLow) : all;
  const lowCount = all.filter(isLow).length;
  const sheetUrl = sheetEditUrl();
  const totalValue = all.reduce((sum, s) => sum + (s.cost !== null ? s.qty * s.cost : 0), 0);
  const noCost = all.filter((s) => s.inSheet && s.cost === null).length;
  const lastSynced = all.reduce<string | null>((latest, s) => (s.sheetSyncedAt && (!latest || s.sheetSyncedAt > latest) ? s.sheetSyncedAt : latest), null);

  const sections: { name: string; owner: string | null; items: Supply[] }[] = [];
  for (const s of supplies) {
    const key = s.inSheet ? s.section : "ไม่อยู่ในชีตแล้ว";
    let group = sections.find((g) => g.name === key);
    if (!group) sections.push((group = { name: key, owner: s.inSheet ? s.owner : null, items: [] }));
    group.items.push(s);
  }

  return (
    <main className="mx-auto flex max-w-[1680px] flex-col gap-4 px-4 py-8 md:px-8 lg:px-12 xl:px-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">อุปกรณ์แพ็ค</h1>
          <p className="text-base text-muted">
            กล่อง · บับเบิ้ล · เทปใส · สติ๊กเกอร์ — {th(all.length)} รายการ
            {lowCount ? <span className="text-red-600"> · ต่ำกว่าขั้นต่ำ {lowCount} รายการ</span> : null}
          </p>
          <p className="text-sm text-muted tabular-nums">
            มูลค่าคงเหลือรวม ฿{th(Math.round(totalValue))}
            {noCost ? ` · ยังไม่มีต้นทุน ${noCost} รายการ` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SupplySheetSync
            lastSynced={lastSynced ? new Date(lastSynced).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" }) : null}
          />
          {sheetUrl ? (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center rounded-[10px] bg-accent px-4 text-base font-medium text-white"
            >
              แก้ยอดในชีต ↗
            </a>
          ) : null}
        </div>
      </div>

      <form action="/supplies" method="get" className="flex flex-wrap gap-2">
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="ค้นหาไซส์ / โค้ด เช่น K1, BBP-26"
          className="h-11 w-full max-w-md rounded-[10px] border border-line bg-surface px-3 text-base outline-none focus:border-accent"
        />
        {onlyLow ? <input type="hidden" name="low" value="1" /> : null}
        <button type="submit" className="h-11 rounded-[10px] border border-line px-4 text-base">
          ค้นหา
        </button>
        <a
          href={onlyLow ? `/supplies${q ? `?q=${encodeURIComponent(q)}` : ""}` : `/supplies?low=1${q ? `&q=${encodeURIComponent(q)}` : ""}`}
          className={
            "inline-flex h-11 items-center rounded-[10px] border px-4 text-base " +
            (onlyLow ? "border-neutral-900 bg-neutral-900 text-white" : "border-line")
          }
        >
          เฉพาะที่ต้องสั่ง ({lowCount})
        </a>
      </form>

      {all.length === 0 ? (
        <p className="py-10 text-center text-base text-muted">
          {q ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีข้อมูล กด \"ซิงค์จาก Google Sheet\" เพื่อดึงยอดคงเหลือจากชีต"}
        </p>
      ) : supplies.length === 0 ? (
        <p className="py-10 text-center text-base text-muted">ไม่มีรายการที่ต่ำกว่าขั้นต่ำ</p>
      ) : (
        sections.map((group) => (
          <section key={group.name} className="flex flex-col gap-2">
            <h2 className="flex flex-wrap items-baseline justify-between gap-2 text-lg font-semibold">
              {group.name}
              {group.owner ? <span className="text-sm font-normal text-muted">ผู้ดูแล: {group.owner}</span> : null}
            </h2>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {group.items.map((s) => {
                const st = status(s);
                const pct = s.minQty ? Math.min(100, (s.qty / (s.minQty * 2)) * 100) : 100;
                return (
                  <li
                    key={s.id}
                    className={
                      "flex h-full flex-col overflow-hidden rounded-xl border bg-surface shadow-[var(--shadow-sm)] " +
                      (isLow(s) ? "border-red-300" : "border-line")
                    }
                  >
                    <div className="relative aspect-[4/3] bg-neutral-100">
                      {s.imageUrl ? (
                        <Image src={s.imageUrl} alt={s.name} fill sizes="(max-width: 640px) 45vw, 240px" className="object-contain p-2" />
                      ) : (
                        <div className="absolute inset-0 p-1"><SupplyArt section={s.section} code={s.code} name={s.name} /></div>
                      )}
                      <SupplyPhotoUpload id={s.id} hasPhoto={!!s.imageUrl} />
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-base font-semibold leading-snug text-ink">{s.code ?? s.name}</span>
                        <span className={"shrink-0 rounded-full px-2 py-0.5 text-xs font-medium " + st.tone}>{st.text}</span>
                      </div>
                      {s.code ? <span className="text-sm text-muted">{s.name}</span> : null}
                      <span className={"mt-auto flex items-baseline gap-1 tabular-nums " + (isLow(s) ? "text-red-600" : "text-accent")}>
                        <span className="text-2xl font-bold">{th(s.qty)}</span>
                        <span className="text-sm">ชิ้น{s.perPack ? ` · ${th(Math.floor(s.qty / s.perPack))} แพ็ค` : ""}</span>
                      </span>
                      {s.sheetQty !== null && s.sheetQty !== s.qty ? (
                        <span className="text-xs text-amber-700 tabular-nums">ในชีต {th(s.sheetQty)} · เว็บมีเพิ่ม/ลดหลังซิงค์</span>
                      ) : null}
                      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div className={"h-full " + (isLow(s) ? "bg-red-500" : "bg-accent")} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="flex flex-wrap justify-between gap-1 text-xs text-muted tabular-nums">
                        <span>ขั้นต่ำ {s.minQty !== null ? th(s.minQty) : "—"}</span>
                        {s.perPack !== null ? <span>{th(s.perPack)} ชิ้น/แพ็ค</span> : null}
                      </span>
                      <span className="flex flex-wrap justify-between gap-1 text-xs tabular-nums">
                        {s.cost !== null ? (
                          <>
                            <span className="text-muted">ต้นทุน ฿{baht(s.cost)}/ชิ้น</span>
                            <span className="font-medium text-ink">มูลค่า ฿{th(Math.round(s.qty * s.cost))}</span>
                          </>
                        ) : (
                          <span className="text-amber-700">ยังไม่มีต้นทุนในชีต</span>
                        )}
                      </span>
                      {s.storageLocation ? (
                        <span className="text-xs leading-snug text-muted">
                          <b className="font-medium text-ink">ตำแหน่งเก็บ:</b> {s.storageLocation}
                        </span>
                      ) : null}
                      {s.orderDate || s.arriveDate ? (
                        <span className="rounded-[6px] bg-amber-50 px-2 py-1 text-xs leading-snug text-amber-900">
                          {s.orderDate ? <>
                            <b>สั่งของ:</b> {s.orderDate}{" "}
                          </> : null}
                          {s.arriveDate ? <>
                            <b>ของมาส่ง:</b> {s.arriveDate}
                          </> : null}
                        </span>
                      ) : null}
                    </div>
                    <div className="border-t border-line p-3">
                      <SupplyQuickAdjust id={s.id} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </main>
  );
}
