export type BaseModulationId = 'BPSK' | 'QPSK' | '8PSK' | '16QAM' | '4PAM' | '64QAM';
export type ModulationId = BaseModulationId | 'ADAPTIVE';

export interface ConstellationPoint {
  index: number;
  bits: string;
  bitValue: number;
  i: number;
  q: number;
  nearestNeighbors: number;
  avgNeighborHamming: number;
  energy: number;
}

export interface ModulationSpec {
  id: BaseModulationId;
  name: string;
  shortName: string;
  M: number;
  k: number; // bits per symbol
  is1D: boolean;
  isCore: boolean;
  supportsNonGray: boolean;
  dMin: number; // Euclidean distance at Es = 1
  paprDb: number; // Peak-to-average power ratio (ideal constellation symbols, excluding pulse shaping)
  berFormulaType: 'exact' | 'approx';
  serFormulaType: 'exact' | 'approx';
  berFormulaText: string;
  serFormulaText: string;
  formulaNote: string;
  // Engineering estimates (clearly separated from ideal AWGN math)
  paBackoffDb: number;
  rfEnergyIndex: number; // Relative baseband + RF linearity overhead factor (1.0 = BPSK baseline)
  hardwareComplexity: 'Low' | 'Low-Medium' | 'Medium' | 'Medium-High' | 'High';
  hardwareNote: string;
  defaultColor: string;
}

export interface ScatterSample {
  txI: number;
  txQ: number;
  rxI: number;
  rxQ: number;
  txIndex: number;
  rxIndex: number;
  isSymbolError: boolean;
  bitErrors: number;
}

export interface SingleRunResult {
  modulation: ModulationId;
  activeScheme: BaseModulationId;
  gray: boolean;
  ebn0Db: number;
  esn0Db: number;
  n0: number;
  sigma: number;
  requestedBits: number;
  simulatedBits: number;
  simulatedSymbols: number;
  bitErrors: number;
  symbolErrors: number;
  ber: number;
  ser: number;
  berCiLow: number;
  berCiHigh: number;
  serCiLow: number;
  serCiHigh: number;
  zeroErrorUpperBound95: number;
  theoryBer: number;
  theorySer: number;
  approxGrayBer: number;
  theoryBerIsExact: boolean;
  theorySerIsExact: boolean;
  evmRmsPercent: number;
  durationMs: number;
  scatter: ScatterSample[];
}

export interface SweepPoint {
  ebn0Db: number;
  activeScheme: BaseModulationId;
  simulatedBits: number;
  simulatedSymbols: number;
  bitErrors: number;
  symbolErrors: number;
  ber: number;
  ser: number;
  berCiLow: number;
  berCiHigh: number;
  theoryBer: number;
  theorySer: number;
  theoryNonGrayBer: number;
  effectiveK: number;
}

// ---------------------------------------------------------------------------
// High-accuracy error function erfc(x) (Numerical Recipes Chebyshev fit, |err| < 1.2e-7)
// ---------------------------------------------------------------------------
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1.0 / (1.0 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2.0 - ans;
}

export function Q(x: number): number {
  return 0.5 * erfc(x / Math.SQRT2);
}

export function normalCdf(x: number): number {
  return 0.5 * erfc(-x / Math.SQRT2);
}

export function popcount(n: number): number {
  let x = n >>> 0;
  let count = 0;
  while (x !== 0) {
    x &= x - 1;
    count++;
  }
  return count;
}

export function toBitString(val: number, k: number): string {
  return val.toString(2).padStart(k, '0');
}

// Gray encoding helpers
const GRAY_1 = [0, 1];
const GRAY_2 = [0, 1, 3, 2];
const GRAY_3 = [0, 1, 3, 2, 6, 7, 5, 4];
const NAT_1 = [0, 1];
const NAT_2 = [0, 1, 2, 3];
const NAT_3 = [0, 1, 2, 3, 4, 5, 6, 7];

