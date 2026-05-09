import React, { useState, useMemo, useEffect } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine
} from "recharts";

const C = {
  teal:       "#0D7377",
  tealFaint:  "#EAF5F5",
  tealBorder: "#B8DEDE",
  amber:      "#C97D2E",
  amberFaint: "#FDF3E7",
  amberBorder:"#F0D4A8",
  red:        "#C0432A",
  redFaint:   "#FDF0ED",
  redBorder:  "#EDB8AE",
  blue:       "#2E6DA4",
  blueFaint:  "#EBF3FB",
  blueBorder: "#A8C8E8",
  bg:         "#F7F4EF",
  white:      "#FFFFFF",
  dark:       "#1A2625",
  mid:        "#5A706E",
  light:      "#9EB5B3",
  border:     "#E0DDD7",
};

// ── University cost data ───────────────────────────────────────────────────────
// All-in costs (tuition + accommodation + living) in 2025 SGD
// eduInflation: annual rate at which these costs rise (higher than general CPI)
const UNI_DATA = {
  singapore: {
    label: "🇸🇬 Singapore (Local)",
    years: { default: 4, medicine: 5 },
    eduInflation: 0.027,
    livingNote: "Tuition only — student lives at home.",
    fields: {
      arts:        { label: "Arts / Social Sciences",   cost: 28000  },
      business:    { label: "Business / Commerce",       cost: 34000  },
      engineering: { label: "Engineering / CS",          cost: 38000  },
      medicine:    { label: "Medicine (5 years)",        cost: 170000 },
      law:         { label: "Law",                       cost: 51000  },
    },
  },
  uk: {
    label: "🇬🇧 United Kingdom",
    years: { default: 3, medicine: 5 },
    eduInflation: 0.05,
    livingNote: "Tuition + accommodation + living costs included.",
    fields: {
      arts:        { label: "Arts / Humanities",         cost: 205000 },
      business:    { label: "Business",                  cost: 220000 },
      engineering: { label: "Engineering / CS",          cost: 235000 },
      medicine:    { label: "Medicine (5 years)",        cost: 450000 },
      law:         { label: "Law",                       cost: 230000 },
    },
  },
  australia: {
    label: "🇦🇺 Australia",
    years: { default: 4, medicine: 5 },
    eduInflation: 0.045,
    livingNote: "Tuition + accommodation + living costs included.",
    fields: {
      arts:        { label: "Arts / Social Sciences",   cost: 190000 },
      business:    { label: "Business / Commerce",       cost: 210000 },
      engineering: { label: "Engineering / CS",          cost: 230000 },
      medicine:    { label: "Medicine (5 years)",        cost: 385000 },
      law:         { label: "Law",                       cost: 225000 },
    },
  },
  usa: {
    label: "🇺🇸 United States",
    years: { default: 4, medicine: 8 },
    eduInflation: 0.05,
    livingNote: "Tuition + accommodation + living costs included.",
    fields: {
      arts:        { label: "Arts / Humanities",         cost: 320000 },
      business:    { label: "Business",                  cost: 375000 },
      engineering: { label: "Engineering / CS",          cost: 385000 },
      medicine:    { label: "Medicine (incl. pre-med)",  cost: 700000 },
      law:         { label: "Law (JD, 3 years)",         cost: 310000 },
    },
  },
  canada: {
    label: "🇨🇦 Canada",
    years: { default: 4, medicine: 4 },
    eduInflation: 0.04,
    livingNote: "Tuition + accommodation + living costs included.",
    fields: {
      arts:        { label: "Arts / Social Sciences",   cost: 200000 },
      business:    { label: "Business / Commerce",       cost: 240000 },
      engineering: { label: "Engineering / CS",          cost: 250000 },
      medicine:    { label: "Medicine",                  cost: 220000 },
      law:         { label: "Law (JD, 3 years)",         cost: 145000 },
    },
  },
};

const FRS_2026 = 220400;
const FRS_GR   = 0.035;
const CPF_OA   = 0.025;
const CPF_SA   = 0.04;
const CPF_RA   = 0.04;
const WAGE_CAP = 8000;

// CPF LIFE Standard Plan — reference payouts from CPF Board (2026 cohort, age 65)
// Source: cpf.gov.sg — for members turning 55 in 2026
// BRS $110,200 → $950/mo | FRS $220,400 → $1,780/mo | ERS $440,800 → $3,440/mo
// We interpolate between these known points rather than using a single rate,
// because the implied payout rate varies across tiers (6.3–7.0%).
// For future cohorts we scale by (their FRS / 2026 FRS) since payouts grow with the FRS.
const LIFE_REF = [
  { ra55: 0,      payout: 0    },
  { ra55: 110200, payout: 950  },  // BRS 2026
  { ra55: 220400, payout: 1780 },  // FRS 2026
  { ra55: 440800, payout: 3440 },  // ERS 2026
];

function interpolateLifePayout(ra55_2026equiv) {
  if (ra55_2026equiv <= 0) return 0;
  const pts = LIFE_REF;
  for (let i = 0; i < pts.length - 1; i++) {
    if (ra55_2026equiv <= pts[i + 1].ra55) {
      const t = (ra55_2026equiv - pts[i].ra55) / (pts[i + 1].ra55 - pts[i].ra55);
      return pts[i].payout + t * (pts[i + 1].payout - pts[i].payout);
    }
  }
  // Above ERS: extrapolate from last segment
  const n = pts.length - 1;
  const slope = (pts[n].payout - pts[n-1].payout) / (pts[n].ra55 - pts[n-1].ra55);
  return pts[n].payout + slope * (ra55_2026equiv - pts[n].ra55);
}

function saAllocRate(age) {
  if (age < 36)  return 0.06;
  if (age < 46)  return 0.07;
  if (age < 51)  return 0.08;
  if (age < 55)  return 0.115;
  return 0;
}
function oaAllocRate(age) {
  if (age < 36)  return 0.23;
  if (age < 46)  return 0.21;
  if (age < 51)  return 0.19;
  if (age < 55)  return 0.15;
  if (age < 60)  return 0.12;
  if (age < 65)  return 0.035;
  return 0;
}
function totalCpfRate(age) {
  if (age < 55) return 0.37;
  if (age < 60) return 0.285;
  if (age < 65) return 0.225;
  return 0.125;
}
function maAllocRate(age) {
  if (age < 36)  return 0.08;
  if (age < 46)  return 0.09;
  if (age < 51)  return 0.10;
  return 0.105;
}

// Project SA and OA to age 55 including salary contributions
function projectTo55(sa0, oa0, age, monthlySalary) {
  const salary = Math.min(monthlySalary, WAGE_CAP);
  let sa = sa0, oa = oa0;
  const yrs = Math.max(0, 55 - Math.max(18, age));
  for (let y = 0; y < yrs; y++) {
    const a = Math.max(18, age) + y;
    sa = sa * (1 + CPF_SA) + salary * saAllocRate(a) * 12;
    oa = oa * (1 + CPF_OA) + salary * oaAllocRate(a) * 12;
  }
  return { sa55: sa, oa55: oa };
}

// Returns CPF LIFE monthly payout and full breakdown at 55
function cpfFullProjection(sa0, oa0, age, monthlySalary, rs = "frs") {
  const safeAge = Math.max(18, age);
  const { sa55, oa55 } = safeAge < 55
    ? projectTo55(sa0, oa0, safeAge, monthlySalary)
    : { sa55: sa0, oa55: oa0 };

  const yrsTill55 = Math.max(0, 55 - safeAge);
  const frs55 = FRS_2026 * Math.pow(1 + FRS_GR, yrsTill55);
  const rsTarget = rs === "brs" ? frs55 / 2 : rs === "ers" ? frs55 * 2 : frs55;

  const ra55 = Math.min(sa55 + oa55, rsTarget);
  const withdrawable55 = Math.max(0, sa55 + oa55 - rsTarget) + 5000;

  // Convert ra55 to 2026 FRS equivalent, interpolate payout, then scale to future cohort.
  // Payouts grow in proportion with the FRS over time (cost of living adjustment).
  const ra55_2026equiv = ra55 * (FRS_2026 / frs55);
  const scaleFactor = frs55 / FRS_2026;
  const monthlyPayout = interpolateLifePayout(ra55_2026equiv) * scaleFactor;

  return { sa55, oa55, frs55, ra55, withdrawable55, monthlyPayout, rsTarget };
}

function cpfLifeMonthly(sa0, oa0, age, monthlySalary, rs = "frs") {
  return cpfFullProjection(sa0, oa0, age, monthlySalary, rs).monthlyPayout;
}

