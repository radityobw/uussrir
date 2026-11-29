// Pure TypeScript ISO/IEC 18004 QR Code encoder (Byte mode, EC Level L, Versions 1-8)

interface QrVersionSpec {
  version: number;
  size: number;
  maxBytes: number;
  dataPerBlock: number;
  ecPerBlock: number;
  blocks: number;
  alignments: number[];
}

const QR_VERSIONS_L: QrVersionSpec[] = [
  { version: 1, size: 21, maxBytes: 17, dataPerBlock: 19, ecPerBlock: 7, blocks: 1, alignments: [] },
  { version: 2, size: 25, maxBytes: 32, dataPerBlock: 34, ecPerBlock: 10, blocks: 1, alignments: [6, 18] },
  { version: 3, size: 29, maxBytes: 53, dataPerBlock: 55, ecPerBlock: 15, blocks: 1, alignments: [6, 22] },
  { version: 4, size: 33, maxBytes: 78, dataPerBlock: 80, ecPerBlock: 20, blocks: 1, alignments: [6, 26] },
  { version: 5, size: 37, maxBytes: 106, dataPerBlock: 108, ecPerBlock: 26, blocks: 1, alignments: [6, 30] },
  { version: 6, size: 41, maxBytes: 134, dataPerBlock: 68, ecPerBlock: 18, blocks: 2, alignments: [6, 34] },
  { version: 7, size: 45, maxBytes: 154, dataPerBlock: 78, ecPerBlock: 20, blocks: 2, alignments: [6, 22, 38] },
  { version: 8, size: 49, maxBytes: 192, dataPerBlock: 97, ecPerBlock: 24, blocks: 2, alignments: [6, 24, 42] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function computeRsRemainder(data: number[], ecCount: number): number[] {
  const gen = buildRsGenerator(ecCount);
  const res = [...data, ...new Array<number>(ecCount).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

function bchFormatBits(data5: number): number {
  let rem = data5 << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data5 << 10) | rem) ^ 0x5412;
}

function bchVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

export function generateQrMatrix(text: string): boolean[][] {
  const encoded = new TextEncoder().encode(text);
  const spec =
    QR_VERSIONS_L.find((v) => encoded.length <= v.maxBytes) ?? QR_VERSIONS_L[QR_VERSIONS_L.length - 1];
  const bytes = encoded.slice(0, spec.maxBytes);
  const totalDataCw = spec.dataPerBlock * spec.blocks;

  // Build bit stream: Mode (0100), Byte count (8 bits for V1-9), Payload, Terminator & Padding
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
  const maxDataBits = totalDataCw * 8;
  const termLen = Math.min(4, maxDataBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let b = 0; b < 8; b++) cw = (cw << 1) | bits[i + b];
    dataCw.push(cw);
  }
  let padToggle = true;
  while (dataCw.length < totalDataCw) {
    dataCw.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  // Split into RS blocks & interleave
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataCw.slice(b * spec.dataPerBlock, (b + 1) * spec.dataPerBlock);
    dataBlocks.push(slice);
    ecBlocks.push(computeRsRemainder(slice, spec.ecPerBlock));
  }

  const finalCodewords: number[] = [];
  for (let i = 0; i < spec.dataPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCodewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCodewords.push(ecBlocks[b][i]);
  }

  const size = spec.size;
  const matrix: Array<Array<boolean | null>> = Array.from({ length: size }, () =>
    Array<boolean | null>(size).fill(null)
  );
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFixed = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    matrix[r][c] = dark;
    reserved[r][c] = true;
  };

  const placeFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inBox &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, dark);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  for (const ar of spec.alignments) {
    for (const ac of spec.alignments) {
      if ((ar <= 8 && ac <= 8) || (ar <= 8 && ac >= size - 8) || (ar >= size - 8 && ac <= 8)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setFixed(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Timing patterns & dark module
  for (let i = 8; i < size - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }
  setFixed(4 * spec.version + 9, 8, true);

  // Reserve format info strips
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }

  // Version info for V7+
  if (spec.version >= 7) {
    const vBits = bchVersionBits(spec.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFixed(r, c, dark);
      setFixed(c, r, dark);
    }
  }

  // Place data bits zig-zag + Mask 0: (r + c) % 2 === 0
  const bitStream: number[] = [];
  for (const cw of finalCodewords) {
    for (let b = 7; b >= 0; b--) bitStream.push((cw >> b) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = col - offset;
        if (reserved[r][c]) continue;
        const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        const masked = ((r + c) % 2 === 0) ? (bit ^ 1) : bit;
        matrix[r][c] = masked === 1;
      }
    }
    upward = !upward;
  }

  // Format info: EC Level L (01) + Mask 0 (000) -> data5 = 0b01000
  const fmt = bchFormatBits(0b01000);
  for (let i = 0; i < 15; i++) {
    const dark = ((fmt >> i) & 1) === 1;
    if (i < 6) matrix[i][8] = dark;
    else if (i < 8) matrix[i + 1][8] = dark;
    else matrix[size - 15 + i][8] = dark;

    if (i < 8) matrix[8][size - 1 - i] = dark;
    else if (i === 8) matrix[8][7] = dark;
    else matrix[8][14 - i] = dark;
  }

  return matrix.map((row) => row.map((cell) => Boolean(cell)));
}