// ---------------------------------------------------------------------------
// Modulation Specifications
// ---------------------------------------------------------------------------
export const MODULATION_SPECS: Record<BaseModulationId, ModulationSpec> = {
  BPSK: {
    id: 'BPSK',
    name: 'BPSK',
    shortName: 'BPSK',
    M: 2,
    k: 1,
    is1D: true,
    isCore: true,
    supportsNonGray: false,
    dMin: 2.0,
    paprDb: 0.0,
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaText: 'BER = Q(√(2·Eb/N0))',
    serFormulaText: 'SER = Q(√(2·Eb/N0))',
    formulaNote: 'Exact closed-form in AWGN. With 1 bit/symbol, SER = BER always.',
    paBackoffDb: 0.5,
    rfEnergyIndex: 1.0,
    hardwareComplexity: 'Low',
    hardwareNote: 'Constant envelope (symbol-level); simple coherent BPSK phase detector & saturating PA.',
    defaultColor: '#1d4ed8',
  },
  QPSK: {
    id: 'QPSK',
    name: 'QPSK',
    shortName: 'QPSK',
    M: 4,
    k: 2,
    is1D: false,
    isCore: true,
    supportsNonGray: true,
    dMin: Math.SQRT2,
    paprDb: 0.0,
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaText: 'BER_Gray = Q(√(2·Eb/N0))',
    serFormulaText: 'SER = 2Q(√(2·Eb/N0)) − Q²(√(2·Eb/N0))',
    formulaNote: 'Exact closed-form. Two orthogonal BPSK streams yield identical BER per bit to BPSK with 2× spectral efficiency.',
    paBackoffDb: 1.0,
    rfEnergyIndex: 1.15,
    hardwareComplexity: 'Low-Medium',
    hardwareNote: 'Requires I/Q quadrature mixer & phase/carrier recovery; low envelope variation before pulse shaping.',
    defaultColor: '#0d9488',
  },
  '8PSK': {
    id: '8PSK',
    name: '8-PSK',
    shortName: '8-PSK',
    M: 8,
    k: 3,
    is1D: false,
    isCore: true,
    supportsNonGray: true,
    dMin: 2 * Math.sin(Math.PI / 8),
    paprDb: 0.0,
    berFormulaType: 'approx',
    serFormulaType: 'exact',
    berFormulaText: 'BER ≈ (SER / 3) [Gray, high-SNR approx.]',
    serFormulaText: 'SER = (1/π)∫exp(−k·γb·sin²(π/8)/sin²θ)dθ [Exact Craig]',
    formulaNote: 'SER uses exact Craig integral (nearest-neighbor bound is 2Q(√(6γb)·sin(π/8))). BER uses the standard Gray nearest-neighbor approximation valid at moderate/high SNR.',
    paBackoffDb: 1.5,
    rfEnergyIndex: 1.35,
    hardwareComplexity: 'Medium',
    hardwareNote: 'Constant symbol circle helps PA efficiency, but tighter 45° phase margin demands low phase-noise LO.',
    defaultColor: '#7c3aed',
  },
  '16QAM': {
    id: '16QAM',
    name: '16-QAM',
    shortName: '16-QAM',
    M: 16,
    k: 4,
    is1D: false,
    isCore: true,
    supportsNonGray: true,
    dMin: 2 / Math.sqrt(10),
    paprDb: 10 * Math.log10(18 / 10), // 2.55 dB
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaText: 'BER_exact from √M-PAM axis transition matrix',
    serFormulaText: 'SER = 1 − (1 − (3/2)·Q(√(0.8·Eb/N0)))²',
    formulaNote: 'Exact BER computed analytically from the independent 4-PAM I and Q channels (both Gray & Natural). Classic high-SNR Gray approx: (3/4)·Q(√(0.8·Eb/N0)).',
    paBackoffDb: 4.0,
    rfEnergyIndex: 1.85,
    hardwareComplexity: 'Medium-High',
    hardwareNote: 'Non-constant amplitude requires linear PA backoff, AGC, and tighter EVM/ADC dynamic range.',
    defaultColor: '#d97706',
  },
  '4PAM': {
    id: '4PAM',
    name: '4-PAM',
    shortName: '4-PAM',
    M: 4,
    k: 2,
    is1D: true,
    isCore: false,
    supportsNonGray: true,
    dMin: 2 / Math.sqrt(5),
    paprDb: 10 * Math.log10(9 / 5), // 2.55 dB
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaText: 'BER_exact from 1D Gaussian interval matrix',
    serFormulaText: 'SER = (3/2)·Q(√(0.8·Eb/N0))',
    formulaNote: 'Exact closed-form 1D baseband amplitude modulation. Same 2 bits/sym as QPSK but ~3.98 dB worse in Eb/N0 because all 4 levels share one dimension.',
    paBackoffDb: 3.5,
    rfEnergyIndex: 1.45,
    hardwareComplexity: 'Low-Medium',
    hardwareNote: 'Simple single-axis baseband levels (used in Ethernet/backplane), but requires amplitude linearity & AGC.',
    defaultColor: '#0284c7',
  },
  '64QAM': {
    id: '64QAM',
    name: '64-QAM',
    shortName: '64-QAM',
    M: 64,
    k: 6,
    is1D: false,
    isCore: false,
    supportsNonGray: true,
    dMin: 2 / Math.sqrt(42),
    paprDb: 10 * Math.log10(98 / 42), // 3.68 dB
    berFormulaType: 'exact',
    serFormulaType: 'exact',
    berFormulaText: 'BER_exact from 8-PAM axis transition matrix',
    serFormulaText: 'SER = 1 − (1 − (7/4)·Q(√((3·6/63)·Eb/N0)))²',
    formulaNote: 'Exact BER computed from independent 8-PAM I and Q axes. High-SNR Gray approx: (7/12)·Q(√((2/7)·Eb/N0)).',
    paBackoffDb: 6.5,
    rfEnergyIndex: 2.8,
    hardwareComplexity: 'High',
    hardwareNote: 'Very sensitive to phase noise, I/Q imbalance, and PA compression; needs high-resolution DAC/ADC and heavy equalization.',
    defaultColor: '#be123c',
  },
};