function fmt(v) {
  if (!v && v !== 0) return "—";
  if (v >= 1_000_000) return `S$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)     return `S$${Math.round(v / 1_000)}K`;
  return `S$${Math.round(v).toLocaleString()}`;
}
function fmtMo(v) { return `S$${Math.round(v).toLocaleString()}/mo`; }
function fmtFull(v) { return `S$${Math.round(v).toLocaleString()}`; }

function cpfBreakdown(salary, age) {
  const s = Math.min(salary, WAGE_CAP);
  return {
    total: Math.round(s * totalCpfRate(age)),
    oa:    Math.round(s * oaAllocRate(age)),
    sa:    Math.round(s * saAllocRate(age)),
    ma:    Math.round(s * maAllocRate(age)),
  };
}

// ── UI primitives ─────────────────────────────────────────────────────────────

function Num({ value, onChange, prefix = "S$", step = 1000, min = 0, max }) {
  const [local, setLocal] = useState(String(value));
  useEffect(() => { setLocal(String(value)); }, [value]);
  return (
    <div style={{ position: "relative" }}>
      {prefix && <span style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", fontSize: 12, color: C.mid, fontFamily: "DM Sans", pointerEvents: "none", zIndex: 1 }}>{prefix}</span>}
      <input
        type="number" value={local} min={min} max={max} step={step}
        onChange={e => { setLocal(e.target.value); const n = parseFloat(e.target.value); if (!isNaN(n)) onChange(n); }}
        onFocus={e => { e.target.style.borderColor = C.teal; setTimeout(() => e.target.select(), 0); }}
        onBlur={e => { e.target.style.borderColor = C.border; const n = parseFloat(e.target.value); const s = isNaN(n) ? min : Math.max(min, n); setLocal(String(s)); onChange(s); }}
        style={{ width: "100%", padding: `10px 12px 10px ${prefix ? "34px" : "12px"}`, border: `1.5px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "DM Sans, sans-serif", color: C.dark, background: C.white, outline: "none", boxSizing: "border-box", transition: "border-color 0.2s" }}
      />
    </div>
  );
}
function Age({ value, onChange, min = 18, max = 80 }) {
  return <Num value={value} onChange={onChange} prefix={null} step={1} min={min} max={max} />;
}
function Field({ label, hint, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: C.dark, fontFamily: "DM Sans", marginBottom: hint ? 3 : 6 }}>{label}</div>
      {hint && <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginBottom: 6, lineHeight: 1.5 }}>{hint}</div>}
      {children}
    </div>
  );
}
function Card({ title, subtitle, children, accent }) {
  return (
    <div style={{ background: C.white, border: `1.5px solid ${C.border}`, borderTop: `3px solid ${accent || C.border}`, borderRadius: 12, padding: "22px 20px", marginBottom: 16 }}>
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: C.mid, letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: "DM Sans" }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", marginTop: 6, lineHeight: 1.5 }}>{subtitle}</div>}
      </div>
      {children}
    </div>
  );
}
function Grid2({ children }) { return <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>{children}</div>; }
function Grid3({ children }) { return <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>{children}</div>; }
function DashedButton({ onClick, children, color }) {
  return <button onClick={onClick} style={{ background: "none", border: `2px dashed ${C.border}`, borderRadius: 10, padding: "13px 20px", cursor: "pointer", color: color || C.teal, fontSize: 13, fontWeight: 600, fontFamily: "DM Sans", width: "100%" }}>{children}</button>;
}
function RemoveButton({ onClick }) {
  return <button onClick={onClick} style={{ background: "none", border: `1.5px solid ${C.border}`, borderRadius: 8, padding: "10px 14px", cursor: "pointer", color: C.mid, fontSize: 12, fontFamily: "DM Sans", whiteSpace: "nowrap" }}>Remove</button>;
}
function AlertBox({ color, borderColor, bg, icon, title, children }) {
  return (
    <div style={{ background: bg, border: `1.5px solid ${borderColor}`, borderRadius: 12, padding: "14px 16px", marginBottom: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color, fontFamily: "DM Sans", marginBottom: 6 }}>{icon} {title}</div>
      <div style={{ fontSize: 12, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65 }}>{children}</div>
    </div>
  );
}
function RsPicker({ value, onChange }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
      {[{ v: "brs", label: "BRS", sub: "Basic" }, { v: "frs", label: "FRS", sub: "Full" }, { v: "ers", label: "ERS", sub: "Enhanced" }].map(o => (
        <button key={o.v} onClick={() => onChange(o.v)} style={{ background: value === o.v ? C.teal : C.bg, border: `1.5px solid ${value === o.v ? C.teal : C.border}`, borderRadius: 10, padding: "12px 8px", cursor: "pointer", textAlign: "center", transition: "all 0.15s" }}>
          <div style={{ fontSize: 15, fontWeight: 700, fontFamily: "DM Sans", color: value === o.v ? "#fff" : C.dark, marginBottom: 2 }}>{o.label}</div>
          <div style={{ fontSize: 10, fontFamily: "DM Sans", color: value === o.v ? "rgba(255,255,255,0.7)" : C.mid }}>{o.sub}</div>
        </button>
      ))}
    </div>
  );
}
const rsDesc = {
  brs: "BRS (2026): S$110,200. Only available if you own a Singapore property with a remaining lease of at least 95 years, which CPF uses as additional security. Estimated CPF LIFE ~S$950/mo.",
  frs: "FRS (2026): S$220,400. Standard target for most people. Estimated CPF LIFE ~S$1,780/mo.",
  ers: "ERS (2026): S$440,800. Voluntary top-up after age 55 for maximum payout. Estimated CPF LIFE ~S$3,300–3,400/mo.",
};

const ChartTip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: C.dark, borderRadius: 8, padding: "10px 14px" }}>
      <div style={{ color: C.light, fontSize: 11, fontFamily: "DM Sans", marginBottom: 6 }}>Age {label}</div>
      {payload.map((p, i) => <div key={i} style={{ color: p.color, fontSize: 12, fontFamily: "DM Sans", marginBottom: 2 }}>{p.name}: {fmt(p.value)}</div>)}
    </div>
  );
};

// ── Income row used in phase cards ────────────────────────────────────────────
function IncomeRow({ label, amount, color, note }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "8px 0", borderBottom: `1px solid ${C.border}` }}>
      <div>
        <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans" }}>{label}</div>
        {note && <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginTop: 2 }}>{note}</div>}
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: color || C.dark, fontFamily: "DM Sans", whiteSpace: "nowrap", marginLeft: 12 }}>{amount}</div>
    </div>
  );
}
function IncomeTotal({ amount, target, color }) {
  const met = Math.round(amount) >= Math.round(target);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0 0" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.dark, fontFamily: "DM Sans" }}>Total monthly</div>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: met ? C.teal : C.amber, fontFamily: "DM Sans" }}>{fmtMo(amount)}</div>
        <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans" }}>target: {fmtMo(target)}</div>
      </div>
    </div>
  );
}

