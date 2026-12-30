import { useState } from 'react';
import { ArrowRight, CheckCircle2, HelpCircle } from 'lucide-react';
import {
  type BaseModulationId,
  CORE_MODULATIONS,
  MODULATION_SPECS,
  computeLinkMetrics,
  formatEtb,
  formatFreq,
  formatSci,
  requiredEbn0Db,
  theoreticalBer,
} from '../lib/modulation';
import { CHALLENGE_SCENARIOS, type ChallengeScenario } from '../lib/scenarios';

interface ChallengeModeProps {
  tariff: number;
  gray: boolean;
  onLoadScenario: (scenario: ChallengeScenario) => void;
}

export function ChallengeMode({ tariff, gray, onLoadScenario }: ChallengeModeProps) {
  const [selectedId, setSelectedId] = useState<string>(CHALLENGE_SCENARIOS[0].id);
  const [userPicks, setUserPicks] = useState<Record<string, BaseModulationId>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const scenario =
    CHALLENGE_SCENARIOS.find((s) => s.id === selectedId) ?? CHALLENGE_SCENARIOS[0];
  const userPick = userPicks[scenario.id];
  const isRevealed = Boolean(revealed[scenario.id]);

  const candidates: BaseModulationId[] = [
    ...CORE_MODULATIONS,
    '64QAM',
  ];

  const handlePick = (mod: BaseModulationId) => {
    setUserPicks((prev) => ({ ...prev, [scenario.id]: mod }));
    setRevealed((prev) => ({ ...prev, [scenario.id]: true }));
  };

  const verdict = !userPick
    ? null
    : userPick === scenario.recommended
    ? 'optimal'
    : scenario.acceptableAlternatives.includes(userPick)
    ? 'acceptable'
    : 'suboptimal';

  const recLink = computeLinkMetrics(
    scenario.recommended,
    scenario.rbBps,
    scenario.alpha,
    tariff
  );
  const recBerAtLink = theoreticalBer(
    scenario.recommended,
    scenario.operatingEbn0Db,
    gray
  );
  const recReqDb = requiredEbn0Db(scenario.recommended, scenario.targetBer, gray);

  return (
    <section id="challenge" className="scroll-mt-20 space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
          Challenge Mode: Choose the Right Modulation
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Pick a modulation scheme for each deployment scenario, then inspect the quantitative defense grounded in BER curves, bandwidth, cost, and stated assumptions.
        </p>
      </div>

      {/* Scenario Selector Tabs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {CHALLENGE_SCENARIOS.map((sc, idx) => {
          const active = sc.id === scenario.id;
          const solved = Boolean(revealed[sc.id]);
          return (
            <button
              key={sc.id}
              type="button"
              onClick={() => setSelectedId(sc.id)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-white border-blue-700 ring-1 ring-blue-700/20'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>Scenario {idx + 1}</span>
                <span className="font-mono">
                  {sc.operatingEbn0Db.toFixed(1)} dB · {(sc.rbBps / 1e3).toFixed(0)} kb/s
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-1.5">
                {sc.title}
              </div>
              <div className="text-xs text-slate-600 mt-1">{sc.subtitle}</div>
              {solved && (
                <div className="text-[11px] font-medium text-teal-700 mt-2 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Defense revealed ({MODULATION_SPECS[sc.recommended].name})
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Challenge Workspace */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">
              {scenario.title}
            </h3>
            <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {scenario.constraints.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>

            <div className="pt-2">
              <div className="text-xs font-medium text-slate-600 mb-2">
                Select your recommended modulation:
              </div>
              <div className="flex flex-wrap gap-2">
                {candidates.map((mod) => {
                  const chosen = userPick === mod;
                  const isRec = isRevealed && mod === scenario.recommended;
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => handlePick(mod)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isRec
                          ? 'bg-teal-600 border-teal-600 text-white'
                          : chosen
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {MODULATION_SPECS[mod].name}
                    </button>
                  );
                })}
                {!isRevealed && (
                  <button
                    type="button"
                    onClick={() =>
                      setRevealed((prev) => ({ ...prev, [scenario.id]: true }))
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Show recommended defense
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-slate-50 border border-slate-200/80 rounded-md p-4 space-y-2.5 text-xs tabular-nums">
            <div className="font-semibold text-slate-900">Link Design Targets</div>
            <div className="grid grid-cols-2 gap-y-2 gap-x-3">
              <div>
                <div className="text-slate-500">Operating Eb/N0</div>
                <div className="font-mono font-semibold text-slate-900">
                  {scenario.operatingEbn0Db.toFixed(1)} dB
                </div>
              </div>
              <div>
                <div className="text-slate-500">Target BER</div>
                <div className="font-mono font-semibold text-slate-900">
                  {scenario.targetBer.toExponential(0)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Required Bit Rate</div>
                <div className="font-mono font-semibold text-slate-900">
                  {scenario.rbBps >= 1e6
                    ? `${(scenario.rbBps / 1e6).toFixed(1)} Mb/s`
                    : `${(scenario.rbBps / 1e3).toFixed(0)} kb/s`}
                </div>
              </div>
              <div>
                <div className="text-slate-500">RRC Roll-off α</div>
                <div className="font-mono font-semibold text-slate-900">
                  {scenario.alpha.toFixed(2)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onLoadScenario(scenario)}
              className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 transition-colors cursor-pointer"
            >
              Load scenario into simulator
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Quantitative Defense Panel */}
        {isRevealed && (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                Recommended: {MODULATION_SPECS[scenario.recommended].name}
                {verdict === 'optimal' && (
                  <span className="ml-2 text-xs font-medium text-teal-700">
                    — Matches top pick
                  </span>
                )}
                {verdict === 'acceptable' && (
                  <span className="ml-2 text-xs font-medium text-blue-700">
                    — Valid alternative ({MODULATION_SPECS[userPick!].name})
                  </span>
                )}
                {verdict === 'suboptimal' && (
                  <span className="ml-2 text-xs font-medium text-amber-700">
                    — Compare your pick ({MODULATION_SPECS[userPick!].name}) below
                  </span>
                )}
              </div>
              <div className="font-mono text-xs text-slate-600 tabular-nums">
                Req. {recReqDb.toFixed(2)} dB · B = {formatFreq(recLink.bandwidthHz)} · {formatEtb(recLink.annualCostEtb)}/yr*
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-sm">
              <div className="lg:col-span-7 space-y-2 text-slate-700 leading-relaxed">
                <p>{scenario.defenseSummary}</p>
                <p className="text-xs text-slate-600">{scenario.tradeoffNote}</p>
              </div>
              <div className="lg:col-span-5 text-xs space-y-1.5 bg-slate-50 rounded-md p-3.5 border border-slate-200/80">
                <div className="font-semibold text-slate-900">
                  Stated Modeling Assumptions
                </div>
                <ul className="space-y-1 text-slate-600 list-disc pl-4">
                  {scenario.assumptions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Live Evidence Comparison Row */}
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left text-xs tabular-nums border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                  <tr>
                    <th className="py-2 px-3">Candidate</th>
                    <th className="py-2 px-3 text-right">BER @ {scenario.operatingEbn0Db.toFixed(1)} dB</th>
                    <th className="py-2 px-3 text-right">Req. Eb/N0 @ {scenario.targetBer.toExponential(0)}</th>
                    <th className="py-2 px-3 text-right">Bandwidth B</th>
                    <th className="py-2 px-3 text-right">η (b/s/Hz)</th>
                    <th className="py-2 px-3 text-right">Annual Cost*</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {candidates.map((mod) => {
                    const lk = computeLinkMetrics(
                      mod,
                      scenario.rbBps,
                      scenario.alpha,
                      tariff
                    );
                    const b = theoreticalBer(mod, scenario.operatingEbn0Db, gray);
                    const rDb = requiredEbn0Db(mod, scenario.targetBer, gray);
                    const isRec = mod === scenario.recommended;
                    const isPick = mod === userPick;
                    return (
                      <tr
                        key={mod}
                        className={
                          isRec
                            ? 'bg-teal-50/50 font-semibold text-slate-900'
                            : isPick
                            ? 'bg-amber-50/50'
                            : ''
                        }
                      >
                        <td className="py-1.5 px-3 font-sans">
                          {MODULATION_SPECS[mod].name}
                          {isRec && (
                            <span className="ml-1.5 text-[10px] font-medium text-teal-700">
                              Recommended
                            </span>
                          )}
                          {isPick && !isRec && (
                            <span className="ml-1.5 text-[10px] font-medium text-amber-800">
                              Your pick
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right ${
                            b <= scenario.targetBer ? 'text-teal-700' : 'text-rose-700'
                          }`}
                        >
                          {formatSci(b)}
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          {rDb.toFixed(2)} dB
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          {formatFreq(lk.bandwidthHz)}
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          {lk.spectralEfficiency.toFixed(2)}
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          {formatEtb(lk.annualCostEtb)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="text-[11px] text-slate-500">
              *Recommended {MODULATION_SPECS[scenario.recommended].name} theoretical BER at {scenario.operatingEbn0Db.toFixed(1)} dB is {formatSci(recBerAtLink)}. Spectrum cost uses the illustrative {tariff} ETB/kHz/month assumption.
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