export const CORE_MODULATIONS: BaseModulationId[] = ['BPSK', 'QPSK', '8PSK', '16QAM'];
export const EXTRA_MODULATIONS: BaseModulationId[] = ['4PAM', '64QAM'];
export const ADAPTIVE_LADDER: BaseModulationId[] = ['BPSK', 'QPSK', '8PSK', '16QAM', '64QAM'];

// ---------------------------------------------------------------------------
// Constellation Builder (normalized to exact unit average energy Es = 1)
// ---------------------------------------------------------------------------
export function buildConstellation(
  mod: BaseModulationId,
  gray: boolean
): ConstellationPoint[] {
  const raw: { bitValue: number; i: number; q: number }[] = [];

  if (mod === 'BPSK') {
    raw.push({ bitValue: 0, i: -1, q: 0 });
    raw.push({ bitValue: 1, i: 1, q: 0 });
  } else if (mod === 'QPSK') {
    const s = 1 / Math.SQRT2;
    // Counterclockwise starting from quadrant I
    const coords: [number, number][] = [
      [s, s],
      [-s, s],
      [-s, -s],
      [s, -s],
    ];
    const map = gray ? GRAY_2 : NAT_2;
    for (let idx = 0; idx < 4; idx++) {
      raw.push({ bitValue: map[idx], i: coords[idx][0], q: coords[idx][1] });
    }
  } else if (mod === '4PAM') {
    const norm = 1 / Math.sqrt(5);
    const levels = [-3, -1, 1, 3];
    const map = gray ? GRAY_2 : NAT_2;
    for (let idx = 0; idx < 4; idx++) {
      raw.push({ bitValue: map[idx], i: levels[idx] * norm, q: 0 });
    }
  } else if (mod === '8PSK') {
    const map = gray ? GRAY_3 : NAT_3;
    for (let idx = 0; idx < 8; idx++) {
      const angle = (2 * Math.PI * idx) / 8;
      raw.push({
        bitValue: map[idx],
        i: Math.cos(angle),
        q: Math.sin(angle),
      });
    }
  } else if (mod === '16QAM') {
    const norm = 1 / Math.sqrt(10);
    const levels = [-3, -1, 1, 3];
    const map = gray ? GRAY_2 : NAT_2;
    for (let qi = 0; qi < 4; qi++) {
      for (let ii = 0; ii < 4; ii++) {
        const bitValue = (map[ii] << 2) | map[qi];
        raw.push({
          bitValue,
          i: levels[ii] * norm,
          q: levels[qi] * norm,
        });
      }
    }
  } else if (mod === '64QAM') {
    const norm = 1 / Math.sqrt(42);
    const levels = [-7, -5, -3, -1, 1, 3, 5, 7];
    const map = gray ? GRAY_3 : NAT_3;
    for (let qi = 0; qi < 8; qi++) {
      for (let ii = 0; ii < 8; ii++) {
        const bitValue = (map[ii] << 3) | map[qi];
        raw.push({
          bitValue,
          i: levels[ii] * norm,
          q: levels[qi] * norm,
        });
      }
    }
  }

  // Sort by bitValue for clean table display while indexing consistently
  raw.sort((a, b) => a.bitValue - b.bitValue);
  const k = MODULATION_SPECS[mod].k;
  const dMin = MODULATION_SPECS[mod].dMin;
  const tol = dMin * 1.08;

  return raw.map((pt, index) => {
    let nnCount = 0;
    let totalH = 0;
    for (let j = 0; j < raw.length; j++) {
      if (j === index) continue;
      const dist = Math.hypot(pt.i - raw[j].i, pt.q - raw[j].q);
      if (dist <= tol) {
        nnCount++;
        totalH += popcount(pt.bitValue ^ raw[j].bitValue);
      }
    }
    return {
      index,
      bits: toBitString(pt.bitValue, k),
      bitValue: pt.bitValue,
      i: pt.i,
      q: pt.q,
      nearestNeighbors: nnCount,
      avgNeighborHamming: nnCount > 0 ? totalH / nnCount : 0,
      energy: pt.i * pt.i + pt.q * pt.q,
    };
  });
}

