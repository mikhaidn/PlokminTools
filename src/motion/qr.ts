/**
 * A small QR encoder for pairing links: byte mode, error correction level L, versions 1 to 6
 * (up to 134 bytes). Returns rows of modules, true = dark, without the quiet zone.
 */

/** Per version: data codewords per block, error correction codewords per block, blocks. */
const VERSIONS = [
  [19, 7, 1],
  [34, 10, 1],
  [55, 15, 1],
  [80, 20, 1],
  [108, 26, 1],
  [68, 18, 2],
] as const;

// ---------- Reed-Solomon over GF(256), polynomial 0x11d ----------
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = x & 0x80 ? (x << 1) ^ 0x11d : x << 1;
}
const gmul = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function errorCorrection(data: number[], count: number): number[] {
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((g, j) => {
      next[j]! ^= g;
      next[j + 1]! ^= gmul(g, EXP[i]!);
    });
    gen = next;
  }
  const rem = [...data, ...new Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rem[i]!;
    gen.forEach((g, j) => (rem[i + j]! ^= gmul(g, lead)));
  }
  return rem.slice(data.length);
}

function codewords(bytes: Uint8Array): { version: number; words: number[] } {
  const index = VERSIONS.findIndex(([data, , blocks]) => bytes.length + 2 <= data * blocks);
  if (index < 0) throw new Error(`Link is too long for a QR code (${bytes.length} bytes)`);
  const [perBlock, ec, blocks] = VERSIONS[index]!;

  // Mode 0100, 8-bit length, the bytes, then a 4-bit terminator: everything is off by a nibble.
  const nibbles = [4, bytes.length >> 4, bytes.length & 15];
  for (const b of bytes) nibbles.push(b >> 4, b & 15);
  nibbles.push(0);
  const data: number[] = [];
  for (let i = 0; i < nibbles.length; i += 2) data.push((nibbles[i]! << 4) | nibbles[i + 1]!);
  for (let pad = 0xec; data.length < perBlock * blocks; pad ^= 0xec ^ 0x11) data.push(pad);

  const dataBlocks = Array.from({ length: blocks }, (_, b) => data.slice(b * perBlock, (b + 1) * perBlock));
  const ecBlocks = dataBlocks.map((d) => errorCorrection(d, ec));
  const interleave = (list: number[][]) => list[0]!.flatMap((_, i) => list.map((block) => block[i]!));
  return { version: index + 1, words: [...interleave(dataBlocks), ...interleave(ecBlocks)] };
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function formatBits(mask: number): number {
  const data = (0b01 << 3) | mask; // 01 = level L
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

export function qrMatrix(text: string): boolean[][] {
  const { version, words } = codewords(new TextEncoder().encode(text));
  const size = 17 + 4 * version;
  const dark = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, on: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    dark[y]![x] = on;
    fixed[y]![x] = true;
  };

  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  if (version > 1) {
    const c = size - 7;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const drawFormat = (mask: number) => {
    const bits = formatBits(mask);
    const bit = (i: number) => ((bits >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0); // reserves the area

  // Zigzag upwards and downwards in two-module columns, skipping the timing column.
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
      for (const x of [right, right - 1]) {
        if (fixed[y]![x] || i >= words.length * 8) continue;
        dark[y]![x] = ((words[i >> 3]! >> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }

  let best: { mask: number; score: number } = { mask: 0, score: Infinity };
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y]![x] && MASKS[mask]!(x, y)) dark[y]![x] = !dark[y]![x];
  };
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormat(mask);
    const score = penalty(dark);
    if (score < best.score) best = { mask, score };
    applyMask(mask); // undo
  }
  applyMask(best.mask);
  drawFormat(best.mask);
  return dark;
}

/** The standard's four rules for how hard a pattern is to scan. */
function penalty(m: boolean[][]): number {
  const size = m.length;
  let score = 0;
  let total = 0;
  const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]!))];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    const s = line.map((d) => (d ? '1' : '0')).join('');
    for (let i = 0; i + 11 <= size; i++) {
      const part = s.slice(i, i + 11);
      if (part === '10111010000' || part === '00001011101') score += 40;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y]![x]) total++;
      if (x + 1 < size && y + 1 < size && m[y]![x] === m[y]![x + 1] && m[y]![x] === m[y + 1]![x] && m[y]![x] === m[y + 1]![x + 1]) score += 3;
    }
  }
  return score + Math.floor(Math.abs((total * 100) / (size * size) - 50) / 5) * 10;
}

/** Paints a link's code on a canvas, with the quiet border scanners need. */
export function drawQr(canvas: HTMLCanvasElement, link: string): void {
  const rows = qrMatrix(link);
  const quiet = 4;
  const size = rows.length + quiet * 2;
  const module = 8;
  canvas.width = canvas.height = size * module;
  const ctx = canvas.getContext('2d')!;
  // Always black on white: many phone cameras can't read inverted codes.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  rows.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect((x + quiet) * module, (y + quiet) * module, module, module)));
}
