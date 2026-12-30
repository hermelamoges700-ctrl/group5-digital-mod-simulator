import { useEffect, useRef, useState } from 'react';
import {
  type BaseModulationId,
  type ConstellationPoint,
  type ScatterSample,
  MODULATION_SPECS,
  buildConstellation,
} from '../lib/modulation';

interface ConstellationPlotProps {
  scheme: BaseModulationId;
  gray: boolean;
  scatter: ScatterSample[];
  ebn0Db: number;
  evmRmsPercent: number;
  symbolErrors: number;
  simulatedSymbols: number;
  subtitleExtra?: string;
}

export function ConstellationPlot({
  scheme,
  gray,
  scatter,
  ebn0Db,
  evmRmsPercent,
  symbolErrors,
  simulatedSymbols,
  subtitleExtra,
}: ConstellationPlotProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showBounds, setShowBounds] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showErrorVectors, setShowErrorVectors] = useState(true);
  const [hoveredPoint, setHoveredPoint] = useState<ConstellationPoint | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ i: number; q: number } | null>(null);

  const spec = MODULATION_SPECS[scheme];
  const points = buildConstellation(scheme, gray);
  const axisRange = scheme === '64QAM' ? 1.55 : scheme === '4PAM' ? 1.85 : 1.7;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssWidth = canvas.clientWidth || 440;
    const cssHeight = canvas.clientHeight || 400;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = { top: 24, right: 24, bottom: 38, left: 46 };
    const plotW = cssWidth - pad.left - pad.right;
    const plotH = cssHeight - pad.top - pad.bottom;
    const size = Math.min(plotW, plotH);
    const cx = pad.left + plotW / 2;
    const cy = pad.top + plotH / 2;
    const scale = size / (2 * axisRange);

    const toX = (i: number) => cx + i * scale;
    const toY = (q: number) => cy - q * scale;

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Subtle plot box
    const bx = toX(-axisRange);
    const by = toY(axisRange);
    const bw = size;
    const bh = size;
    ctx.fillStyle = '#fafbfd';
    ctx.fillRect(bx, by, bw, bh);

    // Clip to plot box for grid, boundaries, and points
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();

    // Minor grid
    ctx.strokeStyle = '#e8edf3';
    ctx.lineWidth = 1;
    const step = 0.5;
    for (let v = -2; v <= 2.001; v += step) {
      if (Math.abs(v) < 1e-6) continue;
      ctx.beginPath();
      ctx.moveTo(toX(v), by);
      ctx.lineTo(toX(v), by + bh);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(bx, toY(v));
      ctx.lineTo(bx + bw, toY(v));
      ctx.stroke();
    }

    // Unit energy circle guide for PSK
    if (scheme === 'QPSK' || scheme === '8PSK' || scheme === 'BPSK') {
      ctx.strokeStyle = '#cbd5e1';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, scale * 1.0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Decision boundaries
    if (showBounds) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([5, 4]);

      if (scheme === 'BPSK') {
        ctx.beginPath();
        ctx.moveTo(toX(0), by);
        ctx.lineTo(toX(0), by + bh);
        ctx.stroke();
      } else if (scheme === '4PAM') {
        const d = 1 / Math.sqrt(5);
        [-2 * d, 0, 2 * d].forEach((b) => {
          ctx.beginPath();
          ctx.moveTo(toX(b), by);
          ctx.lineTo(toX(b), by + bh);
          ctx.stroke();
        });
      } else if (scheme === 'QPSK') {
        ctx.beginPath();
        ctx.moveTo(toX(0), by);
        ctx.lineTo(toX(0), by + bh);
        ctx.moveTo(bx, toY(0));
        ctx.lineTo(bx + bw, toY(0));
        ctx.stroke();
      } else if (scheme === '8PSK') {
        for (let r = 0; r < 4; r++) {
          const ang = Math.PI / 8 + (r * Math.PI) / 4;
          const dx = Math.cos(ang) * axisRange * 1.6;
          const dy = Math.sin(ang) * axisRange * 1.6;
          ctx.beginPath();
          ctx.moveTo(toX(-dx), toY(-dy));
          ctx.lineTo(toX(dx), toY(dy));
          ctx.stroke();
        }
      } else if (scheme === '16QAM') {
        const d = 1 / Math.sqrt(10);
        [-2 * d, 0, 2 * d].forEach((b) => {
          ctx.beginPath();
          ctx.moveTo(toX(b), by);
          ctx.lineTo(toX(b), by + bh);
          ctx.moveTo(bx, toY(b));
          ctx.lineTo(bx + bw, toY(b));
          ctx.stroke();
        });
      } else if (scheme === '64QAM') {
        const d = 1 / Math.sqrt(42);
        [-6 * d, -4 * d, -2 * d, 0, 2 * d, 4 * d, 6 * d].forEach((b) => {
          ctx.beginPath();
          ctx.moveTo(toX(b), by);
          ctx.lineTo(toX(b), by + bh);
          ctx.moveTo(bx, toY(b));
          ctx.lineTo(bx + bw, toY(b));
          ctx.stroke();
        });
      }
      ctx.setLineDash([]);
    }

    // Main axes
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(bx, cy);
    ctx.lineTo(bx + bw, cy);
    ctx.moveTo(cx, by);
    ctx.lineTo(cx, by + bh);
    ctx.stroke();

    // Error vectors (connect erroneous rx -> tx)
    if (showErrorVectors) {
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.28)';
      ctx.lineWidth = 0.85;
      let vecCount = 0;
      for (let idx = 0; idx < scatter.length && vecCount < 160; idx++) {
        const s = scatter[idx];
        if (!s.isSymbolError) continue;
        vecCount++;
        ctx.beginPath();
        ctx.moveTo(toX(s.txI), toY(s.txQ));
        ctx.lineTo(toX(s.rxI), toY(s.rxQ));
        ctx.stroke();
      }
    }

    // Noisy received samples (correct first, then errors on top)
    ctx.fillStyle = 'rgba(13, 148, 136, 0.42)';
    for (let idx = 0; idx < scatter.length; idx++) {
      const s = scatter[idx];
      if (s.isSymbolError) continue;
      ctx.beginPath();
      ctx.arc(toX(s.rxI), toY(s.rxQ), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Symbol errors drawn as crisp vermilion crosses for colorblind-safe differentiation
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.88)';
    ctx.lineWidth = 1.35;
    for (let idx = 0; idx < scatter.length; idx++) {
      const s = scatter[idx];
      if (!s.isSymbolError) continue;
      const px = toX(s.rxI);
      const py = toY(s.rxQ);
      const r = 3.0;
      ctx.beginPath();
      ctx.moveTo(px - r, py - r);
      ctx.lineTo(px + r, py + r);
      ctx.moveTo(px + r, py - r);
      ctx.lineTo(px - r, py + r);
      ctx.stroke();
    }

    // Ideal constellation points
    for (const pt of points) {
      const px = toX(pt.i);
      const py = toY(pt.q);
      const isHover = hoveredPoint?.index === pt.index;

      if (isHover) {
        ctx.fillStyle = 'rgba(29, 78, 216, 0.16)';
        ctx.beginPath();
        ctx.arc(px, py, 13, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = isHover ? '#1e40af' : '#1d4ed8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, scheme === '64QAM' ? 3.8 : 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bit labels
      if (showLabels && (scheme !== '64QAM' || isHover)) {
        const fontSize = scheme === '16QAM' ? 10 : 11;
        ctx.font = `600 ${fontSize}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        const offsetY = pt.q >= 0 ? (scheme === '4PAM' || scheme === 'BPSK' ? -13 : -11) : 18;
        const labelX = px;
        const labelY = Math.max(by + 13, Math.min(by + bh - 6, py + offsetY));

        const tw = ctx.measureText(pt.bits).width;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.fillRect(labelX - tw / 2 - 3, labelY - fontSize + 1, tw + 6, fontSize + 3);
        ctx.fillStyle = '#0f172a';
        ctx.fillText(pt.bits, labelX, labelY);
      }
    }

    ctx.restore();

    // Plot border
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);

    // Axis ticks & labels
    ctx.fillStyle = '#475569';
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    const ticks = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5];
    for (const t of ticks) {
      if (Math.abs(t) > axisRange + 0.01) continue;
      ctx.fillText(t.toFixed(1), toX(t), by + bh + 15);
    }
    ctx.textAlign = 'right';
    for (const t of ticks) {
      if (Math.abs(t) > axisRange + 0.01) continue;
      ctx.fillText(t.toFixed(1), bx - 6, toY(t) + 3.5);
    }

    // Axis titles
    ctx.fillStyle = '#334155';
    ctx.font = '500 11px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('In-phase I (normalized, Es = 1)', cx, cssHeight - 6);

    ctx.save();
    ctx.translate(13, cy);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(
      spec.is1D ? 'Quadrature Q (visual noise only)' : 'Quadrature Q (normalized, Es = 1)',
      0,
      0
    );
    ctx.restore();
  }, [scheme, gray, scatter, showBounds, showLabels, showErrorVectors, hoveredPoint, axisRange, points, spec.is1D]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const pad = { top: 24, right: 24, bottom: 38, left: 46 };
    const plotW = rect.width - pad.left - pad.right;
    const plotH = rect.height - pad.top - pad.bottom;
    const size = Math.min(plotW, plotH);
    const cx = pad.left + plotW / 2;
    const cy = pad.top + plotH / 2;
    const scale = size / (2 * axisRange);

    const iVal = (mx - cx) / scale;
    const qVal = (cy - my) / scale;
    if (Math.abs(iVal) > axisRange || Math.abs(qVal) > axisRange) {
      setHoveredPoint(null);
      setCursorCoords(null);
      return;
    }
    setCursorCoords({ i: iVal, q: qVal });

    let nearest: ConstellationPoint | null = null;
    let bestD = 0.25;
    for (const pt of points) {
      const d = Math.hypot(iVal - pt.i, qVal - pt.q);
      if (d < bestD) {
        bestD = d;
        nearest = pt;
      }
    }
    setHoveredPoint(nearest);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Constellation &amp; Decision Regions
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {spec.name} · {gray ? 'Gray mapping' : 'Natural mapping'} · Eb/N0 = {ebn0Db.toFixed(1)} dB · EVM_rms = {evmRmsPercent.toFixed(1)}%
            {subtitleExtra ? ` · ${subtitleExtra}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showBounds}
              onChange={(e) => setShowBounds(e.target.checked)}
              className="accent-blue-700"
            />
            Bounds
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(e) => setShowLabels(e.target.checked)}
              className="accent-blue-700"
            />
            Bits
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showErrorVectors}
              onChange={(e) => setShowErrorVectors(e.target.checked)}
              className="accent-blue-700"
            />
            Error lines
          </label>
        </div>
      </div>

      <div className="relative w-full aspect-[4/3.6] min-h-[300px] max-h-[420px]">
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => {
            setHoveredPoint(null);
            setCursorCoords(null);
          }}
          className="w-full h-full cursor-crosshair block"
        />
        {(hoveredPoint || cursorCoords) && (
          <div className="pointer-events-none absolute top-2 right-2 bg-white/95 border border-slate-200 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-700 tabular-nums">
            {hoveredPoint ? (
              <div className="space-y-0.5">
                <div className="font-semibold text-blue-700">
                  Symbol {hoveredPoint.bits}
                </div>
                <div>
                  ({hoveredPoint.i.toFixed(3)}, {hoveredPoint.q.toFixed(3)})
                </div>
                <div className="text-slate-500">
                  |s|² = {hoveredPoint.energy.toFixed(3)} · d_H = {hoveredPoint.avgNeighborHamming.toFixed(2)}
                </div>
              </div>
            ) : (
              cursorCoords && (
                <div>
                  I {cursorCoords.i >= 0 ? '+' : ''}
                  {cursorCoords.i.toFixed(2)}, Q {cursorCoords.q >= 0 ? '+' : ''}
                  {cursorCoords.q.toFixed(2)}
                </div>
              )
            )}
          </div>
        )}
      </div>

      <div className="mt-2 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-700 inline-block" />
            Ideal ({spec.M})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-teal-600/70 inline-block" />
            Correct rx
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-red-600 font-bold leading-none">×</span>
            Symbol error
          </span>
        </div>
        <span className="font-mono text-slate-500">
          {scatter.length.toLocaleString()} plotted / {simulatedSymbols.toLocaleString()} sym · {symbolErrors.toLocaleString()} sym err
        </span>
      </div>
    </div>
  );
}