export function averageSymbolEnergy(points: ConstellationPoint[]): number {
  if (points.length === 0) return 0;
  return points.reduce((acc, p) => acc + p.energy, 0) / points.length;
}

// ---------------------------------------------------------------------------
// Exact Theoretical BER / SER Functions
// ---------------------------------------------------------------------------

// Exact 1D PAM BER for sqrt(M)-PAM levels with half-spacing d/sigma
function exactPamAxisBer(
  axisLevelsCount: number,
  axisBits: number,
  dOverSigma: number,
  gray: boolean
): number {
  const map =
    axisLevelsCount === 2
      ? gray
        ? GRAY_1
        : NAT_1
      : axisLevelsCount === 4
      ? gray
        ? GRAY_2
        : NAT_2
      : gray
      ? GRAY_3
      : NAT_3;

  // Decision boundaries in normalized units of d: -(L-2), ..., -2, 0, 2, ..., (L-2)
  const bounds: number[] = [];
  for (let idx = 0; idx < axisLevelsCount - 1; idx++) {
    bounds.push(-axisLevelsCount + 2 + 2 * idx);
  }

  let totalBitErrorProb = 0;
  for (let tx = 0; tx < axisLevelsCount; tx++) {
    const mu = -axisLevelsCount + 1 + 2 * tx; // -3, -1, 1, 3 for L=4
    for (let rx = 0; rx < axisLevelsCount; rx++) {
      if (tx === rx) continue;
      const lower = rx === 0 ? -Infinity : (bounds[rx - 1] - mu) * dOverSigma;
      const upper =
        rx === axisLevelsCount - 1 ? Infinity : (bounds[rx] - mu) * dOverSigma;
      const pHigh = upper === Infinity ? 1 : normalCdf(upper);
      const pLow = lower === -Infinity ? 0 : normalCdf(lower);
      const prob = Math.max(0, pHigh - pLow);
      totalBitErrorProb += prob * popcount(map[tx] ^ map[rx]);
    }
  }
  return totalBitErrorProb / (axisLevelsCount * axisBits);
}

// Exact Craig's integral for M-PSK symbol error probability
function craigPskSer(M: number, esn0: number): number {
  const upper = Math.PI - Math.PI / M;
  const sin2 = Math.sin(Math.PI / M) ** 2;
  const n = 96; // even number for Simpson's rule
  const h = upper / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const theta = i * h;
    let f = 0;
    if (theta > 1e-12) {
      const s = Math.sin(theta);
      const exponent = -(esn0 * sin2) / (s * s);
      f = exponent < -700 ? 0 : Math.exp(exponent);
    }
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * f;
  }
  return Math.min(1, Math.max(0, (h / 3) * sum / Math.PI));
}

