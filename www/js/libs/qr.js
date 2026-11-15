/**
 * Nandi Traders - Standalone Offline QR Code Generator
 * Pure JavaScript, zero dependencies, outputs clean SVG.
 * Supports Byte mode (Versions 1-10, Error Correction Levels L, M, Q, H).
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_EXP[i + 255] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 0x11d;
  }
})();

function gfMul(x, y) {
  if (x === 0 || y === 0) return 0;
  return GF_EXP[GF_LOG[x] + GF_LOG[y]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const factor = [1, GF_EXP[i]];
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], factor[0]);
      next[j + 1] ^= gfMul(poly[j], factor[1]);
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

const EC_SPECS = {
  1: { L: [7, 1, 19], M: [10, 1, 16], Q: [13, 1, 13], H: [17, 1, 9] },
  2: { L: [10, 1, 34], M: [16, 1, 28], Q: [22, 1, 22], H: [28, 1, 16] },
  3: { L: [15, 1, 55], M: [26, 1, 44], Q: [18, 2, 17], H: [22, 2, 13] },
  4: { L: [20, 1, 80], M: [18, 2, 32], Q: [26, 2, 24], H: [16, 4, 9] },
  5: { L: [26, 1, 108], M: [24, 2, 43], Q: [18, 2, 15, 2, 16], H: [22, 2, 11, 2, 12] },
  6: { L: [18, 2, 68], M: [16, 4, 27], Q: [24, 4, 19], H: [28, 4, 15] },
  7: { L: [20, 2, 78], M: [18, 4, 31], Q: [18, 2, 14, 4, 15], H: [26, 4, 13, 1, 14] },
  8: { L: [24, 2, 97], M: [22, 2, 38, 2, 39], Q: [22, 4, 18, 2, 19], H: [26, 4, 14, 2, 15] },
  9: { L: [30, 2, 116], M: [22, 3, 36, 2, 37], Q: [20, 4, 16, 4, 17], H: [24, 4, 12, 4, 13] },
  10: { L: [18, 2, 68, 2, 69], M: [26, 4, 43, 1, 44], Q: [24, 6, 19, 2, 20], H: [28, 6, 15, 2, 16] }
};

const ALIGNMENT_PATTERN_POS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

const FORMAT_INFO = {
  L: [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976],
  M: [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0],
  Q: [0x355f, 0x3068, 0x3f31, 0x3a06, 0x24b4, 0x2183, 0x2eda, 0x2bed],
  H: [0x1689, 0x13be, 0x1ce7, 0x19d0, 0x0762, 0x0255, 0x0d0c, 0x083b]
};

/**
 * Generate a standalone, scalable inline SVG string for the given text
 */
