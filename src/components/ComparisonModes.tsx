import { useState } from 'react';
import {
  type BaseModulationId,
  CORE_MODULATIONS,
  EXTRA_MODULATIONS,
  MODULATION_SPECS,
  computeLinkMetrics,
  formatEtb,
  formatFreq,
  formatRate,
  formatSci,
  requiredEbn0Db,
  theoreticalBer,
  theoreticalSer,
} from '../lib/modulation';

type CompareMode = 'same-ebn0' | 'same-bw' | 'same-ber';

interface ComparisonModesProps {
  activeScheme: BaseModulationId;
  gray: boolean;
  ebn0Db: number;
  rbBps: number;
  alpha: number;
  tariff: number;
  targetBer: number;
  showExtraMods: boolean;
  onSelectMod: (mod: BaseModulationId) => void;
}

export function ComparisonModes({
  activeScheme,
  gray,
  ebn0Db,
  rbBps,
  alpha,
  tariff,
  targetBer,
  showExtraMods,
  onSelectMod,
}: ComparisonModesProps) {
  const [mode, setMode] = useState<CompareMode>('same-ebn0');
  const schemes: BaseModulationId[] = showExtraMods
    ? [...CORE_MODULATIONS, ...EXTRA_MODULATIONS]
    : CORE_MODULATIONS;

  const activeLink = computeLinkMetrics(activeScheme, rbBps, alpha, tariff);
  const fixedBandwidthHz = activeLink.bandwidthHz;
  const bpskReqEbn0 = requiredEbn0Db('BPSK', targetBer, gray);

  const modeDescriptions: Record<
    CompareMode,
    { label: string; held: string; varies: string }
  > = {
    'same-ebn0': {
      label: 'Same Eb/N0',
      held: `Eb/N0 = ${ebn0Db.toFixed(1)} dB, Bit rate Rb = ${formatRate(rbBps)}, Roll-off α = ${alpha.toFixed(2)}`,
      varies: 'Measured/theoretical BER & SER, occupied bandwidth B, and annual spectrum cost.',
    },
    'same-bw': {
      label: 'Same Bandwidth B',
      held: `Occupied B = ${formatFreq(fixedBandwidthHz)} (from ${MODULATION_SPECS[activeScheme].name}), Eb/N0 = ${ebn0Db.toFixed(1)} dB, α = ${alpha.toFixed(2)}`,
      varies: 'Achievable bit rate Rb = η·B and error rate at that fixed channel width.',
    },
    'same-ber': {
      label: 'Same Target BER',
      held: `Target BER = ${targetBer.toExponential(0)}, Bit rate Rb = ${formatRate(rbBps)}, α = ${alpha.toFixed(2)}`,
      varies: 'Required Eb/N0 (transmit power penalty vs. BPSK), occupied bandwidth B, and annual spectrum cost.',
    },
  };

  return (
    <section id="compare" className="scroll-mt-20 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Fair Comparison &amp; Energy/Cost Trade-offs
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Switch comparison constraints to see which parameter is held constant and what shifts in exchange.
          </p>
        </div>

        {/* Segmented Mode Control */}
        <div
          className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg gap-0.5"
          role="tablist"
          aria-label="Fair comparison mode"
        >
          {(['same-ebn0', 'same-bw', 'same-ber'] as CompareMode[]).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {modeDescriptions[id].label}
            </button>
          ))}
        </div>
      </div>

      {/* Explicit Held-Constant / What-Changes Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div>
          <span className="font-semibold text-slate-900">Held constant: </span>
          <span className="text-slate-700 font-mono">{modeDescriptions[mode].held}</span>
        </div>
        <div>
          <span className="font-semibold text-slate-900">What changes: </span>
          <span className="text-slate-700">{modeDescriptions[mode].varies}</span>
        </div>
      </div>

      {/* Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums border-collapse">
            <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600 font-medium">
              <tr>
                <th className="py-2.5 px-4">Scheme</th>
                <th className="py-2.5 px-4 text-right">k (bits/sym)</th>
                <th className="py-2.5 px-4 text-right">η (b/s/Hz)</th>
                {mode === 'same-ebn0' && (
                  <>
                    <th className="py-2.5 px-4 text-right">Theory BER</th>
                    <th className="py-2.5 px-4 text-right">Theory SER</th>
                    <th className="py-2.5 px-4 text-right">Idealized B</th>
                    <th className="py-2.5 px-4 text-right">Cost / yr*</th>
                  </>
                )}
                {mode === 'same-bw' && (
                  <>
                    <th className="py-2.5 px-4 text-right">Achievable R_b</th>
                    <th className="py-2.5 px-4 text-right">Throughput vs BPSK</th>
                    <th className="py-2.5 px-4 text-right">BER @ {ebn0Db.toFixed(1)} dB</th>
                    <th className="py-2.5 px-4 text-right">Cost / Mb/s·yr*</th>
                  </>
                )}
                {mode === 'same-ber' && (
                  <>
                    <th className="py-2.5 px-4 text-right">Req. Eb/N0</th>
                    <th className="py-2.5 px-4 text-right">Power Δ vs BPSK</th>
                    <th className="py-2.5 px-4 text-right">Idealized B</th>
                    <th className="py-2.5 px-4 text-right">Cost / yr*</th>
                  </>
                )}
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {schemes.map((id) => {
                const sp = MODULATION_SPECS[id];
                const isActive = id === activeScheme;
                const link = computeLinkMetrics(id, rbBps, alpha, tariff);
                const tBer = theoreticalBer(id, ebn0Db, gray);
                const tSer = theoreticalSer(id, ebn0Db);
                const reqDb = requiredEbn0Db(id, targetBer, gray);
                const powerDelta = reqDb - bpskReqEbn0;

                // For same-bw mode: fixed B => Rs = B / (1 + alpha), achievable Rb = k * Rs
                const fixedRs = fixedBandwidthHz / (1 + alpha);
                const achievableRb = fixedRs * sp.k;
                const fixedAnnualCost = (fixedBandwidthHz / 1000) * tariff * 12;
                const fixedCostPerMbps =
                  achievableRb > 0 ? fixedAnnualCost / (achievableRb / 1e6) : 0;

                return (
                  <tr
                    key={id}
                    className={
                      isActive ? 'bg-blue-50/55 font-medium' : 'hover:bg-slate-50/70'
                    }
                  >
                    <td className="py-2.5 px-4 text-slate-900 whitespace-nowrap">
                      <span
                        className="inline-block w-2 h-2 rounded-full mr-2"
                        style={{ backgroundColor: sp.defaultColor }}
                      />
                      {sp.name}
                      {isActive && (
                        <span className="ml-2 text-[11px] font-normal text-blue-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{sp.k}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                      {link.spectralEfficiency.toFixed(2)}
                    </td>

                    {mode === 'same-ebn0' && (
                      <>
                        <td
                          className={`py-2.5 px-4 text-right font-mono ${
                            tBer <= targetBer ? 'text-teal-700' : 'text-rose-700'
                          }`}
                        >
                          {formatSci(tBer)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-600">
                          {formatSci(tSer)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {formatFreq(link.bandwidthHz)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {formatEtb(link.annualCostEtb)}
                        </td>
                      </>
                    )}

                    {mode === 'same-bw' && (
                      <>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {formatRate(achievableRb)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">
                          {sp.k}.0×
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono ${
                            tBer <= targetBer ? 'text-teal-700' : 'text-rose-700'
                          }`}
                        >
                          {formatSci(tBer)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {formatEtb(fixedCostPerMbps)}
                        </td>
                      </>
                    )}

                    {mode === 'same-ber' && (
                      <>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {reqDb.toFixed(2)} dB
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono ${
                            powerDelta <= 0.05
                              ? 'text-teal-700'
                              : powerDelta < 5
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {powerDelta >= 0 ? '+' : ''}
                          {powerDelta.toFixed(2)} dB
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {formatFreq(link.bandwidthHz)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-900">
                          {formatEtb(link.annualCostEtb)}
                        </td>
                      </>
                    )}

                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectMod(id)}
                        disabled={isActive}
                        className={`text-xs font-medium cursor-pointer ${
                          isActive
                            ? 'text-slate-400 cursor-default'
                            : 'text-blue-700 hover:underline'
                        }`}
                      >
                        {isActive ? 'Loaded' : 'Load'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 border-t border-slate-100 text-[11px] text-slate-500">
          *Illustrative assumption ({tariff.toLocaleString()} ETB/kHz/month) applied to idealized B = (1 + α)·R_s; NOT an official Ethiopian telecom tariff.
        </div>
      </div>

      {/* Hardware Complexity & RF Energy Estimates (Clearly Separated from AWGN Math) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Energy &amp; Hardware Implementation Estimates
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Reasoned RF/baseband engineering estimates — separated from exact AWGN theory above.
            </p>
          </div>
          <span className="text-[11px] font-medium text-amber-800">
            Qualitative engineering judgment
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {schemes.map((id) => {
            const sp = MODULATION_SPECS[id];
            const reqDb = requiredEbn0Db(id, targetBer, gray);
            const barPct = Math.min(100, Math.round((sp.rfEnergyIndex / 2.8) * 100));
            return (
              <div
                key={id}
                className="border border-slate-200/80 rounded-md p-3.5 bg-slate-50/40 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{sp.name}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {sp.hardwareComplexity}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Req. Eb/N0 (AWGN)</span>
                      <span className="font-mono font-medium text-slate-900">
                        {reqDb.toFixed(1)} dB
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Ideal sym PAPR</span>
                      <span className="font-mono text-slate-700">
                        {sp.paprDb.toFixed(2)} dB
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Est. PA backoff</span>
                      <span className="font-mono text-slate-700">
                        ~{sp.paBackoffDb.toFixed(1)} dB
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5">
                    <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                      <span>Est. RF/DSP overhead</span>
                      <span className="font-mono">{sp.rfEnergyIndex.toFixed(2)}×</span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${barPct}%`,
                          backgroundColor: sp.defaultColor,
                        }}
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1 border-t border-slate-200/60">
                  {sp.hardwareNote}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