export function theoreticalSer(mod: BaseModulationId, ebn0Db: number): number {
  const ebn0 = Math.pow(10, ebn0Db / 10);
  if (mod === 'BPSK') {
    return Q(Math.sqrt(2 * ebn0));
  }
  if (mod === 'QPSK') {
    const p = Q(Math.sqrt(2 * ebn0));
    return Math.min(1, Math.max(0, 2 * p - p * p));
  }
  if (mod === '4PAM') {
    return Math.min(1, Math.max(0, 1.5 * Q(Math.sqrt(0.8 * ebn0))));
  }
  if (mod === '8PSK') {
    const esn0 = 3 * ebn0;
    return craigPskSer(8, esn0);
  }
  if (mod === '16QAM') {
    const pAxis = 1.5 * Q(Math.sqrt(0.8 * ebn0));
    return Math.min(1, Math.max(0, 1 - (1 - pAxis) * (1 - pAxis)));
  }
  // 64QAM
  const pAxis = (7 / 4) * Q(Math.sqrt(((3 * 6) / 63) * ebn0));
  return Math.min(1, Math.max(0, 1 - (1 - pAxis) * (1 - pAxis)));
}

// High-SNR nearest-neighbor Gray BER approximation (for hand-calculation comparison)
export function approxGrayBer(mod: BaseModulationId, ebn0Db: number): number {
  const ebn0 = Math.pow(10, ebn0Db / 10);
  if (mod === 'BPSK' || mod === 'QPSK') {
    return Q(Math.sqrt(2 * ebn0));
  }
  if (mod === '4PAM') {
    return 0.75 * Q(Math.sqrt(0.8 * ebn0));
  }
  if (mod === '8PSK') {
    // Classic textbook high-SNR approximation: (2/3) Q(sqrt(6*Eb/N0) * sin(pi/8))
    return (2 / 3) * Q(Math.sqrt(6 * ebn0) * Math.sin(Math.PI / 8));
  }
  if (mod === '16QAM') {
    return 0.75 * Q(Math.sqrt(0.8 * ebn0));
  }
  // 64QAM
  return (7 / 12) * Q(Math.sqrt((2 / 7) * ebn0));
}

export function theoreticalBer(
  mod: BaseModulationId,
  ebn0Db: number,
  gray = true
): number {
  const ebn0 = Math.pow(10, ebn0Db / 10);

  if (mod === 'BPSK') {
    return Q(Math.sqrt(2 * ebn0));
  }
  if (mod === 'QPSK') {
    const p = Q(Math.sqrt(2 * ebn0));
    if (gray) return p;
    // Natural CCW mapping: 00(+1,+1), 01(-1,+1), 10(-1,-1), 11(+1,-1)
    // Adjacent error (1 bit flip on 00->01, 2 bit flips on 00->11), diagonal (1 bit flip on 00->10)
    // Average bits flipped per symbol: (1 + 2)/2 * 2p(1-p) + 1*p^2 ... let's compute exact over all 4 symbols!
    // Actually for all 4 tx symbols:
    //  00->01 (H=1), 00->11 (H=2), 00->10 (H=1) -> 3p(1-p) + p^2 = 3p - 2p^2
    //  01->00 (H=1), 01->10 (H=2), 01->11 (H=1) -> 3p - 2p^2
    //  10->11 (H=1), 10->01 (H=2), 10->00 (H=1) -> 3p - 2p^2
    //  11->10 (H=1), 11->00 (H=2), 11->01 (H=1) -> 3p - 2p^2
    // Divided by k=2:
    return Math.min(0.5, Math.max(0, 1.5 * p - p * p));
  }
  if (mod === '4PAM') {
    // d = 1/sqrt(5), sigma = sqrt(N0/2) = sqrt(1/(4*ebn0)) -> d/sigma = sqrt(4*ebn0/5) = sqrt(0.8*ebn0)
    return exactPamAxisBer(4, 2, Math.sqrt(0.8 * ebn0), gray);
  }
  if (mod === '8PSK') {
    const ser = craigPskSer(8, 3 * ebn0);
    if (gray) {
      return Math.min(0.5, ser / 3);
    }
    // Natural 8-PSK average Hamming distance between adjacent symbols:
    // pairs: (0,1)=1, (1,2)=2, (2,3)=1, (3,4)=3, (4,5)=1, (5,6)=2, (6,7)=1, (7,0)=3 -> avg = 14/8 = 1.75
    return Math.min(0.5, (ser * 1.75) / 3);
  }
  if (mod === '16QAM') {
    // Independent 4-PAM on I and Q: d = 1/sqrt(10), sigma = sqrt(1/(8*ebn0)) -> d/sigma = sqrt(0.8*ebn0)
    return exactPamAxisBer(4, 2, Math.sqrt(0.8 * ebn0), gray);
  }
  // 64QAM: independent 8-PAM on I and Q: d = 1/sqrt(42), sigma = sqrt(1/(12*ebn0)) -> d/sigma = sqrt((12/42)*ebn0)
  return exactPamAxisBer(8, 3, Math.sqrt((12 / 42) * ebn0), gray);
}

