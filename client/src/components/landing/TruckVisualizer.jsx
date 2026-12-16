import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { TRUCK } from "./data";

/**
 * Interactive "how much of a truck do you need?" visualizer.
 * Toggle whole-truck vs shared mode and slide your cargo size (CBM)
 * to see how much of a 30 CBM truck is actually working.
 */
export default function TruckVisualizer() {
  const navigate = useNavigate();
  const [wholeTruck, setWholeTruck] = useState(false);
  const [cargoCbm, setCargoCbm] = useState(4);

  const { capacityCbm: truckCap, others, otherColors } = TRUCK;
  const othersSum = others.reduce((a, b) => a + b, 0);
  const workingPct = wholeTruck
    ? Math.round((cargoCbm / truckCap) * 100)
    : Math.round(((othersSum + cargoCbm) / truckCap) * 100);
  const openCbm = wholeTruck
    ? truckCap - cargoCbm
    : Math.max(truckCap - othersSum - cargoCbm, 0);

  const toggleCls = (active) =>
    `py-2 px-3 rounded-[var(--r)] text-xs font-semibold transition cursor-pointer ${
      active
        ? "bg-[var(--steel-2)] text-white shadow"
        : "text-[var(--on-steel-mut)] hover:text-white"
    }`;

  return (
    <div className="w-full max-w-2xl mx-auto bg-[var(--steel-2)] border border-[var(--line-inv)] rounded-[var(--r)] p-5 sm:p-6 shadow-2xl">
      <h3 className="text-lg sm:text-xl text-white">
        How much of a truck do you need?
      </h3>
      <p className="text-xs text-[var(--on-steel-mut)] mt-1 mb-4">
        Slide to set your shipment size in cubic metres (CBM).
      </p>

      {/* Segmented mode toggle */}
      <div
        className="grid grid-cols-2 rounded-[var(--r)] bg-[var(--steel)] p-1 border border-[var(--line-inv)] mb-4"
        role="group"
        aria-label="Booking style"
      >
        <button
          type="button"
          aria-pressed={wholeTruck}
          onClick={() => setWholeTruck(true)}
          className={toggleCls(wholeTruck)}
        >
          Book a whole truck
        </button>
        <button
          type="button"
          aria-pressed={!wholeTruck}
          onClick={() => setWholeTruck(false)}
          className={toggleCls(!wholeTruck)}
        >
          Share a truck
        </button>
      </div>

      {/* Visual Truck Diagram */}
      <div className="flex items-stretch">
        <div
          className="flex-1 h-16 rounded-l-lg border-2 border-white/20 bg-[var(--steel)] flex overflow-hidden text-xs font-semibold text-white"
          role="img"
          aria-label="Truck space diagram"
        >
          {!wholeTruck &&
            others.map((v, i) => (
              <span
                key={i}
                style={{ flex: v, background: otherColors[i] }}
                className="flex items-center justify-center border-r border-black/25 num"
              >
                {v}
              </span>
            ))}
          <span
            style={{ flex: cargoCbm }}
            className="flex items-center justify-center bg-[var(--signal)] text-[var(--on-signal)] border-r border-black/25 num px-1 text-center"
          >
            {wholeTruck ? cargoCbm : `You ${cargoCbm}`}
          </span>
          <span
            style={{
              flex: openCbm,
              backgroundImage:
                "repeating-linear-gradient(-45deg, rgba(255,255,255,0.06), rgba(255,255,255,0.06) 6px, transparent 6px, transparent 12px)",
            }}
            className="flex items-center justify-center text-[11px] text-[var(--on-steel-mut)] px-1 text-center"
          >
            {wholeTruck
              ? "Empty space, still paid for"
              : openCbm > 3
                ? "Open"
                : ""}
          </span>
        </div>
        {/* Truck cab */}
        <div
          className="w-11 bg-[var(--steel)] border-y-2 border-r-2 border-white/20 rounded-r-lg flex items-start justify-end p-2"
          aria-hidden="true"
        >
          <div className="w-4 h-4 rounded-sm bg-[var(--info)]/80" />
        </div>
      </div>
      {/* Wheels */}
      <div className="flex justify-between px-6 -mt-2 mb-4" aria-hidden="true">
        <span className="w-5 h-5 rounded-full bg-[var(--steel)] border-2 border-white/30 inline-block" />
        <span className="w-5 h-5 rounded-full bg-[var(--steel)] border-2 border-white/30 inline-block" />
        <span className="w-5 h-5 rounded-full bg-[var(--steel)] border-2 border-white/30 inline-block" />
      </div>

      {/* Slider */}
      <div className="flex justify-between text-xs uppercase tracking-wider text-[var(--on-steel-mut)] mb-1.5">
        <span>Your cargo</span>
        <span className="text-white font-semibold num">{cargoCbm} CBM</span>
      </div>
      <input
        type="range"
        min="1"
        max="15"
        value={cargoCbm}
        onChange={(e) => setCargoCbm(Number(e.target.value))}
        className="w-full accent-[var(--signal)] cursor-pointer mb-4"
        aria-label="Your cargo size in CBM"
      />

      {/* Readout */}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <div className="p-3 rounded-[var(--r)] bg-[var(--steel)]/80 border border-[var(--line-inv)]">
          <div className="text-2xl font-h text-white num">{workingPct}%</div>
          <div className="text-xs text-[var(--on-steel-mut)]">
            of the truck is working
          </div>
        </div>
        <div className="p-3 rounded-[var(--r)] bg-[var(--steel)]/80 border border-[var(--line-inv)]">
          <div className="text-2xl font-h text-white num">{openCbm}</div>
          <div className="text-xs text-[var(--on-steel-mut)]">
            {wholeTruck ? "CBM travelling empty" : "CBM still open"}
          </div>
        </div>
      </div>

      <p className="text-xs text-[var(--on-steel-mut)] leading-relaxed">
        {wholeTruck
          ? `Only ${cargoCbm} of 30 CBM is working. The rest of the truck travels empty.`
          : `Your ${cargoCbm} CBM sits beside four other small exporters. ${openCbm} CBM is still open for more bookings, so the truck leaves nearly full.`}
      </p>
      <button
        type="button"
        onClick={() => navigate("/app")}
        className="mt-3 text-xs font-semibold text-[var(--signal-2)] hover:text-white transition inline-flex items-center gap-1 cursor-pointer"
      >
        Book this space →
      </button>
    </div>
  );
}
