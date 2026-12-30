import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Play, RefreshCw, Square } from 'lucide-react';
import {
  type BaseModulationId,
  type ModulationId,
  type SingleRunResult,
  type SweepPoint,
  CORE_MODULATIONS,
  EXTRA_MODULATIONS,
  MODULATION_SPECS,
  computeLinkMetrics,
  formatEtb,
  formatFreq,
  formatSci,
  requiredEbn0Db,
  runMonteCarloPoint,
  runMonteCarloSweep,
  selectAdaptiveScheme,
} from './lib/modulation';
import { type ChallengeScenario } from './lib/scenarios';
import { ConstellationPlot } from './components/ConstellationPlot';
import { SpectrumPlot } from './components/SpectrumPlot';
import { BerCurveChart } from './components/BerCurveChart';
import { MappingTable } from './components/MappingTable';
import { ComparisonModes } from './components/ComparisonModes';
import { ChallengeMode } from './components/ChallengeMode';
import { Group5Focus } from './components/Group5Focus';

const BIT_PRESETS = [1_000, 10_000, 50_000, 100_000, 250_000, 500_000];
const TARGET_BER_OPTIONS = [1e-3, 1e-4, 1e-5];
const SWEEP_DB_VALUES = [-2, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20];

export default function App() {
  // Core simulation parameters
  const [modulation, setModulation] = useState<ModulationId>('QPSK');
  const [showExtraMods, setShowExtraMods] = useState(false);
  const [gray, setGray] = useState(true);
  const [ebn0Db, setEbn0Db] = useState(8.0);
  const [numBits, setNumBits] = useState(50_000);
  const [rbKbps, setRbKbps] = useState(240);
  const [alpha, setAlpha] = useState(0.25);
  const [tariff, setTariff] = useState(80);
  const [targetBer, setTargetBer] = useState(1e-4);
  const [useFixedSeed, setUseFixedSeed] = useState(false);
  const [seedValue, setSeedValue] = useState(202501);

  // Simulation execution state
  const [runCounter, setRunCounter] = useState(0);
  const [sweep, setSweep] = useState<SweepPoint[]>([]);
  const [isSweeping, setIsSweeping] = useState(false);
  const [sweepProgress, setSweepProgress] = useState(0);
  const [sweepStatusText, setSweepStatusText] = useState('');
  const sweepAbortRef = useRef<AbortController | null>(null);

  const activeScheme: BaseModulationId = useMemo(
    () =>
      modulation === 'ADAPTIVE'
        ? selectAdaptiveScheme(ebn0Db, targetBer, gray)
        : modulation,
    [modulation, ebn0Db, targetBer, gray]
  );

  // Synchronous real Monte Carlo operating point (fast even at 500k bits)
  const lastRun: SingleRunResult = useMemo(() => {
    const activeSeed = useFixedSeed ? seedValue + runCounter : undefined;
    return runMonteCarloPoint({
      modulation,
      ebn0Db,
      numBits,
      gray,
      targetBer,
      maxScatter: 1600,
      seed: activeSeed,
    });
  }, [modulation, ebn0Db, numBits, gray, targetBer, useFixedSeed, seedValue, runCounter]);

  const rbBps = Math.max(1_000, rbKbps * 1_000);
  const linkMetrics = useMemo(
    () => computeLinkMetrics(activeScheme, rbBps, alpha, tariff),
    [activeScheme, rbBps, alpha, tariff]
  );
  const reqEbn0AtTarget = useMemo(
    () => requiredEbn0Db(activeScheme, targetBer, gray),
    [activeScheme, targetBer, gray]
  );

  // Real asynchronous Monte Carlo sweep across -2 to 20 dB
  const handleRunSweep = useCallback(
    async (overrideParams?: {
      modulation?: ModulationId;
      gray?: boolean;
      targetBer?: number;
      bitsPerPoint?: number;
    }) => {
      if (sweepAbortRef.current) {
        sweepAbortRef.current.abort();
      }
      const controller = new AbortController();
      sweepAbortRef.current = controller;

      const mod = overrideParams?.modulation ?? modulation;
      const useGray = overrideParams?.gray ?? gray;
      const tBer = overrideParams?.targetBer ?? targetBer;
      const bitsPt = overrideParams?.bitsPerPoint ?? numBits;

      setIsSweeping(true);
      setSweepProgress(0);
      setSweepStatusText(`Starting Monte Carlo sweep (${bitsPt.toLocaleString()} bits/point)...`);

      const results = await runMonteCarloSweep({
        modulation: mod,
        ebn0Values: SWEEP_DB_VALUES,
        bitsPerPoint: bitsPt,
        gray: useGray,
        targetBer: tBer,
        seed: useFixedSeed ? seedValue : undefined,
        signal: controller.signal,
        onProgress: (frac, curDb) => {
          setSweepProgress(frac);
          if (frac < 1) {
            setSweepStatusText(
              `Simulating Eb/N0 = ${curDb} dB (${bitsPt.toLocaleString()} bits/point)...`
            );
          } else {
            setSweepStatusText('');
          }
        },
      });

      if (!controller.signal.aborted) {
        setSweep(results);
        setIsSweeping(false);
        setSweepProgress(1);
        setSweepStatusText(
          `Completed ${results.length} points · ${(results.length * bitsPt).toLocaleString()} total bits simulated.`
        );
      }
    },
    [modulation, gray, targetBer, numBits, useFixedSeed, seedValue]
  );

  const handleCancelSweep = () => {
    sweepAbortRef.current?.abort();
    setIsSweeping(false);
    setSweepStatusText('Sweep canceled.');
  };

  // Run an initial fast real sweep on mount so curves open with measured points immediately
  useEffect(() => {
    const initialBitsPerPoint = 25_000;
    const controller = new AbortController();
    sweepAbortRef.current = controller;
    setIsSweeping(true);
    runMonteCarloSweep({
      modulation: 'QPSK',
      ebn0Values: SWEEP_DB_VALUES,
      bitsPerPoint: initialBitsPerPoint,
      gray: true,
      targetBer: 1e-4,
      signal: controller.signal,
      onProgress: (frac, curDb) => {
        setSweepProgress(frac);
        setSweepStatusText(
          frac < 1
            ? `Initializing QPSK sweep at ${curDb} dB...`
            : `Initial sweep ready (${(SWEEP_DB_VALUES.length * initialBitsPerPoint).toLocaleString()} bits).`
        );
      },
    }).then((res) => {
      if (!controller.signal.aborted) {
        setSweep(res);
        setIsSweeping(false);
      }
    });
    return () => controller.abort();
  }, []);

  // Re-run a quick sweep automatically when modulation, Gray toggle, or adaptive target changes
  const selectModulationAndSweep = (mod: ModulationId) => {
    setModulation(mod);
    const autoBits = Math.min(numBits, 50_000);
    handleRunSweep({ modulation: mod, bitsPerPoint: autoBits });
  };

  const handleGrayToggle = (nextGray: boolean) => {
    setGray(nextGray);
    const autoBits = Math.min(numBits, 50_000);
    handleRunSweep({ gray: nextGray, bitsPerPoint: autoBits });
  };

  const handleTargetBerChange = (nextTarget: number) => {
    setTargetBer(nextTarget);
    if (modulation === 'ADAPTIVE') {
      handleRunSweep({ targetBer: nextTarget, bitsPerPoint: Math.min(numBits, 50_000) });
    }
  };

  const handleLoadScenario = (scenario: ChallengeScenario) => {
    setShowExtraMods(true);
    setModulation(scenario.recommended);
    setEbn0Db(scenario.operatingEbn0Db);
    setRbKbps(scenario.rbBps / 1_000);
    setAlpha(scenario.alpha);
    setTargetBer(scenario.targetBer);
    handleRunSweep({
      modulation: scenario.recommended,
      targetBer: scenario.targetBer,
      bitsPerPoint: Math.min(numBits, 50_000),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const availableMods: BaseModulationId[] = showExtraMods
    ? [...CORE_MODULATIONS, ...EXTRA_MODULATIONS]
    : CORE_MODULATIONS;

  const activeSpec = MODULATION_SPECS[activeScheme];
  const rsePercent =
    lastRun.bitErrors > 0 ? (100 / Math.sqrt(lastRun.bitErrors)).toFixed(0) : null;
  const recommendedBitsFor10Err =
    lastRun.theoryBer > 1e-8 ? Math.ceil(10 / lastRun.theoryBer) : null;

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex flex-col">
      {/* Top Bar Contract: exactly 3 zones (wordmark — 5 nav links — 1 primary CTA) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#simulator"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ModLab AWGN
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            aria-label="Primary sections"
          >
            <a href="#simulator" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Simulator
            </a>
            <a href="#curves" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Curves
            </a>
            <a href="#group5" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Group 5
            </a>
            <a href="#compare" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Compare
            </a>
            <a href="#challenge" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Challenge
            </a>
          </nav>

          <button
            type="button"
            onClick={() => (isSweeping ? handleCancelSweep() : handleRunSweep())}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSweeping ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                Stop Sweep
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                Run Sweep
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Asymmetric Split Workbench */}
      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 flex-1">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Left Parameter Control Deck */}
          <aside className="w-full lg:w-[318px] shrink-0 bg-white border border-slate-200 rounded-lg p-4 space-y-5 lg:sticky lg:top-[76px]">
            {/* Modulation Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Modulation Scheme</span>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showExtraMods}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setShowExtraMods(next);
                      if (
                        !next &&
                        (modulation === '4PAM' ||
                          modulation === '64QAM' ||
                          modulation === 'ADAPTIVE')
                      ) {
                        selectModulationAndSweep('16QAM');
                      }
                    }}
                    className="accent-blue-700"
                  />
                  4-PAM / 64-QAM / Adaptive
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {availableMods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectModulationAndSweep(m)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      modulation === m
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {MODULATION_SPECS[m].name}
                    <span
                      className={`ml-1 font-mono text-[10px] ${
                        modulation === m ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      ({MODULATION_SPECS[m].k}b)
                    </span>
                  </button>
                ))}
                {showExtraMods && (
                  <button
                    type="button"
                    onClick={() => selectModulationAndSweep('ADAPTIVE')}
                    className={`col-span-2 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      modulation === 'ADAPTIVE'
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Adaptive Modulation (active: {activeSpec.name})
                  </button>
                )}
              </div>

              {/* Gray Mapping Toggle */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-600">Bit mapping</span>
                <div className="inline-flex p-0.5 bg-slate-100 border border-slate-200 rounded-md">
                  <button
                    type="button"
                    onClick={() => handleGrayToggle(true)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                      gray ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    Gray
                  </button>
                  <button
                    type="button"
                    disabled={!activeSpec.supportsNonGray && modulation !== 'ADAPTIVE'}
                    onClick={() => handleGrayToggle(false)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                      !activeSpec.supportsNonGray && modulation !== 'ADAPTIVE'
                        ? 'text-slate-300 cursor-not-allowed'
                        : !gray
                        ? 'bg-white text-rose-700 shadow-sm cursor-pointer'
                        : 'text-slate-500 cursor-pointer'
                    }`}
                  >
                    Natural
                  </button>
                </div>
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Eb/N0 Slider + Numeric Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="ebn0-input" className="text-xs font-medium text-slate-700">
                  Eb/N0 (dB)
                </label>
                <input
                  id="ebn0-input"
                  type="number"
                  min={-2}
                  max={20}
                  step={0.2}
                  value={ebn0Db}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) {
                      setEbn0Db(Math.max(-2, Math.min(20, v)));
                    }
                  }}
                  className="w-16 px-2 py-0.5 text-right text-xs font-mono border border-slate-300 rounded tabular-nums"
                />
              </div>
              <input
                type="range"
                min={-2}
                max={20}
                step={0.2}
                value={ebn0Db}
                onChange={(e) => setEbn0Db(parseFloat(e.target.value))}
                className="lab-slider"
                aria-label="Eb/N0 slider in decibels"
              />
              <div className="flex justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                <span>−2 dB</span>
                <span>Es/N0 = {lastRun.esn0Db.toFixed(1)} dB</span>
                <span>20 dB</span>
              </div>
            </div>

            {/* Transmitted Bit Count */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="bits-input" className="text-xs font-medium text-slate-700">
                  Transmitted bits (N)
                </label>
                <input
                  id="bits-input"
                  type="number"
                  min={1000}
                  max={1000000}
                  step={1000}
                  value={numBits}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v)) {
                      setNumBits(Math.max(1000, Math.min(1_000_000, v)));
                    }
                  }}
                  className="w-24 px-2 py-0.5 text-right text-xs font-mono border border-slate-300 rounded tabular-nums"
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                {BIT_PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setNumBits(n)}
                    className={`py-1 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                      numBits === n
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {n >= 1000 ? `${n / 1000}k` : n}
                  </button>
                ))}
              </div>
            </div>

            {/* Target BER */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">Target BER</span>
              <div className="grid grid-cols-3 gap-1">
                {TARGET_BER_OPTIONS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTargetBerChange(t)}
                    className={`py-1.5 text-[11px] font-mono rounded border transition-colors cursor-pointer ${
                      targetBer === t
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.toExponential(0)}
                  </button>
                ))}
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Bit Rate Rb & Roll-off alpha */}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="rb-input" className="text-xs font-medium text-slate-700">
                    Bit rate R_b (kb/s)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setRbKbps(240)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                        rbKbps === 240
                          ? 'bg-slate-800 border-slate-800 text-white'
                          : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      240k
                    </button>
                    <button
                      type="button"
                      onClick={() => setRbKbps(2000)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                        rbKbps === 2000
                          ? 'bg-slate-800 border-slate-800 text-white'
                          : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      2M
                    </button>
                  </div>
                </div>
                <input
                  id="rb-input"
                  type="number"
                  min={1}
                  max={100000}
                  step={10}
                  value={rbKbps}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v) && v > 0) setRbKbps(v);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="alpha-slider" className="text-xs font-medium text-slate-700">
                    RRC roll-off (α)
                  </label>
                  <span className="font-mono text-xs text-slate-900 tabular-nums">
                    {alpha.toFixed(2)}
                  </span>
                </div>
                <input
                  id="alpha-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={alpha}
                  onChange={(e) => setAlpha(parseFloat(e.target.value))}
                  className="lab-slider"
                />
              </div>

              {/* Illustrative Spectrum Tariff */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="tariff-input" className="text-xs font-medium text-slate-700">
                    Tariff (ETB/kHz/mo)
                  </label>
                  <input
                    id="tariff-input"
                    type="number"
                    min={0}
                    step={5}
                    value={tariff}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (Number.isFinite(v) && v >= 0) setTariff(v);
                    }}
                    className="w-20 px-2 py-1 text-right text-xs font-mono border border-slate-300 rounded tabular-nums"
                  />
                </div>
                <p className="text-[10.5px] text-amber-800 leading-snug">
                  Illustrative assumption only — NOT an official Ethiopian market tariff.
                </p>
              </div>
            </div>

            <hr className="border-slate-100" />

            {/* Deterministic seed & Run Controls */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={useFixedSeed}
                    onChange={(e) => setUseFixedSeed(e.target.checked)}
                    className="accent-blue-700"
                  />
                  Fixed RNG seed
                </label>
                {useFixedSeed && (
                  <input
                    type="number"
                    value={seedValue}
                    onChange={(e) => setSeedValue(parseInt(e.target.value, 10) || 1)}
                    className="w-20 px-1.5 py-0.5 text-right text-[11px] font-mono border border-slate-300 rounded"
                    aria-label="Random generator seed"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRunCounter((c) => c + 1)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/80 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Re-run Point
                </button>
                <button
                  type="button"
                  onClick={() => (isSweeping ? handleCancelSweep() : handleRunSweep())}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSweeping ? 'Stop' : 'Run Sweep'}
                </button>
              </div>

              {/* Progress Bar for Large Sweeps */}
              {(isSweeping || sweepStatusText) && (
                <div className="space-y-1 pt-1">
                  <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 transition-all duration-150"
                      style={{ width: `${Math.round(sweepProgress * 100)}%` }}
                    />
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                    {sweepStatusText}
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Main Stage */}
          <div className="flex-1 min-w-0 space-y-8">
            {/* Simulator Header & 4-Column KPI Strip */}
            <section id="simulator" className="scroll-mt-20 space-y-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                  Digital Modulation &amp; AWGN Simulator
                </h1>
                <p className="text-sm text-slate-600 mt-1 max-w-3xl">
                  Real Monte Carlo baseband simulation: random bits, normalized bit-to-symbol mapping (<span className="font-mono">Es = 1</span>), idealized raised-cosine bandwidth, AWGN addition, minimum-distance detection, and live BER/SER counting.
                </p>
              </div>

              {/* 4-Column KPI Strip */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
                  <div className="text-[11px] font-medium text-slate-500">
                    Measured BER ({lastRun.simulatedBits.toLocaleString()} bits)
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">
                    {lastRun.bitErrors === 0 ? (
                      <span className="text-amber-700">0 obs.</span>
                    ) : (
                      formatSci(lastRun.ber)
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500">
                    Theory: {formatSci(lastRun.theoryBer)} · {lastRun.bitErrors} err
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
                  <div className="text-[11px] font-medium text-slate-500">
                    Measured SER ({lastRun.simulatedSymbols.toLocaleString()} sym)
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">
                    {lastRun.symbolErrors === 0 ? (
                      <span className="text-amber-700">0 obs.</span>
                    ) : (
                      formatSci(lastRun.ser)
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500">
                    Theory: {formatSci(lastRun.theorySer)} · {lastRun.symbolErrors} err
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
                  <div className="text-[11px] font-medium text-slate-500">
                    Spectral Eff. η &amp; Bandwidth
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">
                    {linkMetrics.spectralEfficiency.toFixed(2)}{' '}
                    <span className="text-xs font-normal text-slate-500">b/s/Hz</span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500">
                    B = {formatFreq(linkMetrics.bandwidthHz)} · req {reqEbn0AtTarget.toFixed(1)} dB
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3.5 tabular-nums">
                  <div className="text-[11px] font-medium text-slate-500">
                    Annual Spectrum Cost*
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-slate-900">
                    {formatEtb(linkMetrics.annualCostEtb)}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500">
                    {formatEtb(linkMetrics.monthlyCostEtb)}/mo · illustrative*
                  </div>
                </div>
              </div>

              {/* Explicit Detection-Limit & Sampling Variance Notice */}
              {lastRun.bitErrors === 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 leading-relaxed">
                    <div className="font-semibold">
                      Detection-limit warning: 0 errors observed in{' '}
                      {lastRun.simulatedBits.toLocaleString()} bits is NOT proof that BER = 0.
                    </div>
                    <div className="font-mono text-[11.5px] text-amber-900 tabular-nums">
                      95% one-sided upper confidence bound: BER &lt;{' '}
                      {formatSci(lastRun.zeroErrorUpperBound95)} (Rule of Three ≈ 3/N ={' '}
                      {formatSci(3 / lastRun.simulatedBits)}). Theory predicts{' '}
                      {formatSci(lastRun.theoryBer)}
                      {recommendedBitsFor10Err && recommendedBitsFor10Err <= 50_000_000
                        ? ` — simulate ~${recommendedBitsFor10Err.toLocaleString()} bits to expect ~10 errors.`
                        : ' — at this SNR, practical Monte Carlo requires tens of millions of bits.'}
                    </div>
                  </div>
                </div>
              ) : lastRun.bitErrors < 25 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-700 tabular-nums">
                  <span className="font-semibold text-slate-900">Small sample notice:</span>{' '}
                  Only {lastRun.bitErrors} bit errors observed in{' '}
                  {lastRun.simulatedBits.toLocaleString()} bits (relative std. error ≈ ±{rsePercent}%, 95% Wilson CI [{formatSci(lastRun.berCiLow)}, {formatSci(lastRun.berCiHigh)}]). Increase N for tighter empirical convergence.
                </div>
              ) : (
                <div className="bg-white border border-slate-200/80 rounded-lg px-4 py-2 text-[11.5px] text-slate-600 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                  <span>
                    95% Wilson CI: [{formatSci(lastRun.berCiLow)}, {formatSci(lastRun.berCiHigh)}] · Relative std. error ≈ ±{rsePercent}%
                  </span>
                  <span className="font-mono text-slate-500">
                    Computed in {lastRun.durationMs.toFixed(1)} ms · σ = {lastRun.sigma.toFixed(4)}
                  </span>
                </div>
              )}

              {/* Constellation + Idealized Spectrum Side-by-Side */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                <div className="xl:col-span-7 flex flex-col">
                  <ConstellationPlot
                    scheme={activeScheme}
                    gray={gray}
                    scatter={lastRun.scatter}
                    ebn0Db={ebn0Db}
                    evmRmsPercent={lastRun.evmRmsPercent}
                    symbolErrors={lastRun.symbolErrors}
                    simulatedSymbols={lastRun.simulatedSymbols}
                  />
                </div>
                <div className="xl:col-span-5 flex flex-col gap-4 justify-between">
                  <SpectrumPlot
                    scheme={activeScheme}
                    rbBps={rbBps}
                    rsSymPerSec={linkMetrics.rsSymPerSec}
                    alpha={alpha}
                    bandwidthHz={linkMetrics.bandwidthHz}
                    spectralEfficiency={linkMetrics.spectralEfficiency}
                  />

                  {/* Compact Live Link Summary */}
                  <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs tabular-nums flex-1">
                    <div className="font-semibold text-slate-900">
                      Current Signal &amp; Channel Parameters
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                      <div>
                        <div className="text-slate-500">Active modulation</div>
                        <div className="font-mono font-medium text-slate-900">
                          {activeSpec.name} ({activeSpec.k} b/sym)
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Min distance d_min</div>
                        <div className="font-mono font-medium text-slate-900">
                          {activeSpec.dMin.toFixed(4)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Noise N0 (Es = 1)</div>
                        <div className="font-mono font-medium text-slate-900">
                          {lastRun.n0.toFixed(5)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Noise σ per dim</div>
                        <div className="font-mono font-medium text-slate-900">
                          {lastRun.sigma.toFixed(5)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Link margin @ {targetBer.toExponential(0)}</div>
                        <div
                          className={`font-mono font-semibold ${
                            ebn0Db - reqEbn0AtTarget >= 0 ? 'text-teal-700' : 'text-rose-700'
                          }`}
                        >
                          {ebn0Db - reqEbn0AtTarget >= 0 ? '+' : ''}
                          {(ebn0Db - reqEbn0AtTarget).toFixed(2)} dB
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Ideal sym PAPR</div>
                        <div className="font-mono font-medium text-slate-900">
                          {activeSpec.paprDb.toFixed(2)} dB
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                      *Bandwidth B = (1 + α)·R_s is an idealized Nyquist model; spectrum tariff ({tariff} ETB/kHz/month) is an illustrative assumption, not an official market rate.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* BER / SER Curves Section */}
            <section id="curves" className="scroll-mt-20">
              <BerCurveChart
                modulation={modulation}
                activeScheme={activeScheme}
                gray={gray}
                ebn0Db={ebn0Db}
                targetBer={targetBer}
                sweep={sweep}
                showExtraMods={showExtraMods}
              />
            </section>

            {/* Group 5 Focus: 16-QAM vs 64-QAM & A4 Report Helper */}
            <Group5Focus
              gray={gray}
              ebn0Db={ebn0Db}
              numBits={numBits}
              rbBps={rbBps}
              alpha={alpha}
              tariff={tariff}
              targetBer={targetBer}
              useFixedSeed={useFixedSeed}
              seedValue={seedValue}
              onSelectMod={(mod) => {
                setShowExtraMods(true);
                selectModulationAndSweep(mod);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* Fair Comparison Modes & Hardware/RF Panel */}
            <ComparisonModes
              activeScheme={activeScheme}
              gray={gray}
              ebn0Db={ebn0Db}
              rbBps={rbBps}
              alpha={alpha}
              tariff={tariff}
              targetBer={targetBer}
              showExtraMods={showExtraMods}
              onSelectMod={(mod) => selectModulationAndSweep(mod)}
            />

            {/* Bit-to-Symbol Mapping Table & CSV/Markdown Export */}
            <MappingTable
              scheme={activeScheme}
              gray={gray}
              rbBps={rbBps}
              alpha={alpha}
              tariff={tariff}
              targetBer={targetBer}
              lastRun={lastRun}
              sweep={sweep}
            />

            {/* Challenge Mode */}
            <ChallengeMode
              tariff={tariff}
              gray={gray}
              onLoadScenario={handleLoadScenario}
            />
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>ModLab AWGN — Client-side Monte Carlo Digital Modulation Simulator</span>
          <span>Idealized AWGN &amp; RRC model · Illustrative tariff assumption only</span>
        </div>
      </footer>
    </div>
  );
}
