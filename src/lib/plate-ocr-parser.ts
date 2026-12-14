import { formatPlate } from "./demo-data";
import { normalizeScannedPlate, type PlateOCRResult } from "./plate-recognition";

export type ParsedOcrPlateMatch = {
  bestResult: PlateOCRResult;
  isValidTurkishPlate: boolean;
  candidates: string[];
};

const VALID_PROVINCE_MIN = 1;
const VALID_PROVINCE_MAX = 81;

const POS_DIGIT_MAP: Record<string, string> = {
  O: "0",
  Q: "0",
  D: "0",
  I: "1",
  L: "1",
  T: "1",
  Z: "2",
  E: "3",
  A: "4",
  S: "5",
  G: "6",
  B: "8",
};

const POS_LETTER_MAP: Record<string, string> = {
  "0": "O",
  "1": "I",
  "2": "Z",
  "3": "E",
  "4": "A",
  "5": "S",
  "6": "G",
  "8": "B",
};

function hasValidProvinceCode(plate: string): boolean {
  const digits = plate.replace(/[^0-9]/g, "").slice(0, 2);
  if (digits.length < 2) return false;
  const code = Number(digits);
  return Number.isInteger(code) && code >= VALID_PROVINCE_MIN && code <= VALID_PROVINCE_MAX;
}

function tryPositionalTurkishPlate(rawChunk: string): PlateOCRResult | null {
  const spacedTokens = rawChunk
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const tokensWithoutTr =
    spacedTokens.length > 1 && /^(?:TR|1R|IR|LR)$/.test(spacedTokens[0])
      ? spacedTokens.slice(1)
      : spacedTokens;

  if (tokensWithoutTr.length === 3) {
    const [p1, p2, p3] = tokensWithoutTr;
    if (p1.length === 2 && p2.length >= 1 && p2.length <= 3 && p3.length >= 2 && p3.length <= 5) {
      let edits = 0;
      let valid = true;
      const d1 = p1
        .split("")
        .map((c) => {
          const m = /\d/.test(c) ? c : POS_DIGIT_MAP[c];
          if (!m || !/\d/.test(m)) valid = false;
          if (m !== c) edits++;
          return m ?? c;
        })
        .join("");
      const d2 = p2
        .split("")
        .map((c) => {
          const m = /[A-Z]/.test(c) ? c : POS_LETTER_MAP[c];
          if (!m || !/[A-Z]/.test(m)) valid = false;
          if (m !== c) edits++;
          return m ?? c;
        })
        .join("");
      const d3 = p3
        .split("")
        .map((c) => {
          const m = /\d/.test(c) ? c : POS_DIGIT_MAP[c];
          if (!m || !/\d/.test(m)) valid = false;
          if (m !== c) edits++;
          return m ?? c;
        })
        .join("");
      const combined = `${d1}${d2}${d3}`;
      const formatted = valid && hasValidProvinceCode(combined) ? formatPlate(combined) : null;
      if (formatted) {
        return {
          rawText: rawChunk,
          cleanedPlate: formatted,
          confidence: Math.max(0.7, 0.96 - edits * 0.06),
          isAmbiguous: edits > 0,
        };
      }
    }
  }

  let compact = rawChunk.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.startsWith("TR") && compact.length > 7) {
    compact = compact.slice(2);
  }
  if (compact.length < 6 || compact.length > 9) return null;

  let bestPlate: string | null = null;
  let bestEdits = Number.POSITIVE_INFINITY;

  for (let letterLen = 1; letterLen <= 3; letterLen++) {
    const tailLen = compact.length - 2 - letterLen;
    if (tailLen < 2 || tailLen > 5) continue;

    let edits = 0;
    const out: string[] = [];
    let valid = true;

    for (let i = 0; i < compact.length; i++) {
      const ch = compact[i];
      if (i < 2 || i >= 2 + letterLen) {
        const mapped = /\d/.test(ch) ? ch : POS_DIGIT_MAP[ch];
        if (!mapped || !/\d/.test(mapped)) {
          valid = false;
          break;
        }
        if (mapped !== ch) edits++;
        out.push(mapped);
      } else {
        const mapped = /[A-Z]/.test(ch) ? ch : POS_LETTER_MAP[ch];
        if (!mapped || !/[A-Z]/.test(mapped)) {
          valid = false;
          break;
        }
        if (mapped !== ch) edits++;
        out.push(mapped);
      }
    }

    if (!valid) continue;
    const candidate = out.join("");
    if (!hasValidProvinceCode(candidate)) continue;
    const formatted = formatPlate(candidate);
    if (!formatted) continue;

    if (edits < bestEdits) {
      bestEdits = edits;
      bestPlate = formatted;
    }
  }

  if (!bestPlate) return null;
  return {
    rawText: rawChunk,
    cleanedPlate: bestPlate,
    confidence: Math.max(0.65, 0.94 - bestEdits * 0.08),
    isAmbiguous: bestEdits > 0,
  };
}

