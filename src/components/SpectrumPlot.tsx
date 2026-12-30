import {
  type BaseModulationId,
  formatFreq,
  raisedCosineMagnitude,
} from '../lib/modulation';

interface SpectrumPlotProps {
  scheme: BaseModulationId;
  rbBps: number;
  rsSymPerSec: number;
  alpha: number;
  bandwidthHz: number;
  spectralEfficiency: number;
}

export function SpectrumPlot({
  scheme,
  rbBps,
  rsSymPerSec,
  alpha,
  bandwidthHz,
  spectralEfficiency,
}: SpectrumPlotProps) {
  const width = 460;
  const height = 195;
  const pad = { top: 20, right: 20, bottom: 36, left: 42 };
  const pw = width - pad.left - pad.right;
  const ph = height - pad.top - pad.bottom;

  const fMax = 1.2; // Normalized f / Rs
  const toX = (f: number) => pad.left + ((f + fMax) / (2 * fMax)) * pw;
  const toY = (mag: number) => pad.top + (1 - mag) * ph;

  // Build raised-cosine curve path
  const samples = 140;
  let pathD = '';
  for (let i = 0; i <= samples; i++) {
    const f = -fMax + (2 * fMax * i) / samples;
    const m = raisedCosineMagnitude(f, alpha);
    pathD += `${i === 0 ? 'M' : 'L'} ${toX(f).toFixed(2)} ${toY(m).toFixed(2)} `;
  }
  const fillD = `${pathD} L ${toX(fMax).toFixed(2)} ${toY(0).toFixed(2)} L ${toX(-fMax).toFixed(2)} ${toY(0).toFixed(2)} Z`;

  const halfB = (1 + alpha) / 2;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Idealized Raised-Cosine Spectrum
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Passband model B = (1 + α)·R_s with α = {alpha.toFixed(2)} (excludes guard bands)
          </p>
        </div>
        <div className="font-mono text-xs text-slate-700 tabular-nums">
          η = {spectralEfficiency.toFixed(2)} b/s/Hz
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label={`Raised cosine frequency response for roll-off ${alpha}`}
      >
        <rect
          x={pad.left}
          y={pad.top}
          width={pw}
          height={ph}
          fill="#fafbfd"
          stroke="#e2e8f0"
          strokeWidth={1}
        />

        {/* Grid lines */}
        {[-1, -0.5, 0, 0.5, 1].map((f) => (
          <line
            key={f}
            x1={toX(f)}
            y1={pad.top}
            x2={toX(f)}
            y2={pad.top + ph}
            stroke={f === 0 ? '#cbd5e1' : '#e8edf3'}
            strokeWidth={1}
          />
        ))}
        {[0.5, 1].map((m) => (
          <line
            key={m}
            x1={pad.left}
            y1={toY(m)}
            x2={pad.left + pw}
            y2={toY(m)}
            stroke="#e8edf3"
            strokeWidth={1}
          />
        ))}

        {/* Nyquist box reference (alpha = 0) */}
        <rect
          x={toX(-0.5)}
          y={toY(1)}
          width={toX(0.5) - toX(-0.5)}
          height={ph}
          fill="none"
          stroke="#94a3b8"
          strokeWidth={1}
          strokeDasharray="4 3"
        />

        {/* Raised-cosine filled area */}
        <path d={fillD} fill="rgba(29, 78, 216, 0.1)" />
        <path d={pathD} fill="none" stroke="#1d4ed8" strokeWidth={2} />

        {/* Bandwidth span arrows */}
        <line
          x1={toX(-halfB)}
          y1={pad.top + 10}
          x2={toX(halfB)}
          y2={pad.top + 10}
          stroke="#0d9488"
          strokeWidth={1.5}
        />
        <line x1={toX(-halfB)} y1={pad.top + 6} x2={toX(-halfB)} y2={pad.top + 14} stroke="#0d9488" strokeWidth={1.5} />
        <line x1={toX(halfB)} y1={pad.top + 6} x2={toX(halfB)} y2={pad.top + 14} stroke="#0d9488" strokeWidth={1.5} />
        <rect
          x={toX(0) - 52}
          y={pad.top + 2}
          width={104}
          height={15}
          fill="#fafbfd"
        />
        <text
          x={toX(0)}
          y={pad.top + 13}
          textAnchor="middle"
          className="font-mono text-[9.5px] fill-teal-700 font-semibold"
        >
          B = {formatFreq(bandwidthHz)}
        </text>

        {/* X ticks */}
        {[-1, -0.5, 0, 0.5, 1].map((f) => (
          <text
            key={f}
            x={toX(f)}
            y={height - 19}
            textAnchor="middle"
            className="font-mono text-[9.5px] fill-slate-500"
          >
            {f === 0 ? '0' : `${f > 0 ? '+' : ''}${f.toFixed(1)}Rs`}
          </text>
        ))}

        {/* Y ticks */}
        <text x={pad.left - 6} y={toY(1) + 3} textAnchor="end" className="font-mono text-[9.5px] fill-slate-500">
          1.0
        </text>
        <text x={pad.left - 6} y={toY(0.5) + 3} textAnchor="end" className="font-mono text-[9.5px] fill-slate-500">
          0.5
        </text>
        <text x={pad.left - 6} y={toY(0) + 3} textAnchor="end" className="font-mono text-[9.5px] fill-slate-500">
          0.0
        </text>

        <text
          x={toX(0)}
          y={height - 4}
          textAnchor="middle"
          className="text-[10px] fill-slate-600"
        >
          Frequency offset relative to carrier (R_s = {formatFreq(rsSymPerSec).replace('Hz', 'Sym/s').replace('kSym', 'kSym')})
        </text>
        <text
          x={11}
          y={pad.top + ph / 2}
          textAnchor="middle"
          transform={`rotate(-90 11 ${pad.top + ph / 2})`}
          className="text-[10px] fill-slate-600"
        >
          |H(f)|
        </text>
      </svg>

      <div className="mt-2 pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs tabular-nums">
        <div>
          <div className="text-slate-500 text-[11px]">Symbol rate R_s</div>
          <div className="font-mono font-medium text-slate-900">
            {(rsSymPerSec / 1e3).toFixed(2)} kBd
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[11px]">Excess BW (+{(alpha * 100).toFixed(0)}%)</div>
          <div className="font-mono font-medium text-slate-900">
            {formatFreq(bandwidthHz - rsSymPerSec)}
          </div>
        </div>
        <div>
          <div className="text-slate-500 text-[11px]">Scheme R_b</div>
          <div className="font-mono font-medium text-slate-900">
            {scheme} · {(rbBps / 1e3).toFixed(0)} kb/s
          </div>
        </div>
      </div>
    </div>
  );
}
