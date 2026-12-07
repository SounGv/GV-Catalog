/**
 * Drawn stand-ins for supplies that have no photo yet: a 3D GV shipping box drawn to the
 * sheet's own L×W×H (so K3 looks long and B looks small), a bubble bag, a tape roll or a
 * label stack. The GV logo is the real /gv-logo.png file (multiplied onto the kraft so its
 * white background drops out) — never redrawn.
 */

const KRAFT = { front: "#c9a676", top: "#d8b98c", side: "#b38f5f", edge: "#8a6a40", ink: "#1f1a14" };

/** "497x210x120  E" / "30x45x20  F" → [L, W, H]; null when the name holds no size. */
function dims(name: string): [number, number, number] | null {
  const m = name.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function Box({ code, name }: { code: string; name: string }) {
  const [a, b, h] = dims(name) ?? [300, 200, 150];
  // Draw the longer of the first two sides across the front (B 17x25 → 25 in front), like the real boxes.
  const [l, w] = a >= b ? [a, b] : [b, a];
  // Oblique projection: depth drawn at 30°, half length. Fit everything in 200×150.
  const depth = 0.5;
  const raw = { width: l + w * depth * 0.87, height: h + w * depth * 0.5 };
  const k = Math.min(150 / raw.width, 104 / raw.height); // leaves room for the size labels
  const L = l * k;
  const H = h * k;
  const dx = w * k * depth * 0.87;
  const dy = w * k * depth * 0.5;
  const x0 = (186 - (L + dx)) / 2;
  const y0 = (136 - (H + dy)) / 2 + dy;
  const plain = code.trim().toUpperCase() === "B";
  const c = plain ? { front: "#c8894a", top: "#d69b5c", side: "#ad733a", edge: "#7d5226" } : KRAFT;
  const fs = Math.min(H * 0.42, L * 0.2);
  const flapX = x0 + L * 0.27;
  const sizeText = dims(name)?.join("×") ?? "";
  // The sheet mixes mm (330x200x100) and cm (17x25x9); a box with any side 100+ is taken as mm.
  const cm = (v: number) => {
    const n = Math.max(l, w, h) >= 100 ? v / 10 : v;
    return `${Number.isInteger(n) ? n : n.toFixed(1)} cm`;
  };
  const dim = { stroke: "#3b3b3b", strokeWidth: 0.6 };
  const angle = (-Math.atan2(dy, dx) * 180) / Math.PI;
  const wx = x0 + L + dx / 2 + 7;
  const wy = y0 + H - dy / 2 + 9;

  return (
    <svg viewBox="0 0 200 150" className="h-full w-full" role="img" aria-label={`กล่อง ${code} ${sizeText}`}>
      <defs>
        <filter id="box-shadow" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodOpacity="0.18" />
        </filter>
      </defs>
      <g filter="url(#box-shadow)" stroke={c.edge} strokeWidth="0.6" strokeLinejoin="round">
        {/* top */}
        <polygon points={`${x0},${y0} ${x0 + L},${y0} ${x0 + L + dx},${y0 - dy} ${x0 + dx},${y0 - dy}`} fill={c.top} />
        {/* right side */}
        <polygon points={`${x0 + L},${y0} ${x0 + L + dx},${y0 - dy} ${x0 + L + dx},${y0 - dy + H} ${x0 + L},${y0 + H}`} fill={c.side} />
        {/* front */}
        <rect x={x0} y={y0} width={L} height={H} fill={c.front} />
      </g>
      {/* flap seams on top and front */}
      <line x1={x0 + dx / 2} y1={y0 - dy / 2} x2={x0 + L + dx / 2} y2={y0 - dy / 2} stroke={KRAFT.edge} strokeWidth="0.5" opacity="0.6" />
      <line x1={flapX} y1={y0} x2={flapX} y2={y0 + H} stroke={KRAFT.edge} strokeWidth="0.5" opacity="0.5" />
      {/* white strap */}
      <rect x={x0} y={y0 + H * 0.52} width={L} height={Math.max(1.2, H * 0.025)} fill="#f4f4f2" opacity="0.9" />
      <polygon
        points={`${x0 + L},${y0 + H * 0.52} ${x0 + L + dx},${y0 - dy + H * 0.52} ${x0 + L + dx},${y0 - dy + H * 0.545} ${x0 + L},${y0 + H * 0.545}`}
        fill="#e9e9e6"
        opacity="0.9"
      />

      {plain ? (
        <>
          <text x={x0 + L * 0.06} y={y0 + H * 0.82} fontSize={Math.min(H * 0.2, L * 0.09)} fontWeight="700" fill="#b3261e">
            ห้ามโยน ระวังแตก
          </text>
          <text x={x0 + L * 0.62} y={y0 + H * 0.4} fontSize={fs} fontWeight="800" fill={KRAFT.ink} textAnchor="middle" opacity="0.85">
            {code}
          </text>
        </>
      ) : (
        <>
          {/* black band "กรุณาอย่าโยนระวังแตก" top-right of the front */}
          <rect x={flapX + L * 0.38} y={y0 + H * 0.1} width={L * 0.33} height={Math.max(5, H * 0.13)} rx={Math.max(2.5, H * 0.065)} fill={KRAFT.ink} />
          <text
            x={flapX + L * 0.38 + L * 0.165}
            y={y0 + H * 0.1 + Math.max(5, H * 0.13) * 0.7}
            fontSize={Math.max(3, Math.min(H * 0.075, L * 0.032))}
            fill="#fff"
            textAnchor="middle"
            fontWeight="700"
          >
            กรุณาอย่าโยนระวังแตก
          </text>
          {/* real logo file on the front */}
          <image
            href="/gv-logo.png"
            x={flapX + L * 0.06}
            y={y0 + H * 0.2}
            width={Math.min(L * 0.36, H * 0.72)}
            height={Math.min(L * 0.36, H * 0.72)}
            preserveAspectRatio="xMidYMid meet"
            style={{ mixBlendMode: "multiply" }}
          />
          {/* size code printed on the left flap, like the real boxes */}
          <text x={x0 + L * 0.135} y={y0 + H * 0.78} fontSize={fs} fontWeight="800" fill={KRAFT.ink} textAnchor="middle">
            {code}
          </text>
          <text x={x0 + L * 0.135} y={y0 + H * 0.92} fontSize={Math.max(2.6, Math.min(H * 0.065, L * 0.03))} fill={KRAFT.ink} textAnchor="middle" opacity="0.8">
            {sizeText}
          </text>
        </>
      )}
      {/* size lines like a shop photo: length under the front, depth along the side, height on the right */}
      <g fontSize="9" fontWeight="700" fill="#2b2b2b">
        <line x1={x0} y1={y0 + H + 6} x2={x0 + L} y2={y0 + H + 6} {...dim} />
        <line x1={x0} y1={y0 + H + 3.5} x2={x0} y2={y0 + H + 8.5} {...dim} />
        <line x1={x0 + L} y1={y0 + H + 3.5} x2={x0 + L} y2={y0 + H + 8.5} {...dim} />
        <text x={x0 + L / 2} y={y0 + H + 15} textAnchor="middle">
          {cm(l)}
        </text>
        <line x1={x0 + L + 4} y1={y0 + H + 2} x2={x0 + L + dx + 4} y2={y0 + H - dy + 2} {...dim} />
        <text x={wx} y={wy} textAnchor="middle" transform={`rotate(${angle} ${wx} ${wy})`}>
          {cm(w)}
        </text>
        <line x1={x0 + L + dx + 5} y1={y0 - dy} x2={x0 + L + dx + 5} y2={y0 - dy + H} {...dim} />
        <line x1={x0 + L + dx + 2.5} y1={y0 - dy} x2={x0 + L + dx + 7.5} y2={y0 - dy} {...dim} />
        <line x1={x0 + L + dx + 2.5} y1={y0 - dy + H} x2={x0 + L + dx + 7.5} y2={y0 - dy + H} {...dim} />
        <text x={x0 + L + dx + 9} y={y0 - dy + H / 2 + 2.5}>{cm(h)}</text>
      </g>
    </svg>
  );
}

function BubbleBag({ clear, label }: { clear: boolean; label: string }) {
  const fill = clear ? "#dbeaf5" : "#f7f7f5";
  const dot = clear ? "#a9c6dc" : "#d9d9d4";
  return (
    <svg viewBox="0 0 200 150" className="h-full w-full" role="img" aria-label={`บับเบิ้ล${clear ? "ใส" : "ขาว"} ${label}`}>
      <defs>
        <pattern id={`bub-${clear ? "c" : "w"}`} width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="4.5" cy="4.5" r="3" fill="none" stroke={dot} strokeWidth="1" />
        </pattern>
      </defs>
      <g style={{ filter: "drop-shadow(0 4px 5px rgba(0,0,0,.15))" }}>
        <rect x="52" y="22" width="96" height="112" rx="6" fill={fill} stroke={dot} opacity={clear ? 0.85 : 1} />
        <rect x="52" y="22" width="96" height="112" rx="6" fill={`url(#bub-${clear ? "c" : "w"})`} />
        <rect x="52" y="22" width="96" height="14" rx="4" fill={clear ? "#c4dcee" : "#ecece8"} />
      </g>
      <rect x="66" y="74" width="68" height="20" rx="4" fill="#fff" stroke="#d0d0cc" />
      <text x="100" y="88" fontSize="11" fontWeight="700" textAnchor="middle" fill="#1f1a14">
        {label}
      </text>
    </svg>
  );
}

function TapeRoll({ label }: { label: string }) {
  // Colour from the name: online GV tape and "เทปเขียว" are green, "เทปชมพู" (receiving) is pink,
  // the rest clear/amber. Only the online GV tape carries the screen-printed GV logo.
  const g = /ออนไลน์|online/i.test(label);
  const c =
    g || /เขียว/.test(label)
      ? { body: "#9fd3a0", band: "#bfe3bf", face: "#dcf0dc", stroke: "#7fbf82", core: "#5f9e63" }
      : /ชมพู/.test(label)
        ? { body: "#f2a7c3", band: "#f7c4d7", face: "#fbe1ea", stroke: "#e58bae", core: "#c0607f" }
        : { body: "#cdb98f", band: "#e2d3b0", face: "#efe6cf", stroke: "#cdb98f", core: "#b08a52" };
  return (
    <svg viewBox="0 0 200 150" className="h-full w-full" role="img" aria-label={label}>
      <defs>
        <clipPath id="tape-side">
          <rect x="50" y="62" width="100" height="24" />
          <ellipse cx="100" cy="86" rx="50" ry="22" />
        </clipPath>
      </defs>
      <g style={{ filter: "drop-shadow(0 4px 5px rgba(0,0,0,.18))" }}>
        <ellipse cx="100" cy="86" rx="50" ry="22" fill={c.body} />
        <rect x="50" y="62" width="100" height="24" fill={c.band} opacity="0.9" />
        {g
          ? // GV logo screen-printed around the tape: the real logo file, repeated on the visible side.
            <g clipPath="url(#tape-side)">
              {/* repaint the side inside this group so the multiply blend has the tape colour under it */}
              <ellipse cx="100" cy="86" rx="50" ry="22" fill={c.body} />
              <rect x="50" y="62" width="100" height="24" fill={c.band} />
              {[66, 90, 114].map((x) => (
              <image key={x} href="/gv-logo.png" x={x} y={84} width={20} height={20} preserveAspectRatio="xMidYMid meet" style={{ mixBlendMode: "multiply" }} />
            ))}</g>
          : null}
        <ellipse cx="100" cy="62" rx="50" ry="22" fill={c.face} stroke={c.stroke} />
        <ellipse cx="100" cy="62" rx="26" ry="11" fill={c.core} />
        <ellipse cx="100" cy="62" rx="21" ry="8.5" fill="#f7f8fa" />
      </g>
    </svg>
  );
}

function LabelStack({ label }: { label: string }) {
  return (
    <svg viewBox="0 0 200 150" className="h-full w-full" role="img" aria-label={`สติ๊กเกอร์ ${label}`}>
      {[10, 5, 0].map((o) => (
        <rect key={o} x={68 + o} y={22 + o} width="64" height="96" rx="4" fill="#fff" stroke="#cfd4da" style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,.12))" }} />
      ))}
      <rect x="76" y="34" width="48" height="10" fill="#1f1a14" />
      {[52, 60, 68].map((y) => (
        <rect key={y} x="76" y={y} width="48" height="3" fill="#cfd4da" />
      ))}
      <text x="100" y="105" fontSize="11" fontWeight="700" textAnchor="middle" fill="#1f1a14">
        {label}
      </text>
    </svg>
  );
}

export function SupplyArt({ section, code, name }: { section: string; code: string | null; name: string }) {
  if (section.includes("กล่อง")) return <Box code={(code ?? "").split(/\s|\(/)[0] || "?"} name={name} />;
  if (section.includes("บับเบิ้ล")) return <BubbleBag clear={section.includes("ใส")} label={name.replace(/^BBP-/i, "").replace(/\s*CM$/i, " ซม.")} />;
  if (section.includes("เทป")) return <TapeRoll label={code ?? name} />;
  return <LabelStack label={name} />;
}