function stripBlueBandArtifacts(chunk: string): string[] {
  const upper = chunk.toUpperCase().replace(/[^A-Z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
  if (!upper) return [];
  const variants = new Set<string>([upper]);
  const withoutTr = upper
    .replace(/^(?:TR|1R|IR|LR|I\s*R)\b[\s-]*/i, "")
    .trim();
  if (withoutTr) variants.add(withoutTr);
  const compact = upper.replace(/[\s-]+/g, "");
  if (compact.length >= 6) {
    variants.add(compact);
    if (/^(?:TR|1R|IR)/i.test(compact) && compact.length >= 8) {
      variants.add(compact.slice(2));
    }
  }
  return [...variants];
}

function collectCandidateStrings(rawText: string): string[] {
  const seen = new Set<string>();
  const add = (value: string) => {
    for (const variant of stripBlueBandArtifacts(value)) {
      if (variant.replace(/[^A-Z0-9]/g, "").length >= 5) {
        seen.add(variant);
      }
    }
  };

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    add(line);
    const tokens = line
      .toUpperCase()
      .replace(/[^A-Z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter(Boolean);

    for (let start = 0; start < tokens.length; start++) {
      for (let len = 1; len <= Math.min(4, tokens.length - start); len++) {
        add(tokens.slice(start, start + len).join(" "));
      }
    }

    const plateLike = line
      .toUpperCase()
      .matchAll(/([0-9OILZESGB]{2}\s*[A-Z0-9]{1,4}\s*[0-9OILZESGB]{2,5})/g);
    for (const match of plateLike) {
      if (match[1]) add(match[1]);
    }
  }

  return [...seen];
}

function scorePlateCandidate(result: PlateOCRResult, rawChunk: string): number {
  const formatted = formatPlate(result.cleanedPlate);
  if (!formatted) return -1;
  const compact = formatted.replace(/\s+/g, "");
  let score = 100;
  if (hasValidProvinceCode(compact)) {
    score += 40;
  } else {
    score -= 30;
  }
  if (!result.isAmbiguous) score += 15;
  score += Math.round(result.confidence * 20);
  if (compact.length >= 7 && compact.length <= 8) score += 10;
  if (rawChunk.replace(/\s+/g, "").startsWith("TR")) score += 2;
  return score;
}

export function extractBestTurkishPlate(
  rawOcrText: string,
  ocrConfidence?: number,
): ParsedOcrPlateMatch {
  const candidatesRaw = collectCandidateStrings(rawOcrText);
  let bestScore = -1;
  let bestResult: PlateOCRResult = {
    rawText: rawOcrText.trim(),
    cleanedPlate: "",
    confidence: 0,
    isAmbiguous: false,
  };
  const validSet = new Set<string>();

  for (const chunk of candidatesRaw) {
    const cleanTokens = chunk
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const hasMixedThreeToken =
      cleanTokens.length === 3 && cleanTokens[0].length === 2;

    let parsed = hasMixedThreeToken
      ? (tryPositionalTurkishPlate(chunk) ?? normalizeScannedPlate(chunk))
      : normalizeScannedPlate(chunk);
    let formatted = formatPlate(parsed.cleanedPlate);
    if (!formatted) {
      const positional = tryPositionalTurkishPlate(chunk);
      if (positional) {
        parsed = positional;
        formatted = positional.cleanedPlate;
      }
    }
    if (!formatted) continue;
    validSet.add(formatted);
    const score = scorePlateCandidate(parsed, chunk);
    if (score > bestScore) {
      bestScore = score;
      const adjustedConfidence =
        typeof ocrConfidence === "number" && ocrConfidence > 0
          ? Math.min(0.99, Math.max(0.4, (parsed.confidence + ocrConfidence / 100) / 2))
          : parsed.confidence;
      bestResult = {
        ...parsed,
        rawText: rawOcrText.trim(),
        cleanedPlate: formatted,
        confidence: adjustedConfidence,
      };
    }
  }

  if (bestScore >= 0) {
    return {
      bestResult,
      isValidTurkishPlate: hasValidProvinceCode(bestResult.cleanedPlate),
      candidates: [...validSet],
    };
  }

  const fallback = normalizeScannedPlate(rawOcrText);
  return {
    bestResult: {
      ...fallback,
      rawText: rawOcrText.trim(),
    },
    isValidTurkishPlate: Boolean(formatPlate(fallback.cleanedPlate)),
    candidates: [],
  };
}
