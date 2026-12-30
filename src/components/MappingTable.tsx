import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  type BaseModulationId,
  type SingleRunResult,
  type SweepPoint,
  MODULATION_SPECS,
  averageSymbolEnergy,
  buildConstellation,
  computeLinkMetrics,
  formatEtb,
  formatFreq,
  formatSci,
  requiredEbn0Db,
} from '../lib/modulation';

interface MappingTableProps {
  scheme: BaseModulationId;
  gray: boolean;
  rbBps: number;
  alpha: number;
  tariff: number;
  targetBer: number;
  lastRun: SingleRunResult;
  sweep: SweepPoint[];
}

export function MappingTable({
  scheme,
  gray,
  rbBps,
  alpha,
  tariff,
  targetBer,
  lastRun,
  sweep,
}: MappingTableProps) {
  const [showAll64, setShowAll64] = useState(false);
  const [copiedFormat, setCopiedFormat] = useState<'csv' | 'md' | null>(null);

  const spec = MODULATION_SPECS[scheme];
  const points = buildConstellation(scheme, gray);
  const avgEs = averageSymbolEnergy(points);
  const link = computeLinkMetrics(scheme, rbBps, alpha, tariff);
  const reqEbn0 = requiredEbn0Db(scheme, targetBer, gray);
  const displayedPoints =
    scheme === '64QAM' && !showAll64 ? points.slice(0, 16) : points;

  const avgNeighborH =
    points.reduce((acc, p) => acc + p.avgNeighborHamming, 0) / points.length;

  const buildValidationRows = () => {
    const base = {
      scheme: spec.name,
      mapping: gray ? 'Gray' : 'Natural',
      k: spec.k,
      rbKhz: (rbBps / 1e3).toFixed(1),
      alpha: alpha.toFixed(2),
      bandwidthKhz: link.bandwidthKhz.toFixed(2),
      eta: link.spectralEfficiency.toFixed(3),
      annualCostEtb: Math.round(link.annualCostEtb),
      reqEbn0Db: reqEbn0.toFixed(2),
    };

    if (sweep.length > 0) {
      return sweep.map((pt) => ({
        ...base,
        scheme: MODULATION_SPECS[pt.activeScheme].name,
        ebn0Db: pt.ebn0Db.toFixed(1),
        bits: pt.simulatedBits,
        bitErrors: pt.bitErrors,
        simBer: pt.bitErrors === 0 ? `0 (<${formatSci(3 / pt.simulatedBits)})` : formatSci(pt.ber, 3),
        theoryBer: formatSci(pt.theoryBer, 3),
        simSer: pt.symbolErrors === 0 ? `0 (<${formatSci(3 / pt.simulatedSymbols)})` : formatSci(pt.ser, 3),
        theorySer: formatSci(pt.theorySer, 3),
      }));
    }

    return [
      {
        ...base,
        ebn0Db: lastRun.ebn0Db.toFixed(1),
        bits: lastRun.simulatedBits,
        bitErrors: lastRun.bitErrors,
        simBer:
          lastRun.bitErrors === 0
            ? `0 (<${formatSci(lastRun.zeroErrorUpperBound95)})`
            : formatSci(lastRun.ber, 3),
        theoryBer: formatSci(lastRun.theoryBer, 3),
        simSer:
          lastRun.symbolErrors === 0
            ? `0 (<${formatSci(3 / lastRun.simulatedSymbols)})`
            : formatSci(lastRun.ser, 3),
        theorySer: formatSci(lastRun.theorySer, 3),
      },
    ];
  };

  const handleCopy = async (format: 'csv' | 'md') => {
    const rows = buildValidationRows();
    const headers = [
      'Modulation',
      'Mapping',
      'Eb/N0 (dB)',
      'Bits (N)',
      'Bit Errors',
      'Sim BER',
      'Theory BER',
      'Sim SER',
      'Theory SER',
      'B (kHz, idealized)',
      'eta (b/s/Hz)',
      'Req Eb/N0@target (dB)',
      'Annual Cost (ETB, illustrative)',
    ];

    let text = '';
    if (format === 'csv') {
      text = [
        headers.join(','),
        ...rows.map((r) =>
          [
            r.scheme,
            r.mapping,
            r.ebn0Db,
            r.bits,
            r.bitErrors,
            `"${r.simBer}"`,
            r.theoryBer,
            `"${r.simSer}"`,
            r.theorySer,
            r.bandwidthKhz,
            r.eta,
            r.reqEbn0Db,
            r.annualCostEtb,
          ].join(',')
        ),
      ].join('\n');
    } else {
      text = [
        `| ${headers.join(' | ')} |`,
        `| ${headers.map(() => '---').join(' | ')} |`,
        ...rows.map(
          (r) =>
            `| ${[
              r.scheme,
              r.mapping,
              r.ebn0Db,
              r.bits.toLocaleString(),
              r.bitErrors,
              r.simBer,
              r.theoryBer,
              r.simSer,
              r.theorySer,
              r.bandwidthKhz,
              r.eta,
              r.reqEbn0Db,
              r.annualCostEtb.toLocaleString(),
            ].join(' | ')} |`
        ),
        '',
        `_Note: Bandwidth B = (1 + ${alpha.toFixed(2)}) * Rs is idealized. Tariff (${tariff} ETB/kHz/month) is an illustrative assumption, NOT an official Ethiopian market tariff. Theory BER formula: ${spec.berFormulaText}._`,
      ].join('\n');
    }

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedFormat(format);
    setTimeout(() => setCopiedFormat(null), 2000);
  };

  return (
    <section id="mapping" className="scroll-mt-20 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Bit-to-Symbol Mapping &amp; Validation
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Normalized constellation coordinates (<span className="font-mono">Es = {avgEs.toFixed(4)}</span>) and hand-checkable theory vs. Monte Carlo export.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedFormat === 'csv' ? (
              <Check className="w-3.5 h-3.5 text-teal-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            {copiedFormat === 'csv' ? 'Copied CSV' : 'Copy Validation CSV'}
          </button>
          <button
            type="button"
            onClick={() => handleCopy('md')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedFormat === 'md' ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedFormat === 'md' ? 'Copied Markdown' : 'Copy Validation Table'}
          </button>
        </div>
      </div>

      {/* Formula & Single-Point Validation Summary */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-medium text-slate-500">
              Theoretical Formula Reference ({spec.name} · {gray ? 'Gray' : 'Natural'})
            </div>
            <div className="font-mono text-xs text-slate-900 bg-slate-50 border border-slate-200/80 rounded px-3 py-2 space-y-1">
              <div>
                <span className="text-slate-500 mr-2">
                  [{spec.berFormulaType === 'exact' ? 'EXACT' : 'APPROX'}]
                </span>
                {spec.berFormulaText}
              </div>
              <div>
                <span className="text-slate-500 mr-2">
                  [{spec.serFormulaType === 'exact' ? 'EXACT' : 'APPROX'}]
                </span>
                {spec.serFormulaText}
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{spec.formulaNote}</p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs tabular-nums border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-5">
            <div>
              <div className="text-slate-500">Min distance d_min</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {spec.dMin.toFixed(4)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Avg neighbor d_H</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {avgNeighborH.toFixed(3)} bits
              </div>
            </div>
            <div>
              <div className="text-slate-500">Avg energy E_s</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {avgEs.toFixed(4)} (target 1.0000)
              </div>
            </div>
            <div>
              <div className="text-slate-500">Hand approx BER</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatSci(lastRun.approxGrayBer, 2)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Idealized B (α={alpha.toFixed(2)})</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatFreq(link.bandwidthHz)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Illustrative Cost/yr</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {formatEtb(link.annualCostEtb)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Exact Bit-to-Symbol Mapping Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="text-xs font-semibold text-slate-800">
            {spec.name} Constellation Coordinates ({spec.M} symbols, {spec.k}{' '}
            {spec.k === 1 ? 'bit' : 'bits'}/symbol, {gray ? 'Gray' : 'Natural'} code)
          </div>
          {scheme === '64QAM' && (
            <button
              type="button"
              onClick={() => setShowAll64((v) => !v)}
              className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              {showAll64 ? 'Show first 16 rows' : 'Show all 64 symbols'}
            </button>
          )}
        </div>
        <div className="overflow-x-auto max-h-[340px]">
          <table className="w-full text-left text-xs tabular-nums border-collapse">
            <thead className="sticky top-0 bg-white border-b border-slate-200 text-slate-500 font-medium">
              <tr>
                <th className="py-2 px-4">#</th>
                <th className="py-2 px-4">Bits</th>
                <th className="py-2 px-4 text-right">I (norm.)</th>
                <th className="py-2 px-4 text-right">Q (norm.)</th>
                <th className="py-2 px-4 text-right">Energy |s|²</th>
                <th className="py-2 px-4 text-right">Phase (°)</th>
                <th className="py-2 px-4 text-right">Nearest Neighbors</th>
                <th className="py-2 px-4 text-right">Avg d_H</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-slate-800">
              {displayedPoints.map((pt) => {
                const phaseDeg = (Math.atan2(pt.q, pt.i) * 180) / Math.PI;
                const nonGrayFlag = pt.avgNeighborHamming > 1.001;
                return (
                  <tr key={pt.index} className="hover:bg-slate-50/70">
                    <td className="py-1.5 px-4 text-slate-400">{pt.index}</td>
                    <td className="py-1.5 px-4 font-semibold text-blue-700">{pt.bits}</td>
                    <td className="py-1.5 px-4 text-right">
                      {pt.i >= 0 ? '+' : ''}
                      {pt.i.toFixed(4)}
                    </td>
                    <td className="py-1.5 px-4 text-right">
                      {pt.q >= 0 ? '+' : ''}
                      {pt.q.toFixed(4)}
                    </td>
                    <td className="py-1.5 px-4 text-right">{pt.energy.toFixed(4)}</td>
                    <td className="py-1.5 px-4 text-right text-slate-600">
                      {phaseDeg.toFixed(1)}°
                    </td>
                    <td className="py-1.5 px-4 text-right text-slate-600">
                      {pt.nearestNeighbors}
                    </td>
                    <td
                      className={`py-1.5 px-4 text-right ${
                        nonGrayFlag ? 'text-rose-700 font-semibold' : 'text-teal-700'
                      }`}
                    >
                      {pt.avgNeighborHamming.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
