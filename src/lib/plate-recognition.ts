import { formatPlate } from "./demo-data";

export type PlateOCRResult = {
  rawText: string;
  cleanedPlate: string;
  confidence: number;
  isAmbiguous: boolean;
  ambiguousPositions?: number[];
  possibleCorrections?: string[];
};

/**
 * Conservative digit confusions for OCR disambiguation.
 * Province digits ([0..1]) disallow aggressive letter-to-digit rewrites like Q->0,
 * A->4, or T->1 so unreadable prefixes (e.g. "QAT 2298") never get fabricated into "04 T 2298".
 */
export const PROVINCE_DIGIT_CORRECTIONS: Record<string, string> = {
  O: "0",
  D: "0",
  I: "1",
  L: "1",
  Z: "2",
  S: "5",
  B: "8",
};

const TAIL_DIGIT_CORRECTIONS: Record<string, string> = {
  ...PROVINCE_DIGIT_CORRECTIONS,
  Q: "0",
};

const LETTER_CORRECTIONS: Record<string, string> = {
  "0": "O",
  "1": "I",
  "2": "Z",
  "5": "S",
  "6": "G",
  "8": "B",
};

function formatReadableRawPreview(rawInput: string): string {
  return rawInput
    .toUpperCase()
    .replace(/[^A-Z0-9\s-]/g, " ")
    .replace(/^(?:TR|1R|IR|LR)\b[\s-]*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 14);
}

/**
 * Clean OCR output to adhere to Turkish license plate format.
 * Only converts unambiguous/near-identical characters and refuses to fabricate
 * an unrelated valid plate when province digits are missing or unreadable.
 */
export function normalizeScannedPlate(rawInput: string): PlateOCRResult {
  if (!rawInput) {
    return {
      rawText: "",
      cleanedPlate: "",
      confidence: 0,
      isAmbiguous: false,
    };
  }

  // 1. Remove non-alphanumeric characters, strip leading "TR" flag if present
  let clean = rawInput
    .toUpperCase()
    .replace(/^(?:TR|1R|IR|LR)\b[\s-]*/i, "")
    .replace(/[^A-Z0-9]/g, "");

  if (/^(?:TR|1R|IR|LR)\d{2}/.test(clean) && clean.length >= 7) {
    clean = clean.slice(2);
  }

  // Try direct standard plate match first
  const directFormatted = formatPlate(clean);
  if (directFormatted) {
    return {
      rawText: rawInput,
      cleanedPlate: directFormatted,
      confidence: 0.95,
      isAmbiguous: false,
    };
  }

  // 2. Conservative positional disambiguation (roughly 6-9 characters long)
  const candidate = clean;
  if (candidate.length >= 6 && candidate.length <= 9) {
    const chars = candidate.split("");
    let provinceEdits = 0;
    let totalEdits = 0;

    // First 2 characters must be province digits (01 - 81).
    // Never rewrite both province characters from letters (at least 1 real digit required),
    // and never coerce non-lookalike letters like Q/A/T into digits.
    let provinceValid = true;
    for (let i = 0; i < 2; i++) {
      if (/\d/.test(chars[i])) continue;
      const mapped = PROVINCE_DIGIT_CORRECTIONS[chars[i]];
      if (!mapped) {
        provinceValid = false;
        break;
      }
      provinceEdits++;
      totalEdits++;
      chars[i] = mapped;
    }

    if (provinceValid && provinceEdits <= 1) {
      const lastNonDigitIdx = chars
        .map((c, idx) => ({ c, idx }))
        .filter(({ idx, c }) => idx >= 2 && (!/\d/.test(c) || Boolean(LETTER_CORRECTIONS[c])))
        .map(({ idx }) => idx)
        .pop();

      if (lastNonDigitIdx !== undefined && lastNonDigitIdx >= 2) {
        for (let i = 2; i <= lastNonDigitIdx; i++) {
          if (LETTER_CORRECTIONS[chars[i]]) {
            totalEdits++;
            chars[i] = LETTER_CORRECTIONS[chars[i]];
          }
        }
        for (let i = lastNonDigitIdx + 1; i < chars.length; i++) {
          if (TAIL_DIGIT_CORRECTIONS[chars[i]]) {
            totalEdits++;
            chars[i] = TAIL_DIGIT_CORRECTIONS[chars[i]];
          }
        }
      }

      const correctedStr = chars.join("");
      const formatted = formatPlate(correctedStr);
      if (formatted) {
        return {
          rawText: rawInput,
          cleanedPlate: formatted,
          confidence: Math.max(0.55, 0.9 - totalEdits * 0.1),
          isAmbiguous: totalEdits > 0,
          possibleCorrections: totalEdits > 0 ? [formatted] : undefined,
        };
      }
    }
  }

  // Fallback regex pattern search in broader raw text
  const match = rawInput
    .toUpperCase()
    .replace(/[^A-Z0-9\s-]/g, "")
    .match(/\b(\d{2})\s*[- ]*\s*([A-Z]{1,4})\s*[- ]*\s*(\d{2,4})\b/);

  if (match && formatPlate(`${match[1]}${match[2]}${match[3]}`)) {
    const plate = `${match[1]} ${match[2]} ${match[3]}`;
    return {
      rawText: rawInput,
      cleanedPlate: plate,
      confidence: 0.88,
      isAmbiguous: false,
    };
  }

  return {
    rawText: rawInput,
    cleanedPlate: formatReadableRawPreview(rawInput) || candidate.slice(0, 10),
    confidence: 0.35,
    isAmbiguous: true,
  };
}

/**
 * Client-side Canvas Image Analysis for OCR preprocessing.
 * Uses Otsu adaptive global binarization so dark blue TR bands or car shadows
 * do not swallow adjacent province digits.
 */
export function preprocessCanvasForPlate(
  sourceCanvas: HTMLCanvasElement,
): HTMLCanvasElement {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return sourceCanvas;

  ctx.drawImage(sourceCanvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  const histogram = new Uint32Array(256);
  const totalPixels = width * height;
  for (let i = 0; i < data.length; i += 4) {
    const gray = Math.min(
      255,
      Math.max(0, Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114)),
    );
    histogram[gray]++;
  }

  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * histogram[t];
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = totalPixels - wB;
    if (wF === 0) break;
    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    const val = gray > threshold ? 255 : 0;
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
