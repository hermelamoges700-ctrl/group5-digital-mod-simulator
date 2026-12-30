import { useState } from 'react';
import {
  type BaseModulationId,
  type ModulationId,
  type SweepPoint,
  CORE_MODULATIONS,
  MODULATION_SPECS,
  formatSci,
  selectAdaptiveScheme,
  theoreticalBer,
  theoreticalSer,
} from '../lib/modulation';

interface BerCurveChartProps {
  modulation: ModulationId;
  activeScheme: BaseModulationId;
  gray: boolean;
  ebn0Db: number;
  targetBer: number;
  sweep: SweepPoint[];
  showExtraMods: boolean;
}

const X_MIN = -2;
const X_MAX = 20;
const Y_MIN_EXP = -6;
const Y_MAX_EXP = 0;

export function BerCurveChart({
  modulation,
  activeScheme,
  gray,
  ebn0Db,
  targetBer,
  sweep,
  showExtraMods,
}: BerCurveChartProps) {
  const [showSer, setShowSer] = useState(true);
  const [showNonGrayRef, setShowNonGrayRef] = useState(true);
  const [showOverlay, setShowOverlay] = useState(false);
  const [hoverDb, setHoverDb] = useState<number | null>(null);

  const width = 820;
  const height = 390;
  const pad = { top: 22, right: 24, bottom: 44, left: 60 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const toX = (db: number) => pad.left + ((db - X_MIN) / (X_MAX - X_MIN)) * pw;
  const toY = (val: number) => {
    const clamped = Math.max(Math.pow(10, Y_MIN_EXP), Math.min(1, val));
    const logV = Math.log10(clamped);
    return pad.top + ((Y_MAX_EXP - logV) / (Y_MAX_EXP - Y_MIN_EXP)) * ph;
  };

  const buildCurvePath = (fn: (db: number) => number, step = 0.25): string => {
    let d = '';
    let penDown = false;
    for (let db = X_MIN; db <= X_MAX + 0.001; db += step) {
      const val = fn(db);
      if (val < Math.pow(10, Y_MIN_EXP) * 0.6) {
        penDown = false;
        continue;
      }
      const x = toX(db);
      const y = toY(val);
      d += `${penDown ? 'L' : 'M'} ${x.toFixed(2)} ${y.toFixed(2)} `;
      penDown = true;
    }
    return d;
  };

  const overlayMods: BaseModulationId[] = showExtraMods
    ? ['BPSK', 'QPSK', '4PAM', '8PSK', '16QAM', '64QAM']
    : CORE_MODULATIONS;

  const activeSpec = MODULATION_SPECS[activeScheme];
  const isAdaptive = modulation === 'ADAPTIVE';

  const primaryBerFn = (db: number) => {
    if (isAdaptive) {
      const sch = selectAdaptiveScheme(db, targetBer, gray);
      return theoreticalBer(sch, db, gray);
    }
    return theoreticalBer(activeScheme, db, gray);
  };

  const primarySerFn = (db: number) => {
    if (isAdaptive) {
      const sch = selectAdaptiveScheme(db, targetBer, gray);
      return theoreticalSer(sch, db);
    }
    return theoreticalSer(activeScheme, db);
  };

  const primaryColor = isAdaptive ? '#0f172a' : activeSpec.defaultColor;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const rawDb = X_MIN + ((relX - pad.left) / pw) * (X_MAX - X_MIN);
    if (rawDb < X_MIN || rawDb > X_MAX) {
      setHoverDb(null);
      return;
    }
    setHoverDb(Math.round(rawDb * 5) / 5);
  };

  // Find closest sweep point to hoverDb
  const hoverSweepPt =
    hoverDb !== null && sweep.length > 0
      ? sweep.reduce((best, p) =>
          Math.abs(p.ebn0Db - hoverDb) < Math.abs(best.ebn0Db - hoverDb) ? p : best
        )
      : null;
  const showSnapSweep =
    hoverDb !== null && hoverSweepPt && Math.abs(hoverSweepPt.ebn0Db - hoverDb) <= 0.6;

  const targetY = toY(targetBer);
  const currentX = toX(ebn0Db);
  const currentTheoryBer = primaryBerFn(ebn0Db);

  // Check SER != BER insight ratio
  const currentTheorySer = primarySerFn(ebn0Db);
  const kActive = activeSpec.k;
  const ratio = currentTheorySer > 1e-12 ? currentTheoryBer / currentTheorySer : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            BER &amp; SER Performance vs. Eb/N0 (AWGN)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAdaptive
              ? `Adaptive modulation targeting BER ≤ ${targetBer.toExponential(0)} (sawtooth switching between BPSK → QPSK → 8-PSK → 16-QAM → 64-QAM)`
              : `${activeSpec.name} · ${gray ? 'Gray' : 'Natural'} · BER: ${
                  activeSpec.berFormulaType === 'exact'
                    ? 'Exact closed-form'
                    : 'Nearest-neighbor approx.'
                } · SER: ${
                  activeSpec.serFormulaType === 'exact'
                    ? activeScheme === '8PSK'
                      ? 'Exact Craig integral'
                      : 'Exact closed-form'
                    : 'Approx.'
                }`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showSer}
              onChange={(e) => setShowSer(e.target.checked)}
              className="accent-blue-700"
            />
            SER curve
          </label>
          {!isAdaptive && activeSpec.supportsNonGray && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showNonGrayRef}
                onChange={(e) => setShowNonGrayRef(e.target.checked)}
                className="accent-blue-700"
              />
              {gray ? 'Non-Gray ref.' : 'Gray ref.'}
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showOverlay}
              onChange={(e) => setShowOverlay(e.target.checked)}
              className="accent-blue-700"
            />
            Overlay schemes
          </label>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block cursor-crosshair select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverDb(null)}
          role="img"
          aria-label="BER and SER curves versus Eb/N0 in decibels"
        >
          <rect
            x={pad.left}
            y={pad.top}
            width={pw}
            height={ph}
            fill="#fafbfd"
            stroke="#cbd5e1"
            strokeWidth={1}
          />

          {/* Vertical grid ticks */}
          {Array.from({ length: 12 }, (_, idx) => X_MIN + idx * 2).map((db) => (
            <g key={db}>
              <line
                x1={toX(db)}
                y1={pad.top}
                x2={toX(db)}
                y2={pad.top + ph}
                stroke="#e8edf3"
                strokeWidth={1}
              />
              <text
                x={toX(db)}
                y={pad.top + ph + 16}
                textAnchor="middle"
                className="font-mono text-[10.5px] fill-slate-500"
              >
                {db}
              </text>
            </g>
          ))}

          {/* Logarithmic horizontal grid & minor ticks */}
          {[-6, -5, -4, -3, -2, -1, 0].map((exp) => {
            const majorY = toY(Math.pow(10, exp));
            return (
              <g key={exp}>
                <line
                  x1={pad.left}
                  y1={majorY}
                  x2={pad.left + pw}
                  y2={majorY}
                  stroke="#dde4ee"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={majorY + 3.5}
                  textAnchor="end"
                  className="font-mono text-[10.5px] fill-slate-600"
                >
                  10{exp === 0 ? '⁰' : exp === -1 ? '⁻¹' : exp === -2 ? '⁻²' : exp === -3 ? '⁻³' : exp === -4 ? '⁻⁴' : exp === -5 ? '⁻⁵' : '⁻⁶'}
                </text>
                {exp < 0 &&
                  [2, 5].map((m) => (
                    <line
                      key={m}
                      x1={pad.left}
                      y1={toY(m * Math.pow(10, exp))}
                      x2={pad.left + pw}
                      y2={toY(m * Math.pow(10, exp))}
                      stroke="#f1f5f9"
                      strokeWidth={1}
                    />
                  ))}
              </g>
            );
          })}

          {/* Target BER line */}
          <line
            x1={pad.left}
            y1={targetY}
            x2={pad.left + pw}
            y2={targetY}
            stroke="#b45309"
            strokeWidth={1.25}
            strokeDasharray="6 4"
          />
          <text
            x={pad.left + 8}
            y={targetY - 5}
            className="font-mono text-[10px] fill-amber-700 font-medium"
          >
            Target BER = {targetBer.toExponential(0)}
          </text>

          {/* Clip curves inside plot area */}
          <defs>
            <clipPath id="berPlotClip">
              <rect x={pad.left} y={pad.top} width={pw} height={ph} />
            </clipPath>
          </defs>

          <g clipPath="url(#berPlotClip)">
            {/* Optional multi-modulation overlay */}
            {showOverlay &&
              overlayMods.map((mId) => {
                if (mId === activeScheme && !isAdaptive) return null;
                const sp = MODULATION_SPECS[mId];
                return (
                  <path
                    key={mId}
                    d={buildCurvePath((db) => theoreticalBer(mId, db, true), 0.3)}
                    fill="none"
                    stroke={sp.defaultColor}
                    strokeWidth={1.35}
                    strokeOpacity={0.38}
                  />
                );
              })}

            {/* Gray / Non-Gray comparison reference curve */}
            {!isAdaptive && activeSpec.supportsNonGray && showNonGrayRef && (
              <path
                d={buildCurvePath((db) => theoreticalBer(activeScheme, db, !gray), 0.25)}
                fill="none"
                stroke="#e11d48"
                strokeWidth={1.4}
                strokeDasharray="2 4"
                strokeOpacity={0.8}
              />
            )}

            {/* Theoretical SER curve */}
            {showSer && (
              <path
                d={buildCurvePath(primarySerFn, isAdaptive ? 0.1 : 0.25)}
                fill="none"
                stroke={primaryColor}
                strokeWidth={1.6}
                strokeDasharray="6 4"
                strokeOpacity={0.75}
              />
            )}

            {/* Theoretical BER curve */}
            <path
              d={buildCurvePath(primaryBerFn, isAdaptive ? 0.1 : 0.2)}
              fill="none"
              stroke={primaryColor}
              strokeWidth={2.4}
            />

            {/* Current operating Eb/N0 vertical line */}
            <line
              x1={currentX}
              y1={pad.top}
              x2={currentX}
              y2={pad.top + ph}
              stroke="#1d4ed8"
              strokeWidth={1}
              strokeDasharray="3 3"
              strokeOpacity={0.55}
            />
            {currentTheoryBer >= Math.pow(10, Y_MIN_EXP) && (
              <circle
                cx={currentX}
                cy={toY(currentTheoryBer)}
                r={4.2}
                fill="#ffffff"
                stroke={primaryColor}
                strokeWidth={2.2}
              />
            )}

            {/* Simulated Monte Carlo Sweep points with 95% Wilson CI error bars */}
            {sweep.map((pt) => {
              const x = toX(pt.ebn0Db);
              const minFloor = Math.pow(10, Y_MIN_EXP);
              const showBerPt = pt.ber > 0;
              const yLow = toY(Math.max(minFloor, pt.berCiLow));
              const yHigh = toY(Math.max(minFloor, pt.berCiHigh));

              return (
                <g key={pt.ebn0Db}>
                  {pt.bitErrors > 0 && (
                    <line
                      x1={x}
                      y1={yHigh}
                      x2={x}
                      y2={yLow}
                      stroke="#0f172a"
                      strokeWidth={1.1}
                      strokeOpacity={0.6}
                    />
                  )}
                  {showSer && pt.ser > 0 && (
                    <polygon
                      points={`${x},${toY(pt.ser) - 4.2} ${x + 4.2},${toY(pt.ser)} ${x},${toY(pt.ser) + 4.2} ${x - 4.2},${toY(pt.ser)}`}
                      fill="#ffffff"
                      stroke="#0d9488"
                      strokeWidth={1.6}
                    />
                  )}
                  {showBerPt ? (
                    <circle
                      cx={x}
                      cy={toY(pt.ber)}
                      r={3.8}
                      fill="#0f172a"
                      stroke="#ffffff"
                      strokeWidth={1.2}
                    />
                  ) : (
                    <g>
                      <line
                        x1={x - 3}
                        y1={pad.top + ph - 9}
                        x2={x + 3}
                        y2={pad.top + ph - 9}
                        stroke="#b45309"
                        strokeWidth={1.5}
                      />
                      <text
                        x={x}
                        y={pad.top + ph - 12}
                        textAnchor="middle"
                        className="font-mono text-[8px] fill-amber-700"
                      >
                        0err
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Hover crosshair */}
            {hoverDb !== null && (
              <line
                x1={toX(hoverDb)}
                y1={pad.top}
                x2={toX(hoverDb)}
                y2={pad.top + ph}
                stroke="#475569"
                strokeWidth={1}
                strokeOpacity={0.4}
              />
            )}
          </g>

          {/* Axis labels */}
          <text
            x={pad.left + pw / 2}
            y={height - 10}
            textAnchor="middle"
            className="text-[12px] fill-slate-700 font-medium"
          >
            Bit energy to noise ratio, Eb/N0 (dB)
          </text>
          <text
            x={16}
            y={pad.top + ph / 2}
            textAnchor="middle"
            transform={`rotate(-90 16 ${pad.top + ph / 2})`}
            className="text-[12px] fill-slate-700 font-medium"
          >
            Error Probability (log scale)
          </text>
        </svg>

        {/* Hover readout tooltip */}
        {hoverDb !== null && (
          <div className="pointer-events-none absolute top-3 right-4 bg-white/95 border border-slate-200 rounded-md px-3 py-2 text-[11px] font-mono text-slate-700 tabular-nums shadow-sm min-w-[205px]">
            <div className="font-semibold text-slate-900 border-b border-slate-100 pb-1 mb-1">
              Eb/N0 = {hoverDb.toFixed(1)} dB
              {isAdaptive && ` · ${selectAdaptiveScheme(hoverDb, targetBer, gray)}`}
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Theory BER:</span>
              <span className="font-medium text-blue-700">{formatSci(primaryBerFn(hoverDb))}</span>
            </div>
            {showSer && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">Theory SER:</span>
                <span className="font-medium text-teal-700">{formatSci(primarySerFn(hoverDb))}</span>
              </div>
            )}
            {!isAdaptive && activeSpec.supportsNonGray && showNonGrayRef && (
              <div className="flex justify-between gap-4">
                <span className="text-slate-500">{gray ? 'Non-Gray BER:' : 'Gray BER:'}</span>
                <span className="text-rose-700">
                  {formatSci(theoreticalBer(activeScheme, hoverDb, !gray))}
                </span>
              </div>
            )}
            {showSnapSweep && hoverSweepPt && (
              <div className="border-t border-slate-100 mt-1 pt-1 space-y-0.5">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Sim BER ({hoverSweepPt.ebn0Db} dB):</span>
                  <span className="font-semibold text-slate-900">
                    {hoverSweepPt.bitErrors === 0 ? '0 obs.' : formatSci(hoverSweepPt.ber)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500">
                  {hoverSweepPt.bitErrors} err / {hoverSweepPt.simulatedBits.toLocaleString()} bits
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Legend & overlay key */}
      <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-0.5 inline-block" style={{ backgroundColor: primaryColor }} />
          Theory BER ({activeSpec.berFormulaType === 'exact' ? 'exact' : 'approx.'})
        </span>
        {showSer && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-4 border-t-2 border-dashed inline-block"
              style={{ borderColor: primaryColor }}
            />
            Theory SER ({activeSpec.serFormulaType === 'exact' ? 'exact' : 'approx.'})
          </span>
        )}
        {!isAdaptive && activeSpec.supportsNonGray && showNonGrayRef && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dotted border-rose-600 inline-block" />
            {gray ? 'Non-Gray mapping' : 'Gray mapping'}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-900 inline-block" />
          Sim BER (95% CI)
        </span>
        {showSer && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 border-2 border-teal-600 rotate-45 inline-block bg-white" />
            Sim SER
          </span>
        )}
        {showOverlay && (
          <div className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] pt-1 text-slate-500">
            <span>Overlay:</span>
            {overlayMods.map((m) => (
              <span key={m} className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 h-0.5 inline-block"
                  style={{ backgroundColor: MODULATION_SPECS[m].defaultColor }}
                />
                {MODULATION_SPECS[m].shortName}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Why SER != BER explanation */}
      <div className="mt-3 bg-slate-50 border border-slate-200/80 rounded-md px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
        <span className="font-semibold text-slate-900">Why SER ≠ BER for M &gt; 2:</span>{' '}
        Each symbol carries <span className="font-mono">k = log₂(M)</span> bits. When noise pushes a received point into an adjacent decision region, a symbol error occurs, yet with Gray mapping only <span className="font-mono">1</span> of the <span className="font-mono">k</span> bits typically flips—so at high SNR <span className="font-mono">BER ≈ SER / k</span>. Right now for{' '}
        <span className="font-semibold">{activeSpec.name}</span> (<span className="font-mono">k = {kActive}</span>) at{' '}
        <span className="font-mono tabular-nums">{ebn0Db.toFixed(1)} dB</span>, theory gives{' '}
        <span className="font-mono tabular-nums">BER / SER = {ratio.toFixed(3)}</span>{' '}
        (high-SNR Gray limit: <span className="font-mono tabular-nums">{(1 / kActive).toFixed(3)}</span>).
        {!gray && activeSpec.supportsNonGray && (
          <span className="text-rose-700 font-medium">
            {' '}With non-Gray mapping, adjacent symbols can differ by 2+ bits, raising BER above SER/k.
          </span>
        )}
      </div>
    </div>
  );
}
