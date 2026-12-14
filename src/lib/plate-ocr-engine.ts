"use client";

import { createWorker, PSM, type Worker } from "tesseract.js";
import { preprocessCanvasForPlate } from "./plate-recognition";
import { extractBestTurkishPlate, type ParsedOcrPlateMatch } from "./plate-ocr-parser";

let sharedWorkerPromise: Promise<Worker> | null = null;

function resolveOcrPaths() {
  const rawBase = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const prefix = `${origin}${rawBase}/ocr`;
  return {
    workerPath: `${prefix}/worker.min.js`,
    corePath: `${prefix}/core`,
    langPath: `${prefix}/lang`,
    workerBlobURL: false,
  };
}

async function getPlateOcrWorker(): Promise<Worker> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = (async () => {
      const paths = resolveOcrPaths();
      const worker = await createWorker("eng", 1, {
        ...paths,
        logger: () => undefined,
      });
      await worker.setParameters({
        tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -",
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      });
      return worker;
    })().catch((err) => {
      sharedWorkerPromise = null;
      throw err;
    });
  }
  return sharedWorkerPromise;
}

export async function terminatePlateOcrWorker(): Promise<void> {
  if (!sharedWorkerPromise) return;
  try {
    const worker = await sharedWorkerPromise;
    await worker.terminate();
  } catch {
    // ignore cleanup error
  } finally {
    sharedWorkerPromise = null;
  }
}

function buildPreparedCanvas(
  source: HTMLCanvasElement,
  options?: {
    cropRect?: { x: number; y: number; w: number; h: number };
    paddingPx?: number;
    minWidth?: number;
    maxWidth?: number;
    grayscaleContrast?: boolean;
  },
): HTMLCanvasElement {
  const sx = options?.cropRect ? Math.max(0, Math.round(options.cropRect.x)) : 0;
  const sy = options?.cropRect ? Math.max(0, Math.round(options.cropRect.y)) : 0;
  const sw = options?.cropRect
    ? Math.max(1, Math.min(source.width - sx, Math.round(options.cropRect.w)))
    : source.width;
  const sh = options?.cropRect
    ? Math.max(1, Math.min(source.height - sy, Math.round(options.cropRect.h)))
    : source.height;

  const minWidth = options?.minWidth ?? 680;
  const maxWidth = options?.maxWidth ?? 1400;
  const targetWidth = Math.min(maxWidth, Math.max(minWidth, sw));
  const scale = targetWidth / sw;
  const drawWidth = Math.max(1, Math.round(sw * scale));
  const drawHeight = Math.max(1, Math.round(sh * scale));
  const pad = options?.paddingPx ?? 28;

  const out = document.createElement("canvas");
  out.width = drawWidth + pad * 2;
  out.height = drawHeight + pad * 2;
  const ctx = out.getContext("2d");
  if (!ctx) return source;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, sw, sh, pad, pad, drawWidth, drawHeight);

  if (options?.grayscaleContrast) {
    const img = ctx.getImageData(0, 0, out.width, out.height);
    const data = img.data;
    let minVal = 255;
    let maxVal = 0;
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (gray < minVal) minVal = gray;
      if (gray > maxVal) maxVal = gray;
    }
    const span = Math.max(1, maxVal - minVal);
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const stretched = Math.min(255, Math.max(0, Math.round(((gray - minVal) / span) * 255)));
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
    }
    ctx.putImageData(img, 0, 0);
  }

  return out;
}

async function runOcrPass(
  worker: Worker,
  canvas: HTMLCanvasElement,
  psm: PSM,
): Promise<ParsedOcrPlateMatch> {
  await worker.setParameters({
    tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -",
    tessedit_pageseg_mode: psm,
  });
  const result = await worker.recognize(canvas);
  return extractBestTurkishPlate(result.data.text ?? "", result.data.confidence);
}

export async function recognizePlateFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  options?: { preferCenterCrop?: boolean },
): Promise<ParsedOcrPlateMatch> {
  const worker = await getPlateOcrWorker();
  const candidates: ParsedOcrPlateMatch[] = [];

  const passes: Array<{ canvas: HTMLCanvasElement; psm: PSM }> = [];
  if (options?.preferCenterCrop) {
    const roi = {
      x: sourceCanvas.width * 0.12,
      y: sourceCanvas.height * 0.26,
      w: sourceCanvas.width * 0.76,
      h: sourceCanvas.height * 0.48,
    };
    const roiGray = buildPreparedCanvas(sourceCanvas, {
      cropRect: roi,
      grayscaleContrast: true,
    });
    passes.push({ canvas: roiGray, psm: PSM.SINGLE_LINE });
    passes.push({ canvas: preprocessCanvasForPlate(roiGray), psm: PSM.SINGLE_LINE });
  }

  const fullGray = buildPreparedCanvas(sourceCanvas, {
    grayscaleContrast: true,
  });
  passes.push({ canvas: fullGray, psm: PSM.SINGLE_BLOCK });

  if (!options?.preferCenterCrop) {
    const centerBand = buildPreparedCanvas(sourceCanvas, {
      cropRect: {
        x: sourceCanvas.width * 0.08,
        y: sourceCanvas.height * 0.28,
        w: sourceCanvas.width * 0.84,
        h: sourceCanvas.height * 0.44,
      },
      grayscaleContrast: true,
    });
    passes.push({ canvas: centerBand, psm: PSM.SINGLE_LINE });
  }

  passes.push({ canvas: preprocessCanvasForPlate(fullGray), psm: PSM.SPARSE_TEXT });

  for (const pass of passes) {
    const match = await runOcrPass(worker, pass.canvas, pass.psm);
    candidates.push(match);
    if (match.isValidTurkishPlate && match.bestResult.confidence >= 0.72) {
      return match;
    }
  }

  const valid = candidates.find((item) => item.isValidTurkishPlate);
  if (valid) return valid;

  candidates.sort((a, b) => b.bestResult.confidence - a.bestResult.confidence);
  return (
    candidates[0] ?? {
      bestResult: {
        rawText: "",
        cleanedPlate: "",
        confidence: 0,
        isAmbiguous: false,
      },
      isValidTurkishPlate: false,
      candidates: [],
    }
  );
}

export async function recognizePlateFromImageFile(
  file: File,
): Promise<ParsedOcrPlateMatch> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Görsel yüklenemedi."));
      img.src = objectUrl;
    });

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) {
      throw new Error("Geçersiz görsel boyutu.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Görsel işleme tuvali oluşturulamadı.");
    }
    ctx.drawImage(image, 0, 0, width, height);
    return await recognizePlateFromCanvas(canvas, { preferCenterCrop: false });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