// ── Retirement Story ──────────────────────────────────────────────────────────
function RetirementStory({ calc }) {
  const {
    myAge, retireAge, coastAge, coasted, cpfFullyCovered,
    myM, parM, cpfMonthly, portNeeded, fi, coast, gap, contrib,
    withdrawable55, withdrawable58,
    bridgeMonthly, portfolioDrawdown, spend,
    myProj, partner, rsLabel,
  } = calc;

  const phases = [];

  // Phase 1: Now → Coast
  if (!coasted && coastAge) {
    phases.push({
      key: "p1",
      age: `Age ${myAge} → ${coastAge}`,
      title: "Keep investing",
      color: C.teal,
      bg: C.tealFaint,
      border: C.tealBorder,
      content: (
        <div>
          <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65, marginBottom: 12 }}>
            Continue putting <strong>{fmtMo(contrib)}</strong> into your investment portfolio each month. You need <strong>{fmt(gap)}</strong> more to hit your CoastFIRE number of <strong>{fmt(coast)}</strong>.
          </div>
          <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.white, borderRadius: 8, padding: "10px 12px" }}>
            💡 CPF contributions from your salary also continue automatically — your employer and you are together putting <strong>S${Math.round(Math.min(calc.mySalary, WAGE_CAP) * totalCpfRate(myAge)).toLocaleString()}/mo</strong> into CPF regardless of what you do with your investments.
          </div>
        </div>
      ),
    });
  }

  // Phase 2: Coast → Retire
  const coastOrNow = coasted ? myAge : coastAge;
  if (coastOrNow && retireAge > coastOrNow) {
    phases.push({
      key: "p2",
      age: coasted ? `Age ${myAge} → ${retireAge}` : `Age ${coastAge} → ${retireAge}`,
      title: coasted ? "Already coasting — keep working" : "Stop investing — keep working",
      color: C.teal,
      bg: C.tealFaint,
      border: C.tealBorder,
      content: (
        <div>
          <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65, marginBottom: 12 }}>
            {coasted
              ? `Your portfolio is already large enough to reach ${fmt(fi)} by retirement on its own. You don't need to add to it.`
              : `Stop putting money into your portfolio. Your ${fmt(coast)} portfolio compounds untouched and reaches ${fmt(fi)} by age ${retireAge}.`
            } You're still working — your salary covers all living expenses.
          </div>
          <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.white, borderRadius: 8, padding: "10px 12px" }}>
            💡 CPF contributions keep building from your salary all the way to retirement. This is still growing your CPF LIFE payout — the projection already accounts for this.
          </div>
        </div>
      ),
    });
  }

  // Phase 3: Age 55 milestone
  if (retireAge >= 55 || myAge < 55) {
    const excess = Math.max(0, myProj.sa55 + myProj.oa55 - myProj.rsTarget);
    phases.push({
      key: "p55",
      age: "Age 55 — CPF milestone",
      title: "SA closes. Withdrawal window opens.",
      color: C.blue,
      bg: C.blueFaint,
      border: C.blueBorder,
      content: (
        <div>
          <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65, marginBottom: 12 }}>
            Your Special Account closes. CPF transfers your SA balance into a new Retirement Account (RA), up to the {rsLabel} of <strong>~{fmt(myProj.frs55)}</strong>. Any excess above this moves to your OA and is yours to withdraw as cash whenever you want.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 12 }}>
            {[
              { label: "Projected SA+OA at 55", value: fmt(myProj.sa55 + myProj.oa55), note: "before split" },
              { label: `Into RA (${rsLabel})`, value: fmt(myProj.ra55), note: "compounds to 65 at 4%" },
              { label: "Withdrawable cash", value: fmt(myProj.withdrawable55), note: "yours to take out anytime", highlight: true },
            ].map((s, i) => (
              <div key={i} style={{ background: s.highlight ? C.teal : C.white, borderRadius: 8, padding: "10px 12px", border: `1px solid ${s.highlight ? C.teal : C.border}` }}>
                <div style={{ fontSize: 10, color: s.highlight ? "rgba(255,255,255,0.65)" : C.mid, fontFamily: "DM Sans", marginBottom: 4 }}>{s.label}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: s.highlight ? "#fff" : C.dark, fontFamily: "DM Sans" }}>{s.value}</div>
                <div style={{ fontSize: 10, color: s.highlight ? "rgba(255,255,255,0.55)" : C.light, fontFamily: "DM Sans", marginTop: 3 }}>{s.note}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.white, borderRadius: 8, padding: "10px 12px" }}>
            💡 You don't have to withdraw at 55. If you leave the cash in OA it earns 2.5%. But it's available — this is your bridge fund for retirement before CPF LIFE starts at 65.
            {excess <= 0 && " Based on current projections your SA+OA at 55 may not exceed the FRS significantly. Consider increasing SA contributions via voluntary top-ups."}
          </div>
        </div>
      ),
    });
  }

  // Phase 4: Retire → 65
  const bridgeMonths = Math.max(0, 65 - retireAge) * 12;
  const cpfCashMonthly = bridgeMonths > 0 ? Math.round(calc.withdrawable58 / bridgeMonths) : 0;
  const totalAt58 = Math.round(portfolioDrawdown + cpfCashMonthly + (parM > 0 ? 0 : 0));

  phases.push({
    key: "p4",
    age: `Age ${retireAge} → 65`,
    title: cpfFullyCovered ? "You retire." : "You retire. Two income sources.",
    color: C.amber,
    bg: C.amberFaint,
    border: C.amberBorder,
    content: (
      <div>
        <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65, marginBottom: 16 }}>
          You quit work. CPF LIFE hasn't started yet — it begins at 65.
          {cpfFullyCovered
            ? " Your CPF will fully cover your spending from 65, so you only need to bridge this gap from your CPF cash."
            : " Your income comes from your portfolio and your CPF cash."
          }
        </div>
        {!cpfFullyCovered && portfolioDrawdown > 0 && (
          <IncomeRow label="Investment portfolio" amount={fmtMo(portfolioDrawdown)} color={C.teal} note={`4% SWR on your ${fmt(fi)} retirement target`} />
        )}
        <IncomeRow
          label="CPF cash (from age 55 excess)"
          amount={fmtMo(cpfCashMonthly)}
          color={C.blue}
          note={`${fmt(calc.withdrawable58)} spread over ${Math.max(0, 65 - retireAge)} years`}
        />
        <IncomeTotal amount={totalAt58} target={spend} />
        <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.white, borderRadius: 8, padding: "10px 12px", marginTop: 12 }}>
          💡 The CPF cash draw assumes you spread it evenly over {Math.max(0, 65 - retireAge)} years. You can draw more or less in any year — it's your money.
        </div>
      </div>
    ),
  });

  // Phase 5: 65+
  const totalAt65 = Math.round(cpfMonthly + portfolioDrawdown);
  phases.push({
    key: "p5",
    age: "Age 65 onwards",
    title: "CPF LIFE begins. Full picture.",
    color: C.teal,
    bg: C.tealFaint,
    border: C.tealBorder,
    content: (
      <div>
        <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65, marginBottom: 16 }}>
          CPF LIFE starts paying monthly for life. Combined with your portfolio, this is your full retirement income.
        </div>
        {partner && <IncomeRow label={`Your CPF LIFE`} amount={fmtMo(myM)} color={C.teal} note="monthly for life" />}
        {partner && <IncomeRow label={`Partner's CPF LIFE`} amount={fmtMo(parM)} color={C.teal} note="monthly for life" />}
        {!partner && <IncomeRow label="CPF LIFE" amount={fmtMo(myM)} color={C.teal} note="monthly for life, guaranteed" />}
        {!cpfFullyCovered && <IncomeRow label="Investment portfolio" amount={fmtMo(portfolioDrawdown)} color={C.teal} note={`4% SWR on your ${fmt(fi)} retirement target`} />}
        <IncomeTotal amount={totalAt65} target={spend} />
        {cpfFullyCovered && (
          <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.white, borderRadius: 8, padding: "10px 12px", marginTop: 12 }}>
            💡 CPF already covers your full spending target. Your investment portfolio is a bonus — extra spending money, legacy, or buffer.
          </div>
        )}
      </div>
    ),
  });

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.mid, letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: "DM Sans", marginBottom: 6, padding: "0 4px" }}>
        Your Retirement Story
      </div>
      <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", marginBottom: 16, lineHeight: 1.5, padding: "0 4px" }}>
        Every phase of your retirement, with the income breakdown for each.
      </div>
      {phases.map((p, i) => (
        <div key={p.key} style={{ display: "flex", gap: 12, marginBottom: 0 }}>
          {/* Timeline spine */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0, width: 20 }}>
            <div style={{ width: 16, height: 16, borderRadius: "50%", background: p.color, flexShrink: 0, marginTop: 18 }} />
            {i < phases.length - 1 && <div style={{ width: 2, flex: 1, minHeight: 24, background: C.border, margin: "4px 0" }} />}
          </div>
          {/* Phase card */}
          <div style={{ flex: 1, background: p.bg, border: `1.5px solid ${p.border}`, borderRadius: 12, padding: "16px 16px 16px", marginBottom: i < phases.length - 1 ? 8 : 0 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: p.color, fontFamily: "DM Sans", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 4 }}>{p.age}</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.dark, fontFamily: "DM Sans", marginBottom: 12 }}>{p.title}</div>
            {p.content}
          </div>
        </div>
      ))}
    </div>
  );
}