export function generateQRCodeSVG(text, { level = 'M', cellSize = 5, margin = 3 } = {}) {
  const enc = new TextEncoder();
  const dataBytes = enc.encode(text);
  const dataLen = dataBytes.length;

  let version = 0;
  let ecSpec = null;
  for (let v = 1; v <= 10; v++) {
    const spec = EC_SPECS[v][level];
    let maxCap = spec[1] * spec[2];
    if (spec[3]) maxCap += spec[3] * spec[4];
    if (dataLen + 2 <= maxCap) {
      version = v;
      ecSpec = spec;
      break;
    }
  }

  if (!version) {
    throw new Error('Data payload exceeds QR Code capacity');
  }

  const bitStream = [];
  function putBits(val, len) {
    for (let i = len - 1; i >= 0; i--) {
      bitStream.push((val >> i) & 1);
    }
  }

  putBits(4, 4); // Byte mode (0100)
  putBits(dataLen, 8); // 8-bit length
  for (let i = 0; i < dataLen; i++) {
    putBits(dataBytes[i], 8);
  }

  let totalDataCodewords = ecSpec[1] * ecSpec[2];
  if (ecSpec[3]) totalDataCodewords += ecSpec[3] * ecSpec[4];
  const totalDataBits = totalDataCodewords * 8;

  const termLen = Math.min(4, totalDataBits - bitStream.length);
  putBits(0, termLen);

  while (bitStream.length % 8 !== 0) {
    bitStream.push(0);
  }

  const padBytes = [0xec, 0x11];
  let pIdx = 0;
  while (bitStream.length < totalDataBits) {
    putBits(padBytes[pIdx % 2], 8);
    pIdx++;
  }

  const dataCodewords = new Uint8Array(totalDataCodewords);
  for (let i = 0; i < totalDataCodewords; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bitStream[i * 8 + j];
    }
    dataCodewords[i] = b;
  }

  const ecCount = ecSpec[0];
  const b1Count = ecSpec[1];
  const b1DataLen = ecSpec[2];
  const b2Count = ecSpec[3] || 0;
  const b2DataLen = ecSpec[4] || 0;

  const dataBlocks = [];
  const ecBlocks = [];

  let offset = 0;
  for (let i = 0; i < b1Count; i++) {
    const chunk = dataCodewords.subarray(offset, offset + b1DataLen);
    dataBlocks.push(chunk);
    ecBlocks.push(rsCompute(chunk, ecCount));
    offset += b1DataLen;
  }
  for (let i = 0; i < b2Count; i++) {
    const chunk = dataCodewords.subarray(offset, offset + b2DataLen);
    dataBlocks.push(chunk);
    ecBlocks.push(rsCompute(chunk, ecCount));
    offset += b2DataLen;
  }

  const interleaved = [];
  const maxDataLen = Math.max(b1DataLen, b2DataLen);
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) {
        interleaved.push(dataBlocks[b][i]);
      }
    }
  }

  for (let i = 0; i < ecCount; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      interleaved.push(ecBlocks[b][i]);
    }
  }

  const size = version * 4 + 17;
  const matrix = Array.from({ length: size }, () => new Array(size).fill(null));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

  function setFinder(r, c) {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const row = r + y;
        const col = c + x;
        if (row >= 0 && row < size && col >= 0 && col < size) {
          isFunction[row][col] = true;
          if (y >= 0 && y <= 6 && (x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4))) {
            matrix[row][col] = 1;
          } else {
            matrix[row][col] = 0;
          }
        }
      }
    }
  }

  setFinder(0, 0);
  setFinder(0, size - 7);
  setFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!isFunction[6][i]) {
      matrix[6][i] = i % 2 === 0 ? 1 : 0;
      isFunction[6][i] = true;
    }
    if (!isFunction[i][6]) {
      matrix[i][6] = i % 2 === 0 ? 1 : 0;
      isFunction[i][6] = true;
    }
  }

  // Dark module
  matrix[size - 8][8] = 1;
  isFunction[size - 8][8] = true;

  // Alignment patterns
  const alignPos = ALIGNMENT_PATTERN_POS[version];
  for (const r of alignPos) {
    for (const c of alignPos) {
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) {
        continue;
      }
      if (isFunction[r][c]) continue;

      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) {
          const row = r + y;
          const col = c + x;
          isFunction[row][col] = true;
          if (Math.abs(x) === 2 || Math.abs(y) === 2 || (x === 0 && y === 0)) {
            matrix[row][col] = 1;
          } else {
            matrix[row][col] = 0;
          }
        }
      }
    }
  }

  // Reserve format info area
  for (let i = 0; i <= 8; i++) {
    if (!isFunction[8][i]) isFunction[8][i] = true;
    if (!isFunction[i][8]) isFunction[i][8] = true;
  }
  for (let i = 0; i <= 7; i++) {
    if (!isFunction[8][size - 1 - i]) isFunction[8][size - 1 - i] = true;
    if (!isFunction[size - 1 - i][8]) isFunction[size - 1 - i][8] = true;
  }

  // Place data bits with Mask 0 ((row + col) % 2 === 0)
  let mask = 0;
  let bitIdx = 0;
  const totalInterleavedBits = interleaved.length * 8;

  let dir = -1;
  let row = size - 1;
  let col = size - 1;

  while (col > 0) {
    if (col === 6) col--;

    for (let i = 0; i < 2; i++) {
      const c = col - i;
      if (!isFunction[row][c]) {
        let bit = 0;
        if (bitIdx < totalInterleavedBits) {
          const byteVal = interleaved[Math.floor(bitIdx / 8)];
          bit = (byteVal >> (7 - (bitIdx % 8))) & 1;
          bitIdx++;
        }
        const maskBit = (row + c) % 2 === 0 ? 1 : 0;
        matrix[row][c] = bit ^ maskBit;
      }
    }

    row += dir;
    if (row < 0 || row >= size) {
      dir = -dir;
      row += dir;
      col -= 2;
    }
  }

  // Place Format Information (ISO/IEC 18004)
  const formatVal = FORMAT_INFO[level][mask];
  const formatBits = [];
  for (let i = 14; i >= 0; i--) {
    formatBits.push((formatVal >> i) & 1);
  }

  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
    [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = tlCoords[i];
    matrix[r][c] = formatBits[i];
  }
  // Bottom-left copy: bits 0..6 (formatBits[14..8])
  for (let i = 0; i < 7; i++) {
    matrix[size - 1 - i][8] = formatBits[14 - i];
  }
  // Top-right copy: bits 7..14 (formatBits[7..0])
  for (let i = 0; i < 8; i++) {
    matrix[8][size - 8 + i] = formatBits[7 - i];
  }

  // Build SVG path
  const totalDim = (size + margin * 2) * cellSize;
  let pathD = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c] === 1) {
        const x = (c + margin) * cellSize;
        const y = (r + margin) * cellSize;
        pathD += `M${x},${y}h${cellSize}v${cellSize}h-${cellSize}z `;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalDim} ${totalDim}" width="100%" height="100%" style="display:block; border-radius: 12px;"><rect width="100%" height="100%" fill="#ffffff" rx="12" ry="12"/><path d="${pathD.trim()}" fill="#0f172a"/></svg>`;
}