// Adaptive Modulation selector: pick highest spectral efficiency meeting targetBer
export function selectAdaptiveScheme(
  ebn0Db: number,
  targetBer: number,
  gray = true
): BaseModulationId {
  for (let i = ADAPTIVE_LADDER.length - 1; i >= 0; i--) {
    const candidate = ADAPTIVE_LADDER[i];
    if (theoreticalBer(candidate, ebn0Db, gray) <= targetBer) {
      return candidate;
    }
  }
  return 'BPSK';
}

// Binary search for required Eb/N0 (dB) to reach target BER
export function requiredEbn0Db(
  mod: BaseModulationId,
  targetBer: number,
  gray = true
): number {
  let lo = -4.0;
  let hi = 30.0;
  for (let iter = 0; iter < 48; iter++) {
    const mid = 0.5 * (lo + hi);
    const ber = theoreticalBer(mod, mid, gray);
    if (ber > targetBer) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

// ---------------------------------------------------------------------------
// Statistical Confidence Intervals
// ---------------------------------------------------------------------------
export function wilsonInterval(errors: number, trials: number): [number, number] {
  if (trials <= 0) return [0, 1];
  const z = 1.95996398454; // 95% two-sided
  const p = errors / trials;
  const z2 = z * z;
  const denom = 1 + z2 / trials;
  const center = (p + z2 / (2 * trials)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * trials)) / trials)) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export function oneSidedUpper95(trials: number): number {
  if (trials <= 0) return 1;
  return 1 - Math.pow(0.05, 1 / trials);
}

// ---------------------------------------------------------------------------
// Fast Gaussian PRNG (Box-Muller with optional deterministic Mulberry32 seed)
// ---------------------------------------------------------------------------
export class FastRng {
  private hasSpare = false;
  private spare = 0;
  private seeded: boolean;
  private state: number;

  constructor(seed?: number) {
    if (seed !== undefined && Number.isFinite(seed)) {
      this.seeded = true;
      this.state = seed >>> 0;
    } else {
      this.seeded = false;
      this.state = 0;
    }
  }

  uniform(): number {
    if (!this.seeded) return Math.random();
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  gaussian(): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return this.spare;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = this.uniform();
    v = this.uniform();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    this.spare = mag * Math.sin(2.0 * Math.PI * v);
    this.hasSpare = true;
    return mag * Math.cos(2.0 * Math.PI * v);
  }
}

