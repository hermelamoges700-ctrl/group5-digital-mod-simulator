import type { BaseModulationId } from './modulation';

export interface ChallengeScenario {
  id: string;
  title: string;
  subtitle: string;
  recommended: BaseModulationId;
  acceptableAlternatives: BaseModulationId[];
  operatingEbn0Db: number;
  rbBps: number;
  alpha: number;
  targetBer: number;
  constraints: string[];
  defenseSummary: string;
  tradeoffNote: string;
  assumptions: string[];
}

export const CHALLENGE_SCENARIOS: ChallengeScenario[] = [
  {
    id: 'rural',
    title: 'Low-SNR Rural Link',
    subtitle: 'Long-range village backhaul, power-limited solar tower',
    recommended: 'BPSK',
    acceptableAlternatives: ['QPSK'],
    operatingEbn0Db: 4.5,
    rbBps: 240_000,
    alpha: 0.25,
    targetBer: 1e-3,
    constraints: [
      'Severe path loss keeps received Eb/N0 low (around 4–7 dB).',
      'Solar-powered transceiver favors minimal PA backoff and low RF energy.',
      'Rural spectrum congestion is lower than dense urban cells.',
    ],
    defenseSummary:
      'BPSK maximizes Euclidean spacing relative to symbol energy (d_min = 2.00) and requires the lowest SNR per bit for any uncoded target BER (6.79 dB for 10⁻³; QPSK matches it per bit because I and Q are orthogonal). If spectrum is scarce at the same Eb/N0 ≥ 6.8 dB, QPSK halves the bandwidth cost while keeping the same theoretical BER per bit—though BPSK remains simplest with the lowest phase-noise sensitivity and single-rail coherent demodulator.',
    tradeoffNote:
      'At Eb/N0 = 4.5 dB, BPSK yields BER ≈ 8.8×10⁻³ while 16-QAM collapses to BER ≈ 5.0×10⁻² (unusable). Bandwidth is 300 kHz at 240 kb/s (α = 0.25), trading higher spectrum cost per bit for link reliability.',
    assumptions: [
      'AWGN-only channel (no multipath fading, rain attenuation, or shadowing margin).',
      'Uncoded transmission (no FEC such as LDPC/Turbo/convolutional coding).',
      'Ideal carrier/symbol synchronization and RRC matched filtering.',
    ],
  },
  {
    id: 'campus',
    title: 'Congested Campus Wi-Fi Link',
    subtitle: 'Dense lecture hall sharing limited unlicensed spectrum',
    recommended: '16QAM',
    acceptableAlternatives: ['8PSK', 'QPSK'],
    operatingEbn0Db: 13.5,
    rbBps: 2_000_000,
    alpha: 0.25,
    targetBer: 1e-4,
    constraints: [
      'Moderate indoor SNR (~12–15 dB) with heavy bandwidth contention.',
      'High user density rewards spectral efficiency (η = Rb / B).',
      'Device transceivers already support quadrature modulation and linear PAs.',
    ],
    defenseSummary:
      '16-QAM cuts occupied bandwidth by 75% versus BPSK (625 kHz vs. 2.50 MHz at 2 Mb/s, α = 0.25) and raises spectral efficiency to 3.20 b/s/Hz. To reach BER = 10⁻⁴ it requires ≈12.2 dB Eb/N0 — achievable indoors with ~3.8 dB power penalty over QPSK, delivering double QPSK’s throughput in the same channel and lowering illustrative spectrum cost per Mb/s by 50%.',
    tradeoffNote:
      '8-PSK stays on a constant-amplitude circle (better PA efficiency) but needs ≈11.7 dB for BER = 10⁻⁴ — nearly as much Eb/N0 as 16-QAM (12.2 dB) while only offering 2.40 b/s/Hz instead of 3.20 b/s/Hz. In practice, Wi-Fi pairs 16-QAM with adaptive fallback to QPSK when SNR drops.',
    assumptions: [
      'Co-channel interference and CSMA/CA contention are modeled only conceptually, not simulated.',
      'Illustrative tariff assumes proportional cost per kHz; unlicensed bands have indirect congestion cost instead of license fees.',
      'Idealized AWGN without multipath frequency selectivity (real Wi-Fi uses OFDM).',
    ],
  },
  {
    id: 'short-range',
    title: 'High-Throughput Short-Range Link',
    subtitle: 'Line-of-sight indoor or roof-to-roof bridge with high SNR',
    recommended: '64QAM',
    acceptableAlternatives: ['16QAM'],
    operatingEbn0Db: 18.0,
    rbBps: 2_000_000,
    alpha: 0.25,
    targetBer: 1e-5,
    constraints: [
      'Very short path provides ample Eb/N0 (≥ 18 dB).',
      'Bandwidth is strictly capped; maximum Mb/s per MHz is critical.',
      'Short range tolerates higher PA backoff and tighter hardware EVM.',
    ],
    defenseSummary:
      '64-QAM packs 6 bits/symbol (η = 4.80 b/s/Hz at α = 0.25), cutting occupied bandwidth to 416.7 kHz for 2 Mb/s — a 6× reduction vs. BPSK and 33% tighter than 16-QAM. At BER = 10⁻⁵ it needs ≈17.8 dB Eb/N0 (~8.2 dB more than QPSK), which a short line-of-sight link can comfortably supply while minimizing illustrative annual spectrum cost.',
    tradeoffNote:
      'If phase noise, low-cost PA nonlinearity, or Doppler degrades effective EVM, 64-QAM fails steeply — making 16-QAM the safer fallback with ~4.4 dB less SNR required at BER = 10⁻⁵ and ~2.5 dB lower PA backoff.',
    assumptions: [
      'AWGN channel only; real microwave/mmWave bridges suffer phase noise and thermal drift.',
      'No FEC or predistortion modeled (modern links combine 64-QAM+ with strong LDPC coding).',
      'Idealized excess-bandwidth B = (1 + α)·Rs excludes regulatory channel masks and guard bands.',
    ],
  },
];
