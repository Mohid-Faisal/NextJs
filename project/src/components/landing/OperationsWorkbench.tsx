"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BookOpenCheck, Building2, Calculator, Check, MapPin, Shield } from "lucide-react";

type WorkbenchMode = "dispatch" | "tracking" | "ledger" | "branches";

const MODES: { id: WorkbenchMode; label: string; icon: typeof Calculator }[] = [
  { id: "dispatch", label: "Dispatch & rates", icon: Calculator },
  { id: "tracking", label: "Public tracking", icon: MapPin },
  { id: "ledger", label: "Double-entry ledger", icon: BookOpenCheck },
  { id: "branches", label: "Multi-branch control", icon: Building2 },
];

const CORRIDORS = [
  { id: "lhe-lhr", label: "Lahore to London", zone: "Zone 4 (UK)", baseRate: 8400, perKg: 2150, transitDays: "3 to 4 business days", remoteSurcharge: 4800 },
  { id: "khi-dxb", label: "Karachi to Dubai", zone: "Zone 2 (GCC)", baseRate: 4600, perKg: 1350, transitDays: "1 to 2 business days", remoteSurcharge: 3200 },
  { id: "isb-jfk", label: "Islamabad to New York", zone: "Zone 6 (North America)", baseRate: 11200, perKg: 2750, transitDays: "4 to 5 business days", remoteSurcharge: 5400 },
];

const CARRIERS = [
  { id: "dhl", name: "DHL Express", factor: 1.08 },
  { id: "fedex", name: "FedEx", factor: 1.0 },
  { id: "ups", name: "UPS", factor: 1.04 },
  { id: "skynet", name: "Skynet", factor: 0.92 },
];

const SAMPLE_SHIPMENTS = [
  {
    id: "420001", corridor: "Lahore (LHE) to London (LHR)", carrier: "DHL Express", weight: "6.5 kg",
    status: "Out for final delivery", progress: 0.84,
    events: [
      { stage: "Booking confirmed", location: "Lahore Gulberg Hub", time: "Day 1, 09:14" },
      { stage: "Export customs cleared", location: "Allama Iqbal Cargo", time: "Day 1, 22:40" },
      { stage: "Arrived destination hub", location: "London Heathrow", time: "Day 3, 06:15" },
      { stage: "Out for final delivery", location: "Westminster Courier Van", time: "Day 3, 11:05" },
    ],
  },
  {
    id: "420184", corridor: "Karachi (KHI) to Dubai (DXB)", carrier: "Skynet", weight: "12.0 kg",
    status: "Customs released at destination", progress: 0.62,
    events: [
      { stage: "Consignment manifested", location: "Karachi Shahrah Hub", time: "Day 1, 14:20" },
      { stage: "Airway bill uplifted", location: "Jinnah Air Freight", time: "Day 1, 23:10" },
      { stage: "Customs released", location: "Dubai Al Quoz Facility", time: "Day 2, 08:30" },
      { stage: "Scheduled local dispatch", location: "Dubai Hub", time: "Pending" },
    ],
  },
  {
    id: "420309", corridor: "Islamabad (ISB) to New York (JFK)", carrier: "FedEx", weight: "3.2 kg",
    status: "In transit across Atlantic", progress: 0.45,
    events: [
      { stage: "Parcel picked up", location: "Islamabad Blue Area", time: "Day 1, 11:00" },
      { stage: "Export manifest closed", location: "Islamabad Intl Hub", time: "Day 1, 19:45" },
      { stage: "Transit scan", location: "Cologne European Sort", time: "Day 2, 16:12" },
      { stage: "JFK arrival & delivery", location: "New York JFK", time: "Scheduled" },
    ],
  },
];

const LEDGER_EVENTS = [
  {
    id: "invoice", label: "Shipment invoice", reference: "INV-2026-4201", note: "Customer billed upon waybill confirmation",
    rows: [
      { account: "1100 Accounts Receivable", debit: 24800, credit: 0 },
      { account: "4000 International Freight Revenue", debit: 0, credit: 21400 },
      { account: "2200 Fuel & Remote Surcharge Payable", debit: 0, credit: 3400 },
    ],
  },
  {
    id: "payment", label: "Customer payment", reference: "RCP-2026-1892", note: "Partial or full settlement allocated across open invoices",
    rows: [
      { account: "1020 Bank Checking (PKR)", debit: 24800, credit: 0 },
      { account: "1100 Accounts Receivable", debit: 0, credit: 24800 },
    ],
  },
  {
    id: "vendor", label: "Vendor carrier bill", reference: "VND-DHL-9084", note: "Carrier uplift cost posted directly to COGS and AP",
    rows: [
      { account: "5100 Linehaul & Carrier Cost", debit: 16200, credit: 0 },
      { account: "2000 Accounts Payable (DHL)", debit: 0, credit: 16200 },
    ],
  },
];