// ---------------------------------------------------------------------------
// Real Monte Carlo Simulation Kernel
// ---------------------------------------------------------------------------
export function runMonteCarloPoint(params: {
  modulation: ModulationId;
  ebn0Db: number;
  numBits: number;
  gray: boolean;
  targetBer: number;
  maxScatter?: number;
  seed?: number;
}): SingleRunResult {
  const t0 = performance.now();
  const { modulation, ebn0Db, numBits, gray, targetBer, maxScatter = 1600, seed } = params;

  const activeScheme: BaseModulationId =
    modulation === 'ADAPTIVE'
      ? selectAdaptiveScheme(ebn0Db, targetBer, gray)
      : modulation;

  const spec = MODULATION_SPECS[activeScheme];
  const { M, k, is1D } = spec;
  const constellation = buildConstellation(activeScheme, gray);

  // Pre-unpack coordinates and bit values into typed arrays for blazing speed
  const ci = new Float64Array(M);
  const cq = new Float64Array(M);
  const cBits = new Int32Array(M);
  for (let m = 0; m < M; m++) {
    ci[m] = constellation[m].i;
    cq[m] = constellation[m].q;
    cBits[m] = constellation[m].bitValue;
  }

  const numSymbols = Math.max(1, Math.floor(numBits / k));
  const simulatedBits = numSymbols * k;
  const ebn0Lin = Math.pow(10, ebn0Db / 10);
  const esn0Lin = k * ebn0Lin;
  const esn0Db = 10 * Math.log10(esn0Lin);
  const n0 = 1 / esn0Lin; // Unit average energy Es = 1
  const sigma = Math.sqrt(n0 / 2); // Noise std dev per real dimension (I and Q)

  const rng = new FastRng(seed);
  let bitErrors = 0;
  let symbolErrors = 0;
  let evmSqSum = 0;
  const scatter: ScatterSample[] = [];
  const scatterStride = Math.max(1, Math.floor(numSymbols / maxScatter));

  for (let s = 0; s < numSymbols; s++) {
    // 1. Random bit generation -> symbol index
    const txIdx = Math.floor(rng.uniform() * M);
    const txI = ci[txIdx];
    const txQ = cq[txIdx];

    // 2. AWGN noise addition
    const nI = rng.gaussian() * sigma;
    const nQ = rng.gaussian() * sigma;
    const rxI = txI + nI;
    const rxQ = txQ + nQ;

    // 3. Minimum Euclidean distance symbol detection
    // For 1D baseband schemes (BPSK, 4-PAM), detection projects onto the real axis I
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let m = 0; m < M; m++) {
      const di = rxI - ci[m];
      const dq = is1D ? 0 : rxQ - cq[m];
      const dSq = di * di + dq * dq;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = m;
      }
    }

    // 4. SER & BER counting
    const isErr = bestIdx !== txIdx;
    let bErr = 0;
    if (isErr) {
      symbolErrors++;
      bErr = popcount(cBits[txIdx] ^ cBits[bestIdx]);
      bitErrors += bErr;
    }

    evmSqSum += is1D ? nI * nI : nI * nI + nQ * nQ;

    if (scatter.length < maxScatter && s % scatterStride === 0) {
      scatter.push({
        txI,
        txQ,
        rxI,
        rxQ: is1D ? nQ * 0.65 : rxQ, // Show subtle orthogonal noise visually for 1D schemes
        txIndex: txIdx,
        rxIndex: bestIdx,
        isSymbolError: isErr,
        bitErrors: bErr,
      });
    }
  }

  const ber = bitErrors / simulatedBits;
  const ser = symbolErrors / numSymbols;
  const [berCiLow, berCiHigh] = wilsonInterval(bitErrors, simulatedBits);
  const [serCiLow, serCiHigh] = wilsonInterval(symbolErrors, numSymbols);
  const tBer = theoreticalBer(activeScheme, ebn0Db, gray);
  const tSer = theoreticalSer(activeScheme, ebn0Db);
  const aBer = approxGrayBer(activeScheme, ebn0Db);
  const evmRmsPercent = Math.sqrt(evmSqSum / numSymbols) * 100;

  return {
    modulation,
    activeScheme,
    gray,
    ebn0Db,
    esn0Db,
    n0,
    sigma,
    requestedBits: numBits,
    simulatedBits,
    simulatedSymbols: numSymbols,
    bitErrors,
    symbolErrors,
    ber,
    ser,
    berCiLow,
    berCiHigh,
    serCiLow,
    serCiHigh,
    zeroErrorUpperBound95: oneSidedUpper95(simulatedBits),
    theoryBer: tBer,
    theorySer: tSer,
    approxGrayBer: aBer,
    theoryBerIsExact: spec.berFormulaType === 'exact',
    theorySerIsExact: spec.serFormulaType === 'exact',
    evmRmsPercent,
    durationMs: performance.now() - t0,
    scatter,
  };
}

