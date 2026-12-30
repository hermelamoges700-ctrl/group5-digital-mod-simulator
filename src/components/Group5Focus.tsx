import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Play, Square } from 'lucide-react';
import {
  type SweepPoint,
  MODULATION_SPECS,
  approxGrayBer,
  computeLinkMetrics,
  formatEtb,
  formatFreq,
  formatSci,
  requiredEbn0Db,
  runMonteCarloPoint,
  runMonteCarloSweep,
  theoreticalBer,
  theoreticalSer,
} from '../lib/modulation';
import { ConstellationPlot } from './ConstellationPlot';

interface Group5FocusProps {
  gray: boolean;
  ebn0Db: number;
  numBits: number;
  rbBps: number;
  alpha: number;
  tariff: number;
  targetBer: number;
  useFixedSeed: boolean;
  seedValue: number;
  onSelectMod: (mod: '16QAM' | '64QAM') => void;
}

interface WiresharkNotes {
  wifiThroughput: string;
  hotspotThroughput: string;
  wifiRtt: string;
  hotspotRtt: string;
  wifiLoss: string;
  hotspotLoss: string;
  wifiJitter: string;
  hotspotJitter: string;
  wifiDns: string;
  hotspotDns: string;
  notes: string;
}

const EMPTY_WIRESHARK: WiresharkNotes = {
  wifiThroughput: '',
  hotspotThroughput: '',
  wifiRtt: '',
  hotspotRtt: '',
  wifiLoss: '',
  hotspotLoss: '',
  wifiJitter: '',
  hotspotJitter: '',
  wifiDns: '',
  hotspotDns: '',
  notes: '',
};

const STORAGE_KEY = 'modlab_group5_a4_wireshark_v1';
const DUAL_SWEEP_DBS = [-2, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20];
const X_MIN = -2;
const X_MAX = 20;
const Y_MIN_EXP = -6;
const Y_MAX_EXP = 0;