const BRANCHES = [
  {
    id: "lhe", name: "Lahore HQ", prefix: "PSS-LHE", currency: "PKR", users: 12, monthlyVolume: "1,480 shipments",
    permissions: [
      { role: "Owner", flags: [true, true, true, true] },
      { role: "Branch Admin", flags: [true, true, false, true] },
      { role: "Accountant", flags: [false, false, true, false] },
      { role: "Desk Staff", flags: [true, false, false, false] },
    ],
  },
  {
    id: "khi", name: "Karachi Port", prefix: "PSS-KHI", currency: "PKR / USD", users: 8, monthlyVolume: "920 shipments",
    permissions: [
      { role: "Owner", flags: [true, true, true, true] },
      { role: "Branch Admin", flags: [true, true, false, false] },
      { role: "Accountant", flags: [false, false, true, false] },
      { role: "Desk Staff", flags: [true, false, false, false] },
    ],
  },
  {
    id: "isb", name: "Islamabad Desk", prefix: "PSS-ISB", currency: "PKR", users: 5, monthlyVolume: "540 shipments",
    permissions: [
      { role: "Owner", flags: [true, true, true, true] },
      { role: "Branch Admin", flags: [true, false, false, false] },
      { role: "Accountant", flags: [false, false, true, false] },
      { role: "Desk Staff", flags: [true, false, false, false] },
    ],
  },
];

const BARCODE_WIDTHS = [2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 2, 2, 1, 3, 1, 2, 1, 1, 2, 3];
const PERMISSION_COLS = ["Role", "Dispatch", "Rate sheets", "General ledger", "Session revoke"];