// Asynchronous chunked runner so large bit runs show a smooth progress bar without locking the UI
export async function runMonteCarloSweep(params: {
  modulation: ModulationId;
  ebn0Values: number[];
  bitsPerPoint: number;
  gray: boolean;
  targetBer: number;
  seed?: number;
  onProgress: (fraction: number, currentDb: number) => void;
  signal?: AbortSignal;
}): Promise<SweepPoint[]> {
  const { modulation, ebn0Values, bitsPerPoint, gray, targetBer, seed, onProgress, signal } =
    params;
  const results: SweepPoint[] = [];

  for (let i = 0; i < ebn0Values.length; i++) {
    if (signal?.aborted) break;
    const db = ebn0Values[i];
    onProgress(i / ebn0Values.length, db);

    // Yield to browser paint loop for real progress bar updates
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (signal?.aborted) break;

    const ptSeed = seed !== undefined ? seed + i * 9973 : undefined;
    const res = runMonteCarloPoint({
      modulation,
      ebn0Db: db,
      numBits: bitsPerPoint,
      gray,
      targetBer,
      maxScatter: 0,
      seed: ptSeed,
    });

    results.push({
      ebn0Db: db,
      activeScheme: res.activeScheme,
      simulatedBits: res.simulatedBits,
      simulatedSymbols: res.simulatedSymbols,
      bitErrors: res.bitErrors,
      symbolErrors: res.symbolErrors,
      ber: res.ber,
      ser: res.ser,
      berCiLow: res.berCiLow,
      berCiHigh: res.berCiHigh,
      theoryBer: res.theoryBer,
      theorySer: res.theorySer,
      theoryNonGrayBer: theoreticalBer(res.activeScheme, db, false),
      effectiveK: MODULATION_SPECS[res.activeScheme].k,
    });
  }

  onProgress(1, ebn0Values[ebn0Values.length - 1] ?? 0);
  return results;
}

// ---------------------------------------------------------------------------
// Bandwidth, Spectral Efficiency & Spectrum Cost Calculations (Idealized RRC Model)
// ---------------------------------------------------------------------------
export interface LinkMetrics {
  k: number;
  rbBps: number;
  rsSymPerSec: number;
  alpha: number;
  bandwidthHz: number;
  bandwidthKhz: number;
  spectralEfficiency: number; // eta = Rb / B = k / (1 + alpha)
  monthlyCostEtb: number;
  annualCostEtb: number;
  costPerMbpsYearEtb: number;
}

export function computeLinkMetrics(
  mod: BaseModulationId,
  rbBps: number,
  alpha: number,
  tariffEtbPerKhzMonth: number
): LinkMetrics {
  const k = MODULATION_SPECS[mod].k;
  const rsSymPerSec = rbBps / k;
  const bandwidthHz = (1 + alpha) * rsSymPerSec;
  const bandwidthKhz = bandwidthHz / 1000;
  const spectralEfficiency = rbBps / bandwidthHz;
  const monthlyCostEtb = bandwidthKhz * tariffEtbPerKhzMonth;
  const annualCostEtb = monthlyCostEtb * 12;
  const mbps = rbBps / 1e6;
  const costPerMbpsYearEtb = mbps > 0 ? annualCostEtb / mbps : 0;

  return {
    k,
    rbBps,
    rsSymPerSec,
    alpha,
    bandwidthHz,
    bandwidthKhz,
    spectralEfficiency,
    monthlyCostEtb,
    annualCostEtb,
    costPerMbpsYearEtb,
  };
}

// Raised-cosine frequency response |H(f)| normalized to symbol period T = 1/Rs
export function raisedCosineMagnitude(fOverRs: number, alpha: number): number {
  const af = Math.abs(fOverRs);
  if (alpha <= 1e-6) {
    return af <= 0.5 ? 1 : 0;
  }
  const flatEdge = (1 - alpha) / 2;
  const outerEdge = (1 + alpha) / 2;
  if (af <= flatEdge) return 1;
  if (af <= outerEdge) {
    return 0.5 * (1 + Math.cos((Math.PI / alpha) * (af - flatEdge)));
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Formatting Helpers
// ---------------------------------------------------------------------------
export function formatSci(val: number, digits = 2): string {
  if (val === 0) return '0';
  if (val >= 0.01) return val.toFixed(4);
  return val.toExponential(digits);
}

export function formatFreq(hz: number): string {
  if (hz >= 1e6) return `${(hz / 1e6).toFixed(3)} MHz`;
  if (hz >= 1e3) return `${(hz / 1e3).toFixed(2)} kHz`;
  return `${hz.toFixed(1)} Hz`;
}

export function formatRate(bps: number): string {
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(2)} Mb/s`;
  if (bps >= 1e3) return `${(bps / 1e3).toFixed(1)} kb/s`;
  return `${bps.toFixed(0)} b/s`;
}

export function formatEtb(val: number): string {
  if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M ETB`;
  return `${Math.round(val).toLocaleString('en-US')} ETB`;
}