function Explainer() {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ background: C.white, border: `1.5px solid ${C.border}`, borderRadius: 12, padding: "16px 20px", marginBottom: 16 }}>
      <button onClick={() => setOpen(o => !o)} style={{ background: "none", border: "none", cursor: "pointer", width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.dark, fontFamily: "DM Sans", textAlign: "left" }}>What is CoastFIRE?</div>
        <div style={{ fontSize: 14, color: C.mid }}>{open ? "▲" : "▼"}</div>
      </button>
      {open && (
        <div style={{ marginTop: 14, fontSize: 13, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.75 }}>
          <p style={{ marginBottom: 10 }}><strong style={{ color: C.dark }}>CoastFIRE</strong> is the point where your invested money is large enough that — left alone to compound — it will reach your retirement number on its own. You stop contributing, keep working to cover daily expenses, and let time do the rest.</p>
          <p style={{ marginBottom: 10 }}><strong style={{ color: C.dark }}>CPF LIFE</strong> is a government annuity paying you monthly from age 65. Because it covers part of your retirement spending, the investment portfolio you need is smaller than most calculators assume. This calculator models your ongoing CPF contributions from salary all the way to 55.</p>
          <p style={{ marginBottom: 10 }}><strong style={{ color: C.dark }}>BRS, FRS, ERS</strong> — the three retirement sum tiers. BRS (Basic) requires pledging a property. FRS (Full) is the standard target. ERS (Enhanced) is a voluntary top-up after 55 for a higher payout.</p>
          <p style={{ marginBottom: 10 }}><strong style={{ color: C.dark }}>SA closes at 55.</strong> Your Special Account transfers into your Retirement Account. Any excess above your chosen retirement sum is withdrawable as cash — this becomes your bridge fund between retirement and age 65 when CPF LIFE starts.</p>
          <p><strong style={{ color: C.dark }}>Safe Withdrawal Rate (SWR)</strong> of 4% means withdrawing 4% of your portfolio per year — a widely-cited rate at which a portfolio lasts 30+ years.</p>
        </div>
      )}
    </div>
  );
}