export function Group5Focus({
  gray,
  ebn0Db,
  numBits,
  rbBps,
  alpha,
  tariff,
  targetBer,
  useFixedSeed,
  seedValue,
  onSelectMod,
}: Group5FocusProps) {
  const [activeTab, setActiveTab] = useState<'a3' | 'a4'>('a3');
  const [showSer, setShowSer] = useState(true);
  const [showApprox, setShowApprox] = useState(true);
  const [hoverDb, setHoverDb] = useState<number | null>(null);

  // Dual Monte Carlo sweep state for 16-QAM vs 64-QAM
  const [sweep16, setSweep16] = useState<SweepPoint[]>([]);
  const [sweep64, setSweep64] = useState<SweepPoint[]>([]);
  const [isSweeping, setIsSweeping] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  // Assignment 4 report-helper state (empty by default — real Wireshark values only)
  const [ws, setWs] = useState<WiresharkNotes>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...EMPTY_WIRESHARK, ...JSON.parse(saved) };
    } catch {
      // ignore storage errors
    }
    return EMPTY_WIRESHARK;
  });
  const [copiedA4, setCopiedA4] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ws));
    } catch {
      // ignore storage errors
    }
  }, [ws]);

  // Live side-by-side single-point Monte Carlo simulations at current Eb/N0
  const pointBits = Math.min(numBits, 100_000);
  const run16 = useMemo(
    () =>
      runMonteCarloPoint({
        modulation: '16QAM',
        ebn0Db,
        numBits: pointBits,
        gray,
        targetBer,
        maxScatter: 1200,
        seed: useFixedSeed ? seedValue + 16 : undefined,
      }),
    [ebn0Db, pointBits, gray, targetBer, useFixedSeed, seedValue]
  );
  const run64 = useMemo(
    () =>
      runMonteCarloPoint({
        modulation: '64QAM',
        ebn0Db,
        numBits: pointBits,
        gray,
        targetBer,
        maxScatter: 1200,
        seed: useFixedSeed ? seedValue + 64 : undefined,
      }),
    [ebn0Db, pointBits, gray, targetBer, useFixedSeed, seedValue]
  );

  // Auto-run an initial lightweight real dual sweep on mount
  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsSweeping(true);
    const initBits = 20_000;

    (async () => {
      const res16 = await runMonteCarloSweep({
        modulation: '16QAM',
        ebn0Values: DUAL_SWEEP_DBS,
        bitsPerPoint: initBits,
        gray,
        targetBer,
        signal: controller.signal,
        onProgress: (f, db) => {
          setProgress(f * 0.5);
          setStatusText(`Running 16-QAM at ${db} dB...`);
        },
      });
      if (controller.signal.aborted) return;
      setSweep16(res16);

      const res64 = await runMonteCarloSweep({
        modulation: '64QAM',
        ebn0Values: DUAL_SWEEP_DBS,
        bitsPerPoint: initBits,
        gray,
        targetBer,
        signal: controller.signal,
        onProgress: (f, db) => {
          setProgress(0.5 + f * 0.5);
          setStatusText(`Running 64-QAM at ${db} dB...`);
        },
      });
      if (controller.signal.aborted) return;
      setSweep64(res64);
      setIsSweeping(false);
      setProgress(1);
      setStatusText(`Initial dual sweep ready (${initBits.toLocaleString()} bits/pt each).`);
    })();

    return () => controller.abort();
    // Intentionally re-sync when Gray mapping toggles
  }, [gray, targetBer]);

  const handleRunDualSweep = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsSweeping(true);
    setProgress(0);
    const bitsPt = numBits;

    const res16 = await runMonteCarloSweep({
      modulation: '16QAM',
      ebn0Values: DUAL_SWEEP_DBS,
      bitsPerPoint: bitsPt,
      gray,
      targetBer,
      seed: useFixedSeed ? seedValue + 1600 : undefined,
      signal: controller.signal,
      onProgress: (f, db) => {
        setProgress(f * 0.5);
        setStatusText(`16-QAM: Eb/N0 = ${db} dB (${bitsPt.toLocaleString()} bits/pt)...`);
      },
    });
    if (controller.signal.aborted) return;
    setSweep16(res16);

    const res64 = await runMonteCarloSweep({
      modulation: '64QAM',
      ebn0Values: DUAL_SWEEP_DBS,
      bitsPerPoint: bitsPt,
      gray,
      targetBer,
      seed: useFixedSeed ? seedValue + 6400 : undefined,
      signal: controller.signal,
      onProgress: (f, db) => {
        setProgress(0.5 + f * 0.5);
        setStatusText(`64-QAM: Eb/N0 = ${db} dB (${bitsPt.toLocaleString()} bits/pt)...`);
      },
    });
    if (controller.signal.aborted) return;
    setSweep64(res64);
    setIsSweeping(false);
    setProgress(1);
    setStatusText(`Completed dual sweep: ${(bitsPt * DUAL_SWEEP_DBS.length * 2).toLocaleString()} total bits.`);
  };

  const handleStopSweep = () => {
    abortRef.current?.abort();
    setIsSweeping(false);
    setStatusText('Dual sweep stopped.');
  };

  const spec16 = MODULATION_SPECS['16QAM'];
  const spec64 = MODULATION_SPECS['64QAM'];
  const link16 = computeLinkMetrics('16QAM', rbBps, alpha, tariff);
  const link64 = computeLinkMetrics('64QAM', rbBps, alpha, tariff);
  const req16 = requiredEbn0Db('16QAM', targetBer, gray);
  const req64 = requiredEbn0Db('64QAM', targetBer, gray);
  const snrPenalty = req64 - req16;
  const spacingRatio = spec16.dMin / spec64.dMin;
  const bwSavingPct = (1 - link64.bandwidthHz / link16.bandwidthHz) * 100;

  // Dual log-scale SVG chart geometry
  const width = 820;
  const height = 340;
  const pad = { top: 20, right: 24, bottom: 42, left: 58 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;
  const toX = (db: number) => pad.left + ((db - X_MIN) / (X_MAX - X_MIN)) * pw;
  const toY = (val: number) => {
    const clamped = Math.max(Math.pow(10, Y_MIN_EXP), Math.min(1, val));
    return pad.top + ((Y_MAX_EXP - Math.log10(clamped)) / (Y_MAX_EXP - Y_MIN_EXP)) * ph;
  };
  const curvePath = (fn: (db: number) => number, step = 0.25) => {
    let d = '';
    let down = false;
    for (let db = X_MIN; db <= X_MAX + 0.001; db += step) {
      const v = fn(db);
      if (v < Math.pow(10, Y_MIN_EXP) * 0.6) {
        down = false;
        continue;
      }
      d += `${down ? 'L' : 'M'} ${toX(db).toFixed(2)} ${toY(v).toFixed(2)} `;
      down = true;
    }
    return d;
  };

  const handleCopyA4Markdown = async () => {
    const cell = (v: string) => (v.trim() ? v.trim() : '[plug in real Wireshark value]');
    const md = [
      '### Assignment 4 — Group 5: AAU Wi-Fi vs. Personal Mobile Hotspot (Controlled Comparison)',
      '',
      '| Metric | AAU Wi-Fi | Personal Mobile Hotspot | Notes |',
      '| --- | --- | --- | --- |',
      `| Throughput (Mbps) | ${cell(ws.wifiThroughput)} | ${cell(ws.hotspotThroughput)} | Measure via identical file/iperf transfer |`,
      `| Mean RTT (ms) | ${cell(ws.wifiRtt)} | ${cell(ws.hotspotRtt)} | TCP/ICMP RTT from Wireshark Statistics |`,
      `| Packet Loss / Retrans. (%) | ${cell(ws.wifiLoss)} | ${cell(ws.hotspotLoss)} | tcp.analysis.retransmission / total packets |`,
      `| Jitter (ms) | ${cell(ws.wifiJitter)} | ${cell(ws.hotspotJitter)} | Observed variance across identical time window |`,
      `| DNS Lookup Time (ms) | ${cell(ws.wifiDns)} | ${cell(ws.hotspotDns)} | Fresh uncached query response delta |`,
      '',
      ws.notes.trim() ? `**Field notes:** ${ws.notes.trim()}` : '',
      '_Reminder: Values above must come from real Wireshark packet captures — do NOT substitute simulated AWGN numbers._',
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedA4(true);
    setTimeout(() => setCopiedA4(false), 2000);
  };

  return (
    <section id="group5" className="scroll-mt-20 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Group 5 Focus: 16-QAM vs. 64-QAM &amp; A4 Report Helper
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Assignment 3 direct side-by-side comparison plus Assignment 4 Wireshark capture reminder.
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg gap-0.5"
          role="tablist"
          aria-label="Group 5 tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'a3'}
            onClick={() => setActiveTab('a3')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'a3'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            A3: 16-QAM vs. 64-QAM
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'a4'}
            onClick={() => setActiveTab('a4')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'a4'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            A4: AAU Wi-Fi vs. Hotspot
          </button>
        </div>
      </div>

      {activeTab === 'a3' ? (
        <div className="space-y-4">
          {/* Quantitative Delta Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
              <div className="text-[11px] text-slate-500">d_min Spacing Ratio</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-0.5">
                {spacingRatio.toFixed(2)}× tighter
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {spec16.dMin.toFixed(3)} vs {spec64.dMin.toFixed(3)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
              <div className="text-[11px] text-slate-500">
                Req. Eb/N0 @ {targetBer.toExponential(0)}
              </div>
              <div className="font-mono text-lg font-semibold text-rose-700 mt-0.5">
                +{snrPenalty.toFixed(2)} dB
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {req16.toFixed(2)} → {req64.toFixed(2)} dB
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
              <div className="text-[11px] text-slate-500">Bandwidth Savings</div>
              <div className="font-mono text-lg font-semibold text-teal-700 mt-0.5">
                −{bwSavingPct.toFixed(1)}% B
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {formatFreq(link16.bandwidthHz)} → {formatFreq(link64.bandwidthHz)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
              <div className="text-[11px] text-slate-500">Annual Cost* (64 vs 16)</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-0.5">
                {formatEtb(link64.annualCostEtb)}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                vs {formatEtb(link16.annualCostEtb)} (16-QAM)
              </div>
            </div>
          </div>

          {/* Side-by-Side Live Constellations at Same Eb/N0 */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
            <ConstellationPlot
              scheme="16QAM"
              gray={gray}
              scatter={run16.scatter}
              ebn0Db={ebn0Db}
              evmRmsPercent={run16.evmRmsPercent}
              symbolErrors={run16.symbolErrors}
              simulatedSymbols={run16.simulatedSymbols}
              subtitleExtra={`d_min = ${spec16.dMin.toFixed(4)} (2/√10)`}
            />
            <ConstellationPlot
              scheme="64QAM"
              gray={gray}
              scatter={run64.scatter}
              ebn0Db={ebn0Db}
              evmRmsPercent={run64.evmRmsPercent}
              symbolErrors={run64.symbolErrors}
              simulatedSymbols={run64.simulatedSymbols}
              subtitleExtra={`d_min = ${spec64.dMin.toFixed(4)} (2/√42)`}
            />
          </div>

          {/* Direct Dual BER / SER Curves */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Direct BER &amp; SER Overlay: 16-QAM vs. 64-QAM ({gray ? 'Gray' : 'Natural'})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exact analytical curves from independent 4-PAM / 8-PAM axes vs. high-SNR Gray approximations and live Monte Carlo points.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showSer}
                    onChange={(e) => setShowSer(e.target.checked)}
                    className="accent-blue-700"
                  />
                  SER
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showApprox}
                    onChange={(e) => setShowApprox(e.target.checked)}
                    className="accent-blue-700"
                  />
                  High-SNR approx.
                </label>
                <button
                  type="button"
                  onClick={() => (isSweeping ? handleStopSweep() : handleRunDualSweep())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSweeping ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      Stop
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3 fill-current" />
                      Run Dual Sweep
                    </>
                  )}
                </button>
              </div>
            </div>

            {(isSweeping || statusText) && (
              <div className="flex items-center gap-3">
                <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-600 transition-all duration-150"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-[10.5px] text-slate-500 whitespace-nowrap tabular-nums">
                  {statusText}
                </span>
              </div>
            )}

            <div className="relative">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full h-auto block cursor-crosshair select-none"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const relX = ((e.clientX - rect.left) / rect.width) * width;
                  const db = X_MIN + ((relX - pad.left) / pw) * (X_MAX - X_MIN);
                  setHoverDb(db < X_MIN || db > X_MAX ? null : Math.round(db * 5) / 5);
                }}
                onMouseLeave={() => setHoverDb(null)}
                role="img"
                aria-label="Side-by-side BER and SER comparison for 16-QAM and 64-QAM"
              >
                <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#fafbfd" stroke="#cbd5e1" strokeWidth={1} />
                {Array.from({ length: 12 }, (_, i) => X_MIN + i * 2).map((db) => (
                  <g key={db}>
                    <line x1={toX(db)} y1={pad.top} x2={toX(db)} y2={pad.top + ph} stroke="#e8edf3" strokeWidth={1} />
                    <text x={toX(db)} y={pad.top + ph + 16} textAnchor="middle" className="font-mono text-[10px] fill-slate-500">
                      {db}
                    </text>
                  </g>
                ))}
                {[-6, -5, -4, -3, -2, -1, 0].map((exp) => {
                  const y = toY(Math.pow(10, exp));
                  return (
                    <g key={exp}>
                      <line x1={pad.left} y1={y} x2={pad.left + pw} y2={y} stroke="#dde4ee" strokeWidth={1} />
                      <text x={pad.left - 8} y={y + 3.5} textAnchor="end" className="font-mono text-[10px] fill-slate-600">
                        10{exp === 0 ? '⁰' : exp === -1 ? '⁻¹' : exp === -2 ? '⁻²' : exp === -3 ? '⁻³' : exp === -4 ? '⁻⁴' : exp === -5 ? '⁻⁵' : '⁻⁶'}
                      </text>
                    </g>
                  );
                })}

                {/* Target BER line */}
                <line x1={pad.left} y1={toY(targetBer)} x2={pad.left + pw} y2={toY(targetBer)} stroke="#475569" strokeWidth={1.1} strokeDasharray="5 4" />
                <text x={pad.left + 8} y={toY(targetBer) - 5} className="font-mono text-[10px] fill-slate-600">
                  Target {targetBer.toExponential(0)}
                </text>

                <defs>
                  <clipPath id="dualClip">
                    <rect x={pad.left} y={pad.top} width={pw} height={ph} />
                  </clipPath>
                </defs>
                <g clipPath="url(#dualClip)">
                  {/* 16-QAM curves (amber) */}
                  {showSer && (
                    <path d={curvePath((db) => theoreticalSer('16QAM', db))} fill="none" stroke="#d97706" strokeWidth={1.4} strokeDasharray="6 4" strokeOpacity={0.75} />
                  )}
                  {showApprox && (
                    <path d={curvePath((db) => approxGrayBer('16QAM', db))} fill="none" stroke="#b45309" strokeWidth={1.2} strokeDasharray="2 3" strokeOpacity={0.75} />
                  )}
                  <path d={curvePath((db) => theoreticalBer('16QAM', db, gray))} fill="none" stroke="#d97706" strokeWidth={2.2} />

                  {/* 64-QAM curves (rose/crimson) */}
                  {showSer && (
                    <path d={curvePath((db) => theoreticalSer('64QAM', db))} fill="none" stroke="#be123c" strokeWidth={1.4} strokeDasharray="6 4" strokeOpacity={0.75} />
                  )}
                  {showApprox && (
                    <path d={curvePath((db) => approxGrayBer('64QAM', db))} fill="none" stroke="#9f1239" strokeWidth={1.2} strokeDasharray="2 3" strokeOpacity={0.75} />
                  )}
                  <path d={curvePath((db) => theoreticalBer('64QAM', db, gray))} fill="none" stroke="#be123c" strokeWidth={2.2} />

                  {/* Simulated sweep markers */}
                  {sweep16.map((pt) => (
                    <g key={`16-${pt.ebn0Db}`}>
                      {showSer && pt.ser > 0 && (
                        <polygon
                          points={`${toX(pt.ebn0Db)},${toY(pt.ser) - 3.5} ${toX(pt.ebn0Db) + 3.5},${toY(pt.ser)} ${toX(pt.ebn0Db)},${toY(pt.ser) + 3.5} ${toX(pt.ebn0Db) - 3.5},${toY(pt.ser)}`}
                          fill="#ffffff"
                          stroke="#d97706"
                          strokeWidth={1.3}
                        />
                      )}
                      {pt.ber > 0 && (
                        <circle cx={toX(pt.ebn0Db)} cy={toY(pt.ber)} r={3.4} fill="#d97706" stroke="#ffffff" strokeWidth={1} />
                      )}
                    </g>
                  ))}
                  {sweep64.map((pt) => (
                    <g key={`64-${pt.ebn0Db}`}>
                      {showSer && pt.ser > 0 && (
                        <polygon
                          points={`${toX(pt.ebn0Db)},${toY(pt.ser) - 3.5} ${toX(pt.ebn0Db) + 3.5},${toY(pt.ser)} ${toX(pt.ebn0Db)},${toY(pt.ser) + 3.5} ${toX(pt.ebn0Db) - 3.5},${toY(pt.ser)}`}
                          fill="#ffffff"
                          stroke="#be123c"
                          strokeWidth={1.3}
                        />
                      )}
                      {pt.ber > 0 && (
                        <circle cx={toX(pt.ebn0Db)} cy={toY(pt.ber)} r={3.4} fill="#be123c" stroke="#ffffff" strokeWidth={1} />
                      )}
                    </g>
                  ))}

                  {/* Current Eb/N0 cursor */}
                  <line x1={toX(ebn0Db)} y1={pad.top} x2={toX(ebn0Db)} y2={pad.top + ph} stroke="#1d4ed8" strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.5} />

                  {/* Hover crosshair */}
                  {hoverDb !== null && (
                    <line x1={toX(hoverDb)} y1={pad.top} x2={toX(hoverDb)} y2={pad.top + ph} stroke="#475569" strokeWidth={1} strokeOpacity={0.35} />
                  )}
                </g>

                <text x={pad.left + pw / 2} y={height - 10} textAnchor="middle" className="text-[11.5px] fill-slate-700 font-medium">
                  Bit energy to noise ratio, Eb/N0 (dB)
                </text>
                <text x={15} y={pad.top + ph / 2} textAnchor="middle" transform={`rotate(-90 15 ${pad.top + ph / 2})`} className="text-[11.5px] fill-slate-700 font-medium">
                  Error Probability (log scale)
                </text>
              </svg>

              {hoverDb !== null && (
                <div className="pointer-events-none absolute top-3 right-4 bg-white/95 border border-slate-200 rounded px-3 py-2 text-[11px] font-mono tabular-nums shadow-sm min-w-[215px]">
                  <div className="font-semibold text-slate-900 border-b border-slate-100 pb-1 mb-1">
                    Eb/N0 = {hoverDb.toFixed(1)} dB
                  </div>
                  <div className="flex justify-between gap-3 text-amber-700">
                    <span>16-QAM BER (exact):</span>
                    <span>{formatSci(theoreticalBer('16QAM', hoverDb, gray))}</span>
                  </div>
                  <div className="flex justify-between gap-3 text-rose-700">
                    <span>64-QAM BER (exact):</span>
                    <span>{formatSci(theoreticalBer('64QAM', hoverDb, gray))}</span>
                  </div>
                  {showSer && (
                    <>
                      <div className="flex justify-between gap-3 text-amber-700/80">
                        <span>16-QAM SER:</span>
                        <span>{formatSci(theoreticalSer('16QAM', hoverDb))}</span>
                      </div>
                      <div className="flex justify-between gap-3 text-rose-700/80">
                        <span>64-QAM SER:</span>
                        <span>{formatSci(theoreticalSer('64QAM', hoverDb))}</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11.5px] text-slate-600 pt-1 border-t border-slate-100">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-amber-600 inline-block" />
                16-QAM Exact BER
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-rose-700 inline-block" />
                64-QAM Exact BER
              </span>
              {showSer && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dashed border-slate-500 inline-block" />
                  Exact SER (diamonds = sim)
                </span>
              )}
              {showApprox && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dotted border-slate-500 inline-block" />
                  High-SNR Gray approx.
                </span>
              )}
            </div>
          </div>

          {/* Side-by-Side Spec, Gray Bit Mapping & Hardware/Linearity Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums border-collapse">
                <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-medium">
                  <tr>
                    <th className="py-2.5 px-4 w-[28%]">Metric / Attribute</th>
                    <th className="py-2.5 px-4 w-[36%] text-amber-800">16-QAM (M = 16, k = 4)</th>
                    <th className="py-2.5 px-4 w-[36%] text-rose-800">64-QAM (M = 64, k = 6)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Normalized Levels (Es = 1)</td>
                    <td className="py-2 px-4 font-mono">{'{−3, −1, +1, +3} / √10'}</td>
                    <td className="py-2 px-4 font-mono">{'{−7, −5, −3, −1, +1, +3, +5, +7} / √42'}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Minimum Distance d_min</td>
                    <td className="py-2 px-4 font-mono">{spec16.dMin.toFixed(4)} (2/√10)</td>
                    <td className="py-2 px-4 font-mono">{spec64.dMin.toFixed(4)} (2/√42)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Gray Bit Mapping (per axis)</td>
                    <td className="py-2 px-4 font-mono">2-bit: 00, 01, 11, 10 (I &amp; Q)</td>
                    <td className="py-2 px-4 font-mono">3-bit: 000, 001, 011, 010, 110, 111, 101, 100</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Approx. Gray BER Formula</td>
                    <td className="py-2 px-4 font-mono">(3/4)·Q(√(0.8·Eb/N0))</td>
                    <td className="py-2 px-4 font-mono">(7/12)·Q(√((2/7)·Eb/N0))</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">
                      Sim BER @ {ebn0Db.toFixed(1)} dB ({pointBits.toLocaleString()} bits)
                    </td>
                    <td className="py-2 px-4 font-mono">
                      {run16.bitErrors === 0 ? '0 obs.' : formatSci(run16.ber)} ({run16.bitErrors} err) · th {formatSci(run16.theoryBer)}
                    </td>
                    <td className="py-2 px-4 font-mono">
                      {run64.bitErrors === 0 ? '0 obs.' : formatSci(run64.ber)} ({run64.bitErrors} err) · th {formatSci(run64.theoryBer)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">
                      Req. Eb/N0 @ BER = {targetBer.toExponential(0)}
                    </td>
                    <td className="py-2 px-4 font-mono font-semibold">{req16.toFixed(2)} dB</td>
                    <td className="py-2 px-4 font-mono font-semibold">{req64.toFixed(2)} dB (+{snrPenalty.toFixed(2)} dB)</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Spectral Efficiency η (α = {alpha.toFixed(2)})</td>
                    <td className="py-2 px-4 font-mono">{link16.spectralEfficiency.toFixed(2)} b/s/Hz · {formatFreq(link16.bandwidthHz)}</td>
                    <td className="py-2 px-4 font-mono">{link64.spectralEfficiency.toFixed(2)} b/s/Hz · {formatFreq(link64.bandwidthHz)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Ideal Symbol PAPR / Est. PA Backoff*</td>
                    <td className="py-2 px-4 font-mono">{spec16.paprDb.toFixed(2)} dB / ~{spec16.paBackoffDb.toFixed(1)} dB</td>
                    <td className="py-2 px-4 font-mono">{spec64.paprDb.toFixed(2)} dB / ~{spec64.paBackoffDb.toFixed(1)} dB</td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 font-medium text-slate-600">Hardware &amp; Linearity Notes*</td>
                    <td className="py-2 px-4 text-slate-600">{spec16.hardwareNote}</td>
                    <td className="py-2 px-4 text-slate-600">{spec64.hardwareNote}</td>
                  </tr>
                  <tr className="bg-slate-50/50">
                    <td className="py-2 px-4 font-medium text-slate-600">Load into Main Simulator</td>
                    <td className="py-2 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectMod('16QAM')}
                        className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        Load 16-QAM
                      </button>
                    </td>
                    <td className="py-2 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectMod('64QAM')}
                        className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        Load 64-QAM
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2 border-t border-slate-100 text-[11px] text-slate-500">
              *PAPR/PA backoff and hardware notes are engineering estimates separated from ideal AWGN math; annual spectrum cost uses the illustrative {tariff} ETB/kHz/month assumption.
            </div>
          </div>
        </div>
      ) : null}

      {/* Assignment 4 Report Helper Card (always visible compactly on A4 tab, and also shown as a concise reminder banner under A3) */}
      {activeTab === 'a4' ? (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                AAU Wi-Fi vs. personal mobile hotspot: controlled comparison
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Group 5 Assignment 4 report helper. <span className="font-semibold text-amber-800">Reminder: plug in your real Wireshark capture metrics below</span> — do NOT use simulated AWGN BER/throughput numbers as empirical network measurements.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWs(EMPTY_WIRESHARK)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleCopyA4Markdown}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedA4 ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedA4 ? 'Copied Markdown' : 'Copy A4 Table'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="py-2 px-3">Wireshark Metric</th>
                  <th className="py-2 px-3">AAU Wi-Fi</th>
                  <th className="py-2 px-3">Personal Mobile Hotspot</th>
                  <th className="py-2 px-3">Capture Source Hint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(
                  [
                    ['Throughput (Mbps)', 'wifiThroughput', 'hotspotThroughput', 'Summary / IO Graph over identical transfer'],
                    ['Mean RTT (ms)', 'wifiRtt', 'hotspotRtt', 'tcp.analysis.ack_rtt or ICMP ping delta'],
                    ['Packet Loss / Retrans. (%)', 'wifiLoss', 'hotspotLoss', 'tcp.analysis.retransmission / total TCP'],
                    ['Jitter (ms)', 'wifiJitter', 'hotspotJitter', 'Inter-arrival delta variance across run'],
                    ['DNS Lookup Time (ms)', 'wifiDns', 'hotspotDns', 'Fresh uncached query → response time'],
                  ] as const
                ).map(([label, wifiKey, hotKey, hint]) => (
                  <tr key={label}>
                    <td className="py-2 px-3 font-medium text-slate-800 whitespace-nowrap">{label}</td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={ws[wifiKey]}
                        onChange={(e) => setWs((prev) => ({ ...prev, [wifiKey]: e.target.value }))}
                        placeholder="Enter real capture"
                        className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded bg-white focus:outline-none focus:border-blue-600"
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={ws[hotKey]}
                        onChange={(e) => setWs((prev) => ({ ...prev, [hotKey]: e.target.value }))}
                        placeholder="Enter real capture"
                        className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded bg-white focus:outline-none focus:border-blue-600"
                      />
                    </td>
                    <td className="py-2 px-3 text-[11px] text-slate-500">{hint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="a4-notes" className="text-xs font-medium text-slate-700">
              Controlled test conditions &amp; field notes (saved locally in browser)
            </label>
            <textarea
              id="a4-notes"
              rows={2}
              value={ws.notes}
              onChange={(e) => setWs((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="e.g., same laptop, same building floor, same target server, capture timestamp, signal strength (RSSI)..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      ) : (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-slate-700">
            <span className="font-semibold text-slate-900">
              Assignment 4 Context (Group 5):
            </span>{' '}
            AAU Wi-Fi vs. personal mobile hotspot: controlled comparison — plug in real Wireshark packet-capture metrics rather than simulated AWGN values.
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('a4')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open A4 report helper
          </button>
        </div>
      )}
    </section>
  );
}