function SegmentedBar<T extends string>({
  options, value, onChange, gridClass, buttonClass = "px-3.5 py-2.5 text-left text-sm",
}: {
  options: { id: T; label: ReactNode }[]; value: T; onChange: (id: T) => void; gridClass: string; buttonClass?: string;
}) {
  return (
    <div className={`grid ${gridClass} rounded-xl overflow-hidden border border-blue-200/80 divide-blue-200/80 shadow-2xs`}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`${buttonClass} font-semibold transition-colors duration-200 cursor-pointer ${
            opt.id === value ? "bg-[#0057FF] text-white" : "bg-white text-[#0B1F3A] hover:bg-[#F0F6FF]"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function KeyValueList({ rows, className = "space-y-2 text-sm" }: { rows: { label: string; value: string; tabular?: boolean }[]; className?: string }) {
  return (
    <dl className={className}>
      {rows.map((row) => (
        <div key={row.label} className="flex justify-between gap-3">
          <dt className="text-[#475569]">{row.label}</dt>
          <dd className={`font-semibold text-[#0B1F3A] text-right ${row.tabular ? "tabular-nums" : ""}`}>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function OperationsWorkbench() {
  const shouldReduceMotion = useReducedMotion();
  const [mode, setMode] = useState<WorkbenchMode>("dispatch");
  const [corridorId, setCorridorId] = useState("lhe-lhr");
  const [carrierId, setCarrierId] = useState("dhl");
  const [weight, setWeight] = useState(6.5);
  const [isRemoteArea, setIsRemoteArea] = useState(false);
  const [shipmentId, setShipmentId] = useState("420001");
  const [ledgerEventId, setLedgerEventId] = useState("invoice");
  const [branchId, setBranchId] = useState("lhe");

  const activeCorridor = CORRIDORS.find((c) => c.id === corridorId) ?? CORRIDORS[0];
  const activeCarrier = CARRIERS.find((c) => c.id === carrierId) ?? CARRIERS[0];
  const volumetricWeight = Number((weight * 1.12).toFixed(1));
  const chargeableWeight = Math.max(weight, volumetricWeight);
  const freightSubtotal = Math.round((activeCorridor.baseRate + chargeableWeight * activeCorridor.perKg) * activeCarrier.factor);
  const remoteFee = isRemoteArea ? activeCorridor.remoteSurcharge : 0;
  const totalQuote = freightSubtotal + remoteFee;

  const activeShipment = SAMPLE_SHIPMENTS.find((s) => s.id === shipmentId) ?? SAMPLE_SHIPMENTS[0];
  const activeLedger = LEDGER_EVENTS.find((e) => e.id === ledgerEventId) ?? LEDGER_EVENTS[0];
  const activeBranch = BRANCHES.find((b) => b.id === branchId) ?? BRANCHES[0];
  const ledgerTotalDebit = activeLedger.rows.reduce((sum, r) => sum + r.debit, 0);
  const ledgerTotalCredit = activeLedger.rows.reduce((sum, r) => sum + r.credit, 0);

  return (
    <div className="rounded-2xl overflow-hidden border border-blue-200/80 bg-white text-[#0B1F3A] shadow-[0_18px_46px_-18px_rgba(11,31,58,0.14)]">
      <div role="tablist" aria-label="Operations workbench views" className="grid grid-cols-2 lg:grid-cols-4 border-b border-blue-200/70 bg-[#F0F6FF] select-none">
        {MODES.map(({ id, label, icon: Icon }, idx) => {
          const selected = mode === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setMode(id)}
              className={`group relative px-4 sm:px-5 py-3 text-left text-sm sm:text-[15px] font-semibold transition-all duration-200 cursor-pointer border-b lg:border-b-0 lg:border-r last:border-r-0 border-blue-200/70 flex items-center justify-between gap-2 ${
                selected ? "text-[#0057FF] bg-white" : "text-[#475569] hover:text-[#0B1F3A] hover:bg-white/75"
              }`}
            >
              {selected && (
                <motion.span
                  layoutId={shouldReduceMotion ? undefined : "workbench-tab-bar"}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#0057FF]"
                />
              )}
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 transition-colors ${selected ? "text-[#0057FF]" : "text-[#64748B] group-hover:text-[#0057FF]"}`} />
                <span className="truncate">{label}</span>
              </span>
              <span className={`hidden sm:inline-block text-[11px] font-bold tabular-nums ${selected ? "text-[#0057FF]/70" : "text-slate-400"}`}>
                0{idx + 1}
              </span>
            </button>
          );
        })}
      </div>

      {mode === "dispatch" && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-blue-200/70">
          <div className="lg:col-span-7 p-5 sm:p-6 lg:p-7 space-y-4.5">
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-[0.08em] text-[#475569]">Shipping corridor</label>
              <SegmentedBar options={CORRIDORS.map((c) => ({ id: c.id, label: c.label }))} value={corridorId} onChange={setCorridorId} gridClass="grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x" />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-[0.08em] text-[#475569]">Carrier rate sheet</label>
              <SegmentedBar options={CARRIERS.map((c) => ({ id: c.id, label: c.name }))} value={carrierId} onChange={setCarrierId} gridClass="grid-cols-2 sm:grid-cols-4 divide-x" buttonClass="px-3 py-2 text-center text-sm" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="workbench-weight" className="text-xs font-bold uppercase tracking-[0.08em] text-[#475569]">Actual parcel weight</label>
                <span className="inline-flex items-center rounded-md bg-blue-50 px-2.5 py-0.5 text-sm font-bold text-[#0057FF] tabular-nums">{weight.toFixed(1)} kg</span>
              </div>
              <input id="workbench-weight" type="range" min={0.5} max={30} step={0.5} value={weight} onChange={(e) => setWeight(parseFloat(e.target.value))} className="w-full accent-[#0057FF] cursor-pointer" />
              <div className="flex items-center justify-between text-xs text-[#475569] tabular-nums">
                <span>0.5 kg</span><span>Volumetric: {volumetricWeight.toFixed(1)} kg</span><span>30.0 kg</span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-blue-100">
              <div>
                <p className="text-sm font-semibold text-[#0B1F3A]">Remote area postal check</p>
                <p className="text-xs text-[#475569]">Automatically adds carrier remote-delivery surcharge when matched.</p>
              </div>
              <button
                type="button" role="switch" aria-checked={isRemoteArea} aria-label="Toggle remote area surcharge"
                onClick={() => setIsRemoteArea((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${isRemoteArea ? "bg-[#0057FF]" : "bg-blue-200"}`}
              >
                <span className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${isRemoteArea ? "translate-x-5" : "translate-x-0"}`} />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-gradient-to-br from-[#F0F6FF] via-[#F7FAFF] to-[#E6F0FF] text-[#0B1F3A] p-5 sm:p-6 lg:p-7 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between border-b border-blue-200/80 pb-3.5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#475569]">Waybill draft</p>
                  <p className="text-base font-bold text-[#0B1F3A] tabular-nums mt-0.5">PSS-420814</p>
                </div>
                <svg viewBox="0 0 120 32" className="h-7 w-24 text-[#0B1F3A]/85" aria-hidden="true">
                  {BARCODE_WIDTHS.reduce<{ x: number; nodes: ReactNode[] }>(
                    (acc, w, idx) => ({ x: acc.x + w * 1.8 + 2, nodes: [...acc.nodes, <rect key={idx} x={acc.x} y={2} width={w * 1.8} height={28} fill="currentColor" />] }),
                    { x: 0, nodes: [] }
                  ).nodes}
                </svg>
              </div>
              <KeyValueList rows={[
                { label: "Route & zone", value: `${activeCorridor.label} (${activeCorridor.zone})` },
                { label: "Carrier & transit", value: `${activeCarrier.name}, ${activeCorridor.transitDays}` },
                { label: "Chargeable weight", value: `${chargeableWeight.toFixed(1)} kg`, tabular: true },
                { label: "Base freight", value: `PKR ${freightSubtotal.toLocaleString()}`, tabular: true },
                { label: "Remote surcharge", value: remoteFee > 0 ? `PKR ${remoteFee.toLocaleString()}` : "Standard zone", tabular: true },
              ]} />
            </div>
            <div className="border-t border-blue-200/80 pt-4 flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#475569]">Estimated client quote</p>
                <p className="font-display text-[clamp(1.75rem,2.4vw,2.25rem)] leading-[1.06] tracking-[-0.03em] font-bold text-[#0057FF] tabular-nums mt-0.5">
                  PKR {totalQuote.toLocaleString()}
                </p>
              </div>
              <Link href="/rate-calculator" className="group inline-flex items-center gap-1.5 rounded-full bg-white border border-blue-200 hover:border-[#0057FF] hover:bg-[#0057FF] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#0B1F3A] hover:text-white transition-all duration-200 shadow-2xs shrink-0">
                <span>Full calculator</span><ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {mode === "tracking" && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-blue-200/70">
          <div className="lg:col-span-6 p-5 sm:p-6 lg:p-7 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-[0.08em] text-[#475569]">Select sample consignment</label>
              <SegmentedBar options={SAMPLE_SHIPMENTS.map((s) => ({ id: s.id, label: `#${s.id}` }))} value={shipmentId} onChange={setShipmentId} gridClass="grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x" buttonClass="px-3.5 py-2 text-left text-sm tabular-nums" />
            </div>
            <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-[#F0F6FF] to-[#E5F0FF] p-4 sm:p-5 text-[#0B1F3A] space-y-3">
              <div className="flex items-center justify-between text-xs sm:text-sm text-[#475569]">
                <span className="font-medium">{activeShipment.corridor}</span>
                <span className="tabular-nums font-semibold">{activeShipment.weight}</span>
              </div>
              <svg viewBox="0 0 420 120" className="w-full h-22" aria-hidden="true">
                <path d="M 28 88 Q 210 14 392 88" fill="none" stroke="rgba(11,31,58,0.16)" strokeWidth="1.5" strokeDasharray="4 4" />
                <path d="M 28 88 Q 210 14 392 88" fill="none" stroke="#0057FF" strokeWidth="2.5" pathLength={100} strokeDasharray={`${activeShipment.progress * 100} 100`} />
                <circle cx="28" cy="88" r="4" fill="#0B1F3A" />
                <circle cx="392" cy="88" r="4" fill="rgba(11,31,58,0.35)" />
                <circle cx={28 + 364 * activeShipment.progress} cy={(1 - activeShipment.progress) ** 2 * 88 + 2 * (1 - activeShipment.progress) * activeShipment.progress * 14 + activeShipment.progress ** 2 * 88} r="5.5" fill="#0057FF" />
              </svg>
              <div className="flex items-center justify-between border-t border-blue-200/80 pt-3">
                <span className="text-sm sm:text-base font-semibold text-[#0B1F3A]">{activeShipment.status}</span>
                <span className="text-xs sm:text-sm font-medium text-[#475569]">{activeShipment.carrier}</span>
              </div>
            </div>
          </div>
          <div className="lg:col-span-6 p-5 sm:p-6 lg:p-7 flex flex-col justify-between gap-4">
            <div className="divide-y divide-blue-100">
              {activeShipment.events.map((evt, index) => (
                <div key={evt.stage} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2.5">
                    <MapPin className={`w-4 h-4 mt-0.5 shrink-0 ${index < 3 || activeShipment.progress > 0.7 ? "text-[#0057FF]" : "text-slate-300"}`} />
                    <div>
                      <p className="text-sm font-semibold text-[#0B1F3A]">{evt.stage}</p>
                      <p className="text-xs text-[#475569]">{evt.location}</p>
                    </div>
                  </div>
                  <span className="text-xs text-[#475569] tabular-nums shrink-0">{evt.time}</span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-blue-100 flex items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-[#475569]">Branded with your tenant logo on public tracking pages.</p>
              <Link href={`/tracking?bookingId=${activeShipment.id}`} className="group inline-flex items-center gap-1.5 rounded-full bg-blue-50 hover:bg-[#0057FF] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#0057FF] hover:text-white transition-all duration-200 shrink-0">
                <span>Inspect live view</span><ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {mode === "ledger" && (
        <div role="tabpanel" className="p-5 sm:p-6 lg:p-7 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#0B1F3A]">Automated journal posting preview</h3>
              <p className="text-xs sm:text-sm text-[#475569] mt-0.5">{activeLedger.note}</p>
            </div>
            <SegmentedBar options={LEDGER_EVENTS.map((e) => ({ id: e.id, label: e.label }))} value={ledgerEventId} onChange={setLedgerEventId} gridClass="grid-cols-3 divide-x shrink-0" buttonClass="px-3 py-2 text-xs sm:text-sm" />
          </div>
          <div className="overflow-x-auto rounded-xl border border-blue-200/80">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F0F6FF] border-b border-blue-200/70 text-xs sm:text-sm font-semibold text-[#0B1F3A]">
                  <th className="py-2.5 px-4">Account</th><th className="py-2.5 px-4">Voucher ref</th>
                  <th className="py-2.5 px-4 text-right">Debit (PKR)</th><th className="py-2.5 px-4 text-right">Credit (PKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100 text-sm">
                {activeLedger.rows.map((row) => (
                  <tr key={row.account}>
                    <td className="py-2.5 px-4 font-medium text-[#0B1F3A]">{row.account}</td>
                    <td className="py-2.5 px-4 text-xs sm:text-sm text-[#475569] tabular-nums">{activeLedger.reference}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#0B1F3A]">{row.debit > 0 ? row.debit.toLocaleString() : "-"}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#0B1F3A]">{row.credit > 0 ? row.credit.toLocaleString() : "-"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#0B1F3A] text-white text-xs sm:text-sm font-semibold">
                  <td colSpan={2} className="py-2.5 px-4">Balanced general ledger entry</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">PKR {ledgerTotalDebit.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">PKR {ledgerTotalCredit.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {mode === "branches" && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-blue-200/70">
          <div className="lg:col-span-5 p-5 sm:p-6 lg:p-7 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-[0.08em] text-[#475569]">Tenant branch office</label>
              <div className="grid grid-cols-1 rounded-xl overflow-hidden divide-y border border-blue-200/80 divide-blue-200/80">
                {BRANCHES.map((branch) => {
                  const active = branch.id === branchId;
                  return (
                    <button key={branch.id} type="button" onClick={() => setBranchId(branch.id)} className={`px-3.5 py-2.5 flex items-center justify-between text-left transition-colors duration-200 cursor-pointer ${active ? "bg-[#0057FF] text-white" : "bg-white text-[#0B1F3A] hover:bg-[#F0F6FF]"}`}>
                      <span className="text-sm font-semibold">{branch.name}</span>
                      <span className={`text-xs tabular-nums ${active ? "text-blue-100" : "text-[#475569]"}`}>{branch.prefix}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <KeyValueList className="border-t border-blue-100 pt-3.5 space-y-2 text-xs sm:text-sm" rows={[
              { label: "Invoice prefix", value: activeBranch.prefix, tabular: true },
              { label: "Billing currency", value: activeBranch.currency },
              { label: "Active staff", value: `${activeBranch.users} seats`, tabular: true },
              { label: "Monthly volume", value: activeBranch.monthlyVolume, tabular: true },
            ]} />
          </div>
          <div className="lg:col-span-7 p-5 sm:p-6 lg:p-7 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#0057FF]" />
              <h3 className="text-sm sm:text-base font-bold text-[#0B1F3A]">Role-based permission matrix ({activeBranch.name})</h3>
            </div>
            <div className="overflow-x-auto rounded-xl border border-blue-200/80">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F0F6FF] border-b border-blue-200/70 text-xs sm:text-sm font-semibold text-[#0B1F3A]">
                    {PERMISSION_COLS.map((col) => <th key={col} className="py-2.5 px-3.5">{col}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-100 text-xs sm:text-sm">
                  {activeBranch.permissions.map((perm) => (
                    <tr key={perm.role}>
                      <td className="py-2.5 px-3.5 font-semibold text-[#0B1F3A]">{perm.role}</td>
                      {perm.flags.map((allowed, i) => (
                        <td key={i} className="py-2.5 px-3.5">
                          {allowed ? <Check className="w-4 h-4 text-[#0057FF]" /> : <span className="text-[#475569]">-</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