// ── Main app ──────────────────────────────────────────────────────────────────
export default function App() {
  const [myAge, setMyAge]         = useState(32);
  const [retireAge, setRetireAge] = useState(60);
  const [mySalary, setMySalary]   = useState(6000);
  const [mySA, setMySA]           = useState(50000);
  const [myOA, setMyOA]           = useState(80000);
  const [myRs, setMyRs]           = useState("frs");
  const [partner, setPartner]     = useState(null);
  const addPartner    = () => setPartner({ age: 30, salary: 5000, sa: 40000, oa: 60000, rs: "frs" });
  const removePartner = () => setPartner(null);
  const editPartner   = (f, v) => setPartner(p => ({ ...p, [f]: v }));
  const [assets, setAssets]   = useState(150000);
  const [contrib, setContrib] = useState(2000);
  const [spend, setSpend]     = useState(5000);
  const [ret, setRet]         = useState(7);
  const [inf, setInf]         = useState(2.5);
  const [swr, setSwr]         = useState(4);
  const [kids, setKids]       = useState([{ age: 8, uniAge: 18, country: "singapore", field: "arts", customCost: null }]);
  const addKid    = () => setKids(k => [...k, { age: 3, uniAge: 18, country: "singapore", field: "arts", customCost: null }]);
  const removeKid = i  => setKids(k => k.filter((_, j) => j !== i));
  const editKid   = (i, f, v) => setKids(k => k.map((c, j) => j === i ? { ...c, [f]: v } : c));

  const [chartView, setChartView] = useState("table"); // "chart" | "table"

  const calc = useMemo(() => {
    const nomR = ret / 100;
    const infR = inf / 100;
    const swrD = swr / 100;
    const safeMe = Math.max(18, myAge);
    const primary = partner ? Math.min(safeMe, Math.max(18, partner.age)) : safeMe;
    const yToR = retireAge - primary;
    if (yToR <= 0) return null;

    // Full CPF projection for user
    const myProj = cpfFullProjection(mySA, myOA, safeMe, mySalary, myRs);
    const myM = myProj.monthlyPayout;

    // Partner
    const parM = partner
      ? cpfFullProjection(partner.sa, partner.oa, Math.max(18, partner.age), partner.salary || 0, partner.rs || "frs").monthlyPayout
      : 0;

    const cpfMonthly = myM + parM;
    const cpfFullyCovered = cpfMonthly >= spend;

    const portNeeded = Math.max(0, spend * 12 - cpfMonthly * 12);
    const fi = portNeeded / swrD;

    const edus = kids.map(k => {
      const yr = Math.max(0, k.uniAge - k.age);
      const ageAtUni = safeMe + yr;
      const countryData = UNI_DATA[k.country] || UNI_DATA.singapore;
      const baseCost = k.customCost != null
        ? k.customCost
        : (countryData.fields[k.field]?.cost || 40000);
      const eduInfR = countryData.eduInflation;
      const inflatedAmt = baseCost * Math.pow(1 + eduInfR, yr);

      // Determine funding source:
      // - Singapore local: CPF OA can be used directly → no portfolio hit
      // - Overseas, parent age at uni >= 55: use withdrawable CPF cash → reduces bridge fund
      // - Overseas, parent age at uni < 55: must come from investment portfolio
      let fundingSource;
      if (k.country === "singapore") {
        fundingSource = "cpf_oa"; // paid from OA, no portfolio impact
      } else if (ageAtUni >= 55) {
        fundingSource = "cpf_cash"; // paid from withdrawable CPF excess at 55
      } else {
        fundingSource = "portfolio"; // must come from investments
      }

      return { yr, amt: inflatedAmt, baseCost, country: k.country, field: k.field, fundingSource, ageAtUni };
    });

    // Only portfolio-funded edu costs affect the investment calculation
    const portEdus = edus.filter(e => e.fundingSource === "portfolio");
    // CPF cash edu costs reduce the withdrawable amount at 55
    const cpfCashEduTotal = edus
      .filter(e => e.fundingSource === "cpf_cash")
      .reduce((sum, e) => sum + e.amt, 0);

    // Coast target at year y: FI discounted back + remaining portfolio edu costs discounted back
    function coastTargetAtYear(y) {
      if (fi === 0) return 0;
      const fiPart = fi / Math.pow(1 + nomR, yToR - y);
      const eduPart = portEdus
        .filter(e => e.yr > y && e.yr <= yToR)
        .reduce((sum, e) => sum + e.amt / Math.pow(1 + nomR, e.yr - y), 0);
      return fiPart + eduPart;
    }

    const coast = coastTargetAtYear(0);

    const chart = [];
    let port = assets, coastYear = null;
    for (let y = 0; y <= Math.max(yToR + 5, 40); y++) {
      if (y > 0) {
        port = port * (1 + nomR) + contrib * 12;
        // Only deduct portfolio-funded edu costs from portfolio
        portEdus.filter(e => e.yr === y).forEach(e => { port -= e.amt; });
        port = Math.max(0, port);
      }
      const target = y >= yToR ? fi : coastTargetAtYear(y);
      if (coastYear === null && (fi === 0 || port >= target)) coastYear = y;
      chart.push({ age: primary + y, portfolio: Math.round(port), target: Math.round(target) });
      if (y >= yToR && port >= fi * 1.1) break;
    }

    const coastAge = coastYear !== null ? primary + coastYear : null;
    const retireTooEarly = !cpfFullyCovered && coastAge !== null && retireAge < coastAge;

    // Withdrawable CPF cash: reduce by any overseas edu costs paid after 55
    const yrsFrom55toRetire = Math.max(0, retireAge - 55);
    const withdrawable55Net = Math.max(0, myProj.withdrawable55 - cpfCashEduTotal);
    const withdrawable58 = withdrawable55Net * Math.pow(1 + 0.025, yrsFrom55toRetire);
    const portfolioDrawdown = fi > 0 ? Math.round((fi * swrD) / 12) : 0;

    // Detect portfolio shortfalls: edu costs that exceed portfolio value at time of payment
    let projPort = assets;
    const eduShortfalls = [];
    for (let y = 0; y <= Math.max(yToR + 5, 40); y++) {
      if (y > 0) {
        projPort = projPort * (1 + nomR) + contrib * 12;
        portEdus.filter(e => e.yr === y).forEach(e => {
          if (e.amt > projPort) {
            eduShortfalls.push({
              age: primary + y,
              cost: Math.round(e.amt),
              portfolioAt: Math.round(projPort),
              shortfall: Math.round(e.amt - projPort),
              country: e.country,
            });
          }
          projPort = Math.max(0, projPort - e.amt);
        });
      }
    }

    // Bridge gap: income during retire-to-65 vs spending target
    const bridgeMonthly65 = Math.max(0, 65 - retireAge) > 0
      ? Math.round(withdrawable58 / (Math.max(0, 65 - retireAge) * 12))
      : 0;
    const bridgeTotalMonthly = portfolioDrawdown + bridgeMonthly65;
    const bridgeShortfall = !cpfFullyCovered && bridgeTotalMonthly < spend * 0.9
      ? Math.round(spend - bridgeTotalMonthly)
      : 0;

    return {
      fi, coast,
      gap: Math.max(0, coast - assets),
      coasted: assets >= coast || fi === 0,
      cpfFullyCovered,
      coastAge, retireTooEarly,
      eduShortfalls,
      bridgeShortfall,
      chart, myM, parM, cpfMonthly,
      portNeeded, primary,
      edus,
      portEdus,
      cpfCashEduTotal,
      rsLabel: { brs: "BRS", frs: "FRS", ers: "ERS" }[myRs],
      spend, contrib, mySalary,
      myProj,
      withdrawable55: myProj.withdrawable55,
      withdrawable58,
      portfolioDrawdown,
      bridgeMonthly: bridgeMonthly65,
      myAge: safeMe, retireAge, partner,
    };
  }, [myAge, partner, retireAge, mySalary, assets, contrib, spend, ret, inf, swr, mySA, myOA, myRs, kids]);

  const myBreakdown  = cpfBreakdown(mySalary, myAge);
  const parBreakdown = partner ? cpfBreakdown(partner.salary || 0, partner.age || 30) : null;


  return (
    <div style={{ fontFamily: "DM Sans, sans-serif", background: C.bg, minHeight: "100vh", paddingBottom: 60 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        input[type=number] { -moz-appearance: textfield; }
        input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; }
        .layout { max-width: 700px; margin: 0 auto; padding: 20px 16px 0; }
        .two-col { display: flex; flex-direction: column; }
        .results-col { order: 2; }
        .inputs-col { order: 1; }
        @media (min-width: 1000px) {
          .layout { max-width: 1260px; padding: 24px 32px 0; }
          .two-col { flex-direction: row; gap: 28px; align-items: flex-start; }
          .results-col { flex: 58; order: 1; min-width: 0; }
          .inputs-col { flex: 42; order: 2; position: sticky; top: 24px; max-height: calc(100vh - 48px); overflow-y: auto; padding-right: 2px; scrollbar-width: thin; }
          .inputs-col::-webkit-scrollbar { width: 4px; }
          .inputs-col::-webkit-scrollbar-track { background: transparent; }
          .inputs-col::-webkit-scrollbar-thumb { background: #E0DDD7; border-radius: 4px; }
        }
      `}</style>

      <div style={{ background: C.dark, padding: "28px 32px 24px" }}>
        <div style={{ maxWidth: 1260, margin: "0 auto" }}>
          <h1 style={{ fontFamily: "Cormorant Garamond, serif", fontSize: 30, fontWeight: 600, color: "#F7F4EF", lineHeight: 1.15, marginBottom: 8 }}>CoastFIRE Calculator</h1>
          <p style={{ fontSize: 13, color: C.light, lineHeight: 1.6 }}>Built for Singapore — kids included, CPF-aware.</p>
        </div>
      </div>

      <div className="layout">
        <Explainer />

        <div className="two-col">

          {/* ── RIGHT: INPUTS (sticky) ── */}
          <div className="inputs-col">

            <Card title="About You" accent={C.teal}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "end" }}>
                <Field label="Your Age"><Age value={myAge} onChange={setMyAge} /></Field>
                <Field label="Target Retirement Age" hint="When you want to stop working. CPF LIFE always starts at 65.">
                  <Age value={retireAge} onChange={setRetireAge} />
                </Field>
              </div>
            </Card>

            <Card title="CPF Balances" subtitle="Log into cpf.gov.sg → My Statement for exact figures. For OA, only enter what is still sitting as cash — not what has already been used for your flat." accent="#14A7AD">
              <div style={{ fontSize: 12, fontWeight: 600, color: C.mid, fontFamily: "DM Sans", marginBottom: 10 }}>Your CPF — Age {myAge}</div>
              <Field label="Monthly Gross Salary" hint="Used to project CPF contributions between now and age 55. Capped at S$8,000. Both your share and your employer's share are included.">
                <Num value={mySalary} onChange={setMySalary} step={500} min={0} />
              </Field>
              {mySalary > 0 && (
                <div style={{ background: C.tealFaint, border: `1px solid ${C.tealBorder}`, borderRadius: 8, padding: "12px 14px", marginBottom: 16, marginTop: -8 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: C.teal, fontFamily: "DM Sans", marginBottom: 8, letterSpacing: "0.06em", textTransform: "uppercase" }}>Monthly CPF — Age {myAge}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                    {[{ label: "Total", value: myBreakdown.total, note: "you + employer" }, { label: "→ OA", value: myBreakdown.oa, note: "2.5% p.a." }, { label: "→ SA", value: myBreakdown.sa, note: "4% p.a. ★" }, { label: "→ Medisave", value: myBreakdown.ma, note: "healthcare" }].map((r, i) => (
                      <div key={i} style={{ textAlign: "center" }}>
                        <div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>{r.label}</div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: i === 2 ? C.teal : C.dark, fontFamily: "DM Sans" }}>S${r.value.toLocaleString()}</div>
                        <div style={{ fontSize: 10, color: C.light, fontFamily: "DM Sans", marginTop: 2 }}>{r.note}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginTop: 10, lineHeight: 1.55, paddingTop: 8, borderTop: `1px solid ${C.tealBorder}` }}>
                    SA (★) feeds your CPF LIFE payout. OA fills the gap if SA doesn't reach your retirement sum. Medisave excluded.
                  </div>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "end" }}>
                <Field label="SA Balance" hint="Earns 4% p.a. until age 55, then transfers to your RA."><Num value={mySA} onChange={setMySA} step={5000} /></Field>
                <Field label="OA Balance" hint="Earns 2.5% p.a. If you used CPF to buy your flat, only enter what is still sitting as cash in your OA — not the amount already used for housing."><Num value={myOA} onChange={setMyOA} step={5000} /></Field>
              </div>
              <Field label="Retirement Sum Target" hint="Determines how much is ring-fenced for CPF LIFE at 55 and how large your monthly payout will be.">
                <RsPicker value={myRs} onChange={setMyRs} />
              </Field>
              <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.tealFaint, borderRadius: 8, padding: "10px 14px", marginTop: 4 }}>
                {rsDesc[myRs]}
              </div>
              {partner && (
                <div style={{ marginTop: 20, paddingTop: 20, borderTop: `1.5px solid ${C.border}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: C.mid, fontFamily: "DM Sans" }}>Partner — Age {partner.age}</div>
                    <RemoveButton onClick={removePartner} />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "end" }}>
                    <Field label="Partner's Age"><Age value={partner.age} onChange={v => editPartner("age", v)} /></Field>
                    <Field label="Partner's Monthly Salary" hint="Employee + employer CPF included.">
                      <Num value={partner.salary || 0} onChange={v => editPartner("salary", v)} step={500} />
                    </Field>
                  </div>
                  {(partner.salary || 0) > 0 && parBreakdown && (
                    <div style={{ background: C.tealFaint, border: `1px solid ${C.tealBorder}`, borderRadius: 8, padding: "12px 14px", marginBottom: 16 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: C.teal, fontFamily: "DM Sans", marginBottom: 8, letterSpacing: "0.06em", textTransform: "uppercase" }}>Partner's CPF — Age {partner.age}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                        {[{ label: "Total", value: parBreakdown.total, note: "you + employer" }, { label: "→ OA", value: parBreakdown.oa, note: "2.5% p.a." }, { label: "→ SA", value: parBreakdown.sa, note: "4% p.a. ★" }, { label: "→ Medisave", value: parBreakdown.ma, note: "healthcare" }].map((r, i) => (
                          <div key={i} style={{ textAlign: "center" }}>
                            <div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>{r.label}</div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: i === 2 ? C.teal : C.dark, fontFamily: "DM Sans" }}>S${r.value.toLocaleString()}</div>
                            <div style={{ fontSize: 10, color: C.light, fontFamily: "DM Sans", marginTop: 2 }}>{r.note}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "end" }}>
                    <Field label="SA Balance" hint="4% p.a. until 55"><Num value={partner.sa} onChange={v => editPartner("sa", v)} step={5000} /></Field>
                    <Field label="OA Balance" hint="2.5% p.a."><Num value={partner.oa} onChange={v => editPartner("oa", v)} step={5000} /></Field>
                  </div>
                  <Field label="Partner's Retirement Sum Target">
                    <RsPicker value={partner.rs || "frs"} onChange={v => editPartner("rs", v)} />
                  </Field>
                  <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6, background: C.tealFaint, borderRadius: 8, padding: "10px 14px", marginTop: 4 }}>
                    {rsDesc[partner.rs || "frs"]}
                  </div>
                </div>
              )}
              {!partner && <div style={{ marginTop: 8 }}><DashedButton onClick={addPartner}>+ Add a partner</DashedButton></div>}
            </Card>

            <Card title="Your Portfolio" accent={C.teal}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "end" }}>
                <Field label="Current Invested Assets" hint="ETFs, stocks, unit trusts — not CPF or property. Affects your coast age and chart."><Num value={assets} onChange={setAssets} step={5000} /></Field>
                <Field label="Monthly Contributions" hint="What you invest each month — separate from CPF. Affects how quickly you reach CoastFIRE."><Num value={contrib} onChange={setContrib} step={500} /></Field>
              </div>
              <Field label={partner ? "Household Spending in Retirement" : "Monthly Spending in Retirement"} hint="Your target monthly spending in retirement, in today's dollars. This drives your FI number and portfolio withdrawal amount.">
                <Num value={spend} onChange={setSpend} step={500} />
              </Field>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, alignItems: "end" }}>
                <Field label="Expected Return" hint="Historical global equities ~7–10% nominal."><Num value={ret} onChange={setRet} prefix="%" step={0.5} min={1} max={20} /></Field>
                <Field label="Inflation" hint="Singapore long-run average ~2–3%."><Num value={inf} onChange={setInf} prefix="%" step={0.5} min={0} max={10} /></Field>
                <Field label="Safe Withdrawal" hint="4% is the widely-cited sustainable rate."><Num value={swr} onChange={setSwr} prefix="%" step={0.5} min={1} max={10} /></Field>
              </div>
            </Card>

            <Card title="Kids & Education" subtitle="Costs in today's SGD. Education inflation applied by destination." accent={C.amber}>
              {kids.map((k, i) => {
                const countryData = UNI_DATA[k.country] || UNI_DATA.singapore;
                const fieldData = countryData.fields[k.field] || Object.values(countryData.fields)[0];
                const baseCost = k.customCost != null ? k.customCost : fieldData.cost;
                const yrsToUni = Math.max(0, k.uniAge - k.age);
                const inflatedCost = Math.round(baseCost * Math.pow(1 + countryData.eduInflation, yrsToUni));
                return (
                  <div key={i} style={{ background: C.bg, borderRadius: 12, padding: "16px", marginBottom: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: C.dark, fontFamily: "DM Sans" }}>Child {i + 1}</div>
                      <RemoveButton onClick={() => removeKid(i)} />
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "end" }}>
                      <Field label="Current Age"><Age value={k.age} onChange={v => editKid(i, "age", v)} min={0} max={25} /></Field>
                      <Field label="Uni Start Age" hint="18–21 depending on pathway"><Age value={k.uniAge} onChange={v => editKid(i, "uniAge", v)} min={17} max={25} /></Field>
                    </div>
                    <Field label="Country">
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        {Object.entries(UNI_DATA).map(([key, val]) => (
                          <button key={key} onClick={() => { editKid(i, "country", key); editKid(i, "customCost", null); }}
                            style={{ padding: "9px 10px", borderRadius: 8, border: `1.5px solid ${k.country === key ? C.amber : C.border}`, background: k.country === key ? C.amberFaint : C.white, cursor: "pointer", fontSize: 12, fontWeight: k.country === key ? 700 : 400, fontFamily: "DM Sans", color: k.country === key ? C.amber : C.dark, textAlign: "left", transition: "all 0.15s" }}>
                            {val.label}
                          </button>
                        ))}
                      </div>
                    </Field>
                    <Field label="Field of Study">
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                        {Object.entries(countryData.fields).map(([key, val]) => (
                          <button key={key} onClick={() => { editKid(i, "field", key); editKid(i, "customCost", null); }}
                            style={{ padding: "9px 10px", borderRadius: 8, border: `1.5px solid ${k.field === key ? C.amber : C.border}`, background: k.field === key ? C.amberFaint : C.white, cursor: "pointer", fontSize: 12, fontWeight: k.field === key ? 700 : 400, fontFamily: "DM Sans", color: k.field === key ? C.amber : C.dark, textAlign: "left", transition: "all 0.15s" }}>
                            {val.label}
                          </button>
                        ))}
                      </div>
                    </Field>
                    <div style={{ background: C.white, borderRadius: 10, padding: "12px 14px", border: `1.5px solid ${C.amberBorder}` }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                        <div><div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Base cost today</div><div style={{ fontSize: 14, fontWeight: 700, color: C.dark, fontFamily: "DM Sans" }}>{fmt(baseCost)}</div></div>
                        <div><div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Edu inflation</div><div style={{ fontSize: 14, fontWeight: 700, color: C.amber, fontFamily: "DM Sans" }}>{(countryData.eduInflation * 100).toFixed(1)}% p.a.</div></div>
                        <div><div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Cost at uni start</div><div style={{ fontSize: 14, fontWeight: 700, color: C.red, fontFamily: "DM Sans" }}>{fmt(inflatedCost)}</div></div>
                      </div>
                      <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.55, marginBottom: 10 }}>
                        <span style={{ fontWeight: 600, color: C.dark }}>{countryData.livingNote}</span> {countryData.label} degrees inflate at {(countryData.eduInflation * 100).toFixed(1)}% p.a. In {yrsToUni} year{yrsToUni !== 1 ? "s" : ""}, today's {fmt(baseCost)} becomes <strong style={{ color: C.red }}>{fmt(inflatedCost)}</strong>.
                      </div>
                      {/* Funding source tag */}
                      {(() => {
                        const ageAtUni = myAge + yrsToUni;
                        let tag, tagColor, tagBg, explanation;
                        if (k.country === "singapore") {
                          tag = "Paid from CPF OA";
                          tagColor = C.teal;
                          tagBg = C.tealFaint;
                          explanation = "Singapore tuition can be paid directly from your CPF Ordinary Account. This doesn't affect your investment portfolio.";
                        } else if (ageAtUni >= 55) {
                          tag = "Paid from CPF cash (age 55 withdrawal)";
                          tagColor = C.blue;
                          tagBg = C.blueFaint;
                          explanation = `You'll be ${ageAtUni} when your child starts uni — after your CPF withdrawal at 55. The cost is funded from your withdrawable CPF cash (excess above ${calc?.rsLabel || "FRS"}), not your investment portfolio. This reduces your bridge fund between retirement and age 65.`;
                        } else {
                          tag = "Paid from investment portfolio";
                          tagColor = C.amber;
                          tagBg = C.amberFaint;
                          explanation = `You'll be ${ageAtUni} when your child starts uni — before your CPF withdrawal at 55. CPF can't be used for overseas fees before 55, so this cost hits your investment portfolio directly.`;
                        }
                        return (
                          <div style={{ background: tagBg, borderRadius: 8, padding: "10px 12px", marginBottom: 10 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: tagColor, fontFamily: "DM Sans", marginBottom: 4 }}>{tag}</div>
                            <div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.55 }}>{explanation}</div>
                          </div>
                        );
                      })()}
                      <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                        <Field label="Override cost (optional)" hint="Leave blank to use the estimate above.">
                          <Num value={k.customCost != null ? k.customCost : baseCost} onChange={v => editKid(i, "customCost", v)} step={5000} />
                        </Field>
                        {k.customCost != null && (
                          <button onClick={() => editKid(i, "customCost", null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 11, color: C.teal, fontFamily: "DM Sans", padding: 0 }}>
                            ↩ Reset to estimate
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <DashedButton onClick={addKid} color={C.amber}>+ Add a child</DashedButton>
            </Card>

            <div style={{ fontSize: 11, color: C.light, textAlign: "center", lineHeight: 1.8, fontFamily: "DM Sans", padding: "4px 8px 20px" }}>
              For educational purposes only. CPF LIFE estimates use 2026 figures (FRS: S$220,400). SA contributions modelled by age bracket until 55. Withdrawable amounts include the unconditional S$5,000 at 55. Actual payouts will differ. Not financial advice.
            </div>
          </div>

          {/* ── LEFT: RESULTS ── */}
          <div className="results-col">
            {!calc && (
              <div style={{ background: C.white, border: `1.5px solid ${C.border}`, borderRadius: 12, padding: "32px 24px", textAlign: "center", marginBottom: 16 }}>
                <div style={{ fontSize: 28, marginBottom: 12 }}>📊</div>
                <div style={{ fontSize: 14, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.65 }}>Fill in your numbers on the right and your retirement projection will appear here.</div>
              </div>
            )}
            {calc && (
              <>
                {calc.retireTooEarly && (
                  <AlertBox color={C.red} borderColor={C.redBorder} bg={C.redFaint} icon="⚠️" title="Retirement age is earlier than your CoastFIRE age">
                    You want to retire at {retireAge}, but you won't hit CoastFIRE until age {calc.coastAge}. To fix this: increase monthly contributions, lower your spending target, or push your retirement age to {calc.coastAge} or later.
                  </AlertBox>
                )}
                {calc.bridgeShortfall > 0 && (
                  <div style={{ background: C.redFaint, border: `2px solid ${C.red}`, borderRadius: 12, padding: "16px 18px", marginBottom: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: C.red, fontFamily: "DM Sans", marginBottom: 8 }}>
                      ⚠️ Income gap between retirement and age 65
                    </div>
                    <div style={{ fontSize: 13, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.65, marginBottom: 12 }}>
                      Between age {retireAge} and 65 (before CPF LIFE starts), your projected income is <strong>{fmtMo(calc.portfolioDrawdown + calc.bridgeMonthly)}</strong> — <strong style={{ color: C.red }}>{fmtMo(calc.bridgeShortfall)} short</strong> of your S${Math.round(calc.spend).toLocaleString()}/mo target.
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 12 }}>
                      {[
                        { label: "Portfolio income", value: fmtMo(calc.portfolioDrawdown), color: C.teal },
                        { label: "CPF cash draw", value: fmtMo(calc.bridgeMonthly), color: C.blue },
                        { label: "Monthly shortfall", value: fmtMo(calc.bridgeShortfall), color: C.red },
                      ].map((s, i) => (
                        <div key={i} style={{ background: C.white, borderRadius: 8, padding: "10px 12px", border: `1px solid ${C.border}` }}>
                          <div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", marginBottom: 4 }}>{s.label}</div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: s.color, fontFamily: "DM Sans" }}>{s.value}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", lineHeight: 1.6 }}>
                      To fix this: <strong>retire later</strong> (more portfolio growth and CPF cash accumulation), <strong>increase contributions</strong> now to build a larger portfolio, or <strong>lower your retirement spending target</strong>. Once CPF LIFE begins at 65, your income covers the full target.
                    </div>
                  </div>
                )}
                {calc.cpfFullyCovered && (
                  <AlertBox color={C.teal} borderColor={C.tealBorder} bg={C.tealFaint} icon="✅" title="CPF LIFE covers your full retirement spending">
                    Your CPF LIFE payout ({fmtMo(calc.cpfMonthly)}) already covers your target of {fmtMo(spend)}. Any investing you do is a bonus on top.
                  </AlertBox>
                )}
                {calc.eduShortfalls && calc.eduShortfalls.length > 0 && calc.eduShortfalls.map((s, i) => (
                  <AlertBox key={i} color={C.red} borderColor={C.redBorder} bg={C.redFaint} icon="🚨" title={`Education cost exceeds portfolio at age ${s.age}`}>
                    Your portfolio is projected to be <strong>{fmt(s.portfolioAt)}</strong> when this education bill hits, but the cost is <strong>{fmt(s.cost)}</strong>. You're <strong>{fmt(s.shortfall)}</strong> short. Options: increase monthly contributions now, choose a less expensive destination or field, or plan to fund part of the cost from other sources (savings, CPF cash, or a combination).
                  </AlertBox>
                ))}

                <div style={{ background: calc.coasted ? C.teal : C.dark, borderRadius: 16, padding: "22px 20px", marginBottom: 12, transition: "background 0.4s" }}>
                  <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: "DM Sans", color: "rgba(255,255,255,0.5)", marginBottom: 16 }}>
                    {calc.cpfFullyCovered ? "CPF Covers Everything" : calc.coasted ? "🎉 You've reached CoastFIRE" : "Your Numbers"}
                  </div>
                  {calc.cpfFullyCovered ? (
                    <div style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", fontFamily: "DM Sans", lineHeight: 1.65 }}>
                      Combined CPF LIFE of <strong style={{ color: "#fff" }}>{fmtMo(calc.cpfMonthly)}</strong> covers your target of <strong style={{ color: "#fff" }}>{fmtMo(spend)}</strong>.
                    </div>
                  ) : (
                    <>
                      <Grid2>
                        <div>
                          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", fontFamily: "DM Sans", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>CoastFIRE Target</div>
                          <div style={{ fontSize: 28, fontFamily: "Cormorant Garamond, serif", fontWeight: 600, color: "#fff", lineHeight: 1 }}>{fmt(calc.coast)}</div>
                          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", fontFamily: "DM Sans", marginTop: 5 }}>invest this now, then stop contributing</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", fontFamily: "DM Sans", marginBottom: 6, letterSpacing: "0.06em", textTransform: "uppercase" }}>Full FI Number</div>
                          <div style={{ fontSize: 28, fontFamily: "Cormorant Garamond, serif", fontWeight: 600, color: "#fff", lineHeight: 1 }}>{fmt(calc.fi)}</div>
                          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", fontFamily: "DM Sans", marginTop: 5 }}>portfolio target at retirement</div>
                        </div>
                      </Grid2>
                      <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", marginTop: 18, paddingTop: 16 }}>
                        <Grid2>
                          <div>
                            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", fontFamily: "DM Sans", marginBottom: 5, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                              {calc.coasted ? "Status" : "Gap to Coast"}
                            </div>
                            <div style={{ fontSize: 20, fontFamily: "Cormorant Garamond, serif", fontWeight: 600, color: calc.coasted ? "#9EFCF5" : "#FF9E6D", lineHeight: 1 }}>
                              {calc.coasted ? "Already coasted ✓" : fmt(calc.gap)}
                            </div>
                            {!calc.coasted && <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", fontFamily: "DM Sans", marginTop: 4 }}>still needed in portfolio</div>}
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", fontFamily: "DM Sans", marginBottom: 5, letterSpacing: "0.06em", textTransform: "uppercase" }}>Coast Age</div>
                            <div style={{ fontSize: 20, fontFamily: "Cormorant Garamond, serif", fontWeight: 600, color: calc.retireTooEarly ? "#FF9E6D" : "#9EFCF5", lineHeight: 1 }}>
                              {calc.coasted ? `Age ${calc.primary} (now)` : calc.coastAge ? `Age ${calc.coastAge}` : "Beyond projection"}
                            </div>
                            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)", fontFamily: "DM Sans", marginTop: 4 }}>when you can stop investing</div>
                          </div>
                        </Grid2>
                      </div>
                    </>
                  )}
                </div>

                <div style={{ background: C.tealFaint, border: `1.5px solid ${C.tealBorder}`, borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: C.teal, letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: "DM Sans", marginBottom: 12 }}>CPF at a Glance</div>
                  <div style={{ display: "grid", gridTemplateColumns: partner ? "1fr 1fr 1fr 1fr" : "1fr 1fr 1fr", gap: 12 }}>
                    {partner && <div><div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Your CPF LIFE</div><div style={{ fontSize: 15, fontWeight: 700, color: C.dark, fontFamily: "DM Sans" }}>{fmtMo(calc.myM)}</div></div>}
                    {partner && <div><div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Partner CPF LIFE</div><div style={{ fontSize: 15, fontWeight: 700, color: C.dark, fontFamily: "DM Sans" }}>{fmtMo(calc.parM)}</div></div>}
                    {!partner && <div><div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>CPF LIFE at 65</div><div style={{ fontSize: 15, fontWeight: 700, color: C.teal, fontFamily: "DM Sans" }}>{fmtMo(calc.myM)}</div></div>}
                    <div><div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Withdrawable at 55</div><div style={{ fontSize: 15, fontWeight: 700, color: C.blue, fontFamily: "DM Sans" }}>{fmt(calc.withdrawable55)}</div></div>
                    <div><div style={{ fontSize: 11, color: C.mid, fontFamily: "DM Sans", marginBottom: 3 }}>Portfolio target</div><div style={{ fontSize: 15, fontWeight: 700, color: C.dark, fontFamily: "DM Sans" }}>{fmt(calc.fi)}</div></div>
                  </div>
                </div>

                <RetirementStory calc={calc} />

                <div style={{ background: C.white, border: `1.5px solid ${C.border}`, borderRadius: 12, padding: "20px 14px 14px", marginBottom: 20 }}>
                  {/* Header + toggle */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: C.mid, letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: "DM Sans" }}>Portfolio Projection</div>
                    <div style={{ display: "inline-flex", background: C.bg, borderRadius: 8, padding: 3, border: `1px solid ${C.border}` }}>
                      {["table", "chart"].map(v => (
                        <button key={v} onClick={() => setChartView(v)} style={{
                          padding: "5px 14px", borderRadius: 6, border: "none", cursor: "pointer",
                          fontSize: 11, fontWeight: 600, fontFamily: "DM Sans",
                          background: chartView === v ? C.teal : "transparent",
                          color: chartView === v ? "#fff" : C.mid,
                          transition: "all 0.15s",
                        }}>
                          {v === "chart" ? "📈 Chart" : "📋 Table"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {chartView === "chart" ? (
                    <>
                      <div style={{ fontSize: 12, color: C.mid, fontFamily: "DM Sans", marginBottom: 16, lineHeight: 1.5 }}>
                        Teal area = your portfolio. Amber dashed line = minimum needed at each age to coast to your FI number. Dips are education costs hitting the portfolio.
                      </div>
                      <ResponsiveContainer width="100%" height={220}>
                        <ComposedChart data={calc.chart} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F0EDE7" />
                          <XAxis dataKey="age" tick={{ fontSize: 10, fontFamily: "DM Sans", fill: C.mid }} tickLine={false} axisLine={false} />
                          <YAxis tickFormatter={v => fmt(v)} tick={{ fontSize: 9, fontFamily: "DM Sans", fill: C.mid }} tickLine={false} axisLine={false} width={52} />
                          <Tooltip content={<ChartTip />} />
                          <Area type="monotone" dataKey="portfolio" name="Portfolio" stroke={C.teal} fill={C.tealFaint} strokeWidth={2.5} dot={false} />
                          <Line type="monotone" dataKey="target" name="Coast Target" stroke={C.amber} strokeWidth={2} strokeDasharray="5 3" dot={false} />
                          {calc.coastAge && (
                            <ReferenceLine x={calc.coastAge} stroke={C.teal} strokeDasharray="4 3"
                              label={{ value: "Coast ✓", position: "top", fontSize: 10, fill: C.teal, fontFamily: "DM Sans" }}
                            />
                          )}
                          {calc.edus.map((e, i) => e.yr > 0 && (
                            <ReferenceLine key={i} x={calc.primary + e.yr}
                              stroke={e.fundingSource === "portfolio" ? C.amber : e.fundingSource === "cpf_cash" ? C.blue : C.teal}
                              strokeDasharray="2 4" opacity={0.6}
                              label={{ value: e.fundingSource === "portfolio" ? "Uni↓" : e.fundingSource === "cpf_cash" ? "Uni(CPF)" : "Uni(OA)", position: "insideTopRight", fontSize: 9, fill: e.fundingSource === "portfolio" ? C.amber : C.blue, fontFamily: "DM Sans" }}
                            />
                          ))}
                        </ComposedChart>
                      </ResponsiveContainer>
                    </>
                  ) : (
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, fontFamily: "DM Sans" }}>
                        <thead>
                          <tr>
                            <th style={{ padding: "9px 10px", background: "#4A5568", color: "#fff", textAlign: "center", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Age</th>
                            <th style={{ padding: "9px 10px", background: "#4A5568", color: "#fff", textAlign: "right", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Contributions</th>
                            <th style={{ padding: "9px 10px", background: "#4A5568", color: "#fff", textAlign: "right", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Returns</th>
                            <th style={{ padding: "9px 10px", background: "#4A5568", color: "#fff", textAlign: "right", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Edu Cost</th>
                            <th style={{ padding: "9px 10px", background: "#3B82F6", color: "#fff", textAlign: "right", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Total Invested</th>
                            <th style={{ padding: "9px 10px", background: C.amber,   color: "#fff", textAlign: "right", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Accrued Returns</th>
                            <th style={{ padding: "9px 10px", background: "#22863A", color: "#fff", textAlign: "right", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const nomR = ret / 100;
                            const rows = [];
                            let port = assets;
                            let totalInvested = assets;
                            let totalReturns = 0;
                            let coastedFlag = calc.coasted;

                            for (let i = 0; i < calc.chart.length; i++) {
                              const age = calc.chart[i].age;
                              let yearContribs = 0, yearReturns = 0, yearEdu = 0;

                              if (i > 0) {
                                const prevBal = rows[i - 1].balance;
                                yearContribs = coastedFlag ? 0 : contrib * 12;
                                yearReturns = Math.round(prevBal * nomR);
                                const eduHits = (calc.portEdus || []).filter(e => e.yr === i);
                                yearEdu = Math.round(eduHits.reduce((s, e) => s + e.amt, 0));
                                port = Math.max(0, prevBal + yearContribs + yearReturns - yearEdu);
                                totalInvested = Math.max(0, totalInvested + yearContribs - yearEdu);
                                totalReturns += yearReturns;
                              }

                              const isCoastYear = calc.coastAge === age;
                              const isRetireYear = retireAge === age;
                              if (isCoastYear) coastedFlag = true;

                              rows.push({
                                age, yearContribs, yearReturns, yearEdu,
                                totalInvested,
                                totalReturns,
                                balance: i === 0 ? assets : port,
                                isCoastYear, isRetireYear,
                              });
                            }

                            // Find first wipeout row index, truncate there
                            const wipeoutIdx = rows.findIndex(r => r.balance === 0 && r.yearEdu > 0);
                            const visibleRows = wipeoutIdx >= 0 ? rows.slice(0, wipeoutIdx + 1) : rows;

                            return visibleRows.map((r, i) => {
                              const prevBal = i > 0 ? visibleRows[i - 1].balance : null;
                              const change = prevBal !== null ? r.balance - prevBal : null;
                              const isWipeout = r.balance === 0 && r.yearEdu > 0;
                              const rowBg = isWipeout ? C.redFaint : r.isCoastYear ? "#EBF8F5" : r.isRetireYear ? C.amberFaint : i % 2 === 0 ? C.white : "#F8F7F5";
                              const labelColor = isWipeout ? C.red : r.isCoastYear ? C.teal : r.isRetireYear ? C.amber : C.dark;
                              const bold = isWipeout || r.isCoastYear || r.isRetireYear;

                              return (
                                <React.Fragment key={i}>
                                  <tr style={{ background: rowBg }}>
                                    <td style={{ padding: "7px 10px", textAlign: "center", borderBottom: `1px solid ${C.border}`, fontWeight: bold ? 700 : 600, color: labelColor, whiteSpace: "nowrap" }}>
                                      {r.age}{r.isCoastYear ? " 🎯" : r.isRetireYear ? " 🏖️" : isWipeout ? " 🚨" : ""}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", borderBottom: `1px solid ${C.border}`, color: C.mid }}>
                                      {i === 0 ? fmt(assets) : r.yearContribs > 0 ? fmt(r.yearContribs) : "—"}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", borderBottom: `1px solid ${C.border}`, color: C.mid }}>
                                      {i === 0 ? "—" : fmt(r.yearReturns)}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", borderBottom: `1px solid ${C.border}`, color: r.yearEdu > 0 ? C.red : C.light }}>
                                      {r.yearEdu > 0 ? `−${fmt(r.yearEdu)}` : "—"}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", borderBottom: `1px solid ${C.border}`, color: "#2563EB", fontWeight: 600 }}>
                                      {fmt(r.totalInvested)}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", borderBottom: `1px solid ${C.border}`, color: C.amber, fontWeight: 600 }}>
                                      {i === 0 ? "—" : fmt(r.totalReturns)}
                                    </td>
                                    <td style={{ padding: "7px 10px", textAlign: "right", borderBottom: `1px solid ${C.border}` }}>
                                      <div style={{ fontWeight: 700, color: isWipeout ? C.red : "#22863A" }}>{fmt(r.balance)}</div>
                                      {change !== null && !isWipeout && (
                                        <div style={{ fontSize: 10, color: change >= 0 ? C.teal : C.red, fontWeight: 400 }}>
                                          {change >= 0 ? "+" : ""}{fmt(change)}
                                        </div>
                                      )}
                                      {isWipeout && (
                                        <div style={{ fontSize: 10, color: C.red, fontWeight: 700 }}>−{fmt(Math.abs(change))}</div>
                                      )}
                                    </td>
                                  </tr>
                                  {isWipeout && (
                                    <tr>
                                      <td colSpan={7} style={{ padding: "14px 16px", background: C.redFaint, borderBottom: `2px solid ${C.redBorder}` }}>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: C.red, fontFamily: "DM Sans", marginBottom: 4 }}>
                                          🚨 Education cost exceeds portfolio — projection stops here
                                        </div>
                                        <div style={{ fontSize: 11, color: C.dark, fontFamily: "DM Sans", lineHeight: 1.6 }}>
                                          Your portfolio of <strong>{fmt(prevBal)}</strong> at age {r.age} cannot cover the <strong>{fmt(r.yearEdu)}</strong> education bill. You're <strong>{fmt(r.yearEdu - (prevBal || 0))}</strong> short. Increase contributions, choose a different destination or field, or plan to supplement from savings or CPF cash.
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                      <div style={{ fontSize: 10, color: C.mid, fontFamily: "DM Sans", padding: "10px 4px 0", lineHeight: 1.7 }}>
                        Contributions stop at 🎯 CoastFIRE age. Edu costs shown are portfolio-funded only — local uni and overseas uni costs after your age 55 are paid from CPF. Returns calculated on start-of-year balance.
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
