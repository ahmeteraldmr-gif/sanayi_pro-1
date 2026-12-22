"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  Check,
  Edit2,
  FileImage,
  Keyboard,
  Loader2,
  RefreshCw,
  Scan,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { type PlateOCRResult } from "@/lib/plate-recognition";
import {
  recognizePlateFromCanvas,
  recognizePlateFromImageFile,
} from "@/lib/plate-ocr-engine";
import { formatPlate } from "@/lib/demo-data";
import { useDemo } from "@/components/app-shell/demo-provider";

interface PlateScannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPlateConfirmed: (plate: string) => void;
}

const CAMERA_DENIED_MESSAGE =
  "Kamera izni verilmedi veya cihaz kamerası açılamadı. Aşağıdan fotoğraf çekebilir, galeriden seçebilir ya da plakayı elle girebilirsiniz.";

export function PlateScannerModal({
  open,
  onOpenChange,
  onPlateConfirmed,
}: PlateScannerModalProps) {
  const demo = useDemo();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scannedResult, setScannedResult] = useState<PlateOCRResult | null>(null);
  const [editablePlate, setEditablePlate] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<string>("");
  const [ocrWarning, setOcrWarning] = useState<string>("");

  const stopMediaTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    stopMediaTracks();
    setCameraActive(false);
  }, [stopMediaTracks]);

  const startCameraStream = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(CAMERA_DENIED_MESSAGE);
      setCameraActive(false);
      return;
    }
    setCameraError(null);
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setCameraError(CAMERA_DENIED_MESSAGE);
      setCameraActive(false);
    }
  }, [stopCamera]);

  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (!open) {
      setCameraActive(false);
      setScannedResult(null);
      setEditablePlate("");
      setIsProcessing(false);
      setOcrStatus("");
      setOcrWarning("");
    }
  }

  useEffect(() => {
    if (!open) {
      stopMediaTracks();
      return;
    }

    let cancelled = false;
    void (async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraError(CAMERA_DENIED_MESSAGE);
          setCameraActive(false);
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        setCameraError(null);
        setCameraActive(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        if (!cancelled) {
          setCameraError(CAMERA_DENIED_MESSAGE);
          setCameraActive(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      stopMediaTracks();
    };
  }, [open, stopMediaTracks]);

  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [cameraActive]);

  const applyDetectedMatch = useCallback(
    (result: PlateOCRResult, validTurkishPlate: boolean) => {
      const cleaned = result.cleanedPlate || "";
      const isUncertain =
        !validTurkishPlate ||
        !cleaned ||
        result.isAmbiguous ||
        result.confidence < 0.78;
      setScannedResult({
        ...result,
        isAmbiguous: isUncertain,
      });
      setEditablePlate(cleaned);
      if (!cleaned) {
        setOcrWarning(
          "Fotoğraftan net plaka okunamadı. Plakayı elle yazıp devam edebilirsiniz.",
        );
      } else if (!validTurkishPlate) {
        setOcrWarning(
          "Plaka tam güvenle okunamadı (belirsiz sonuç). İlgisiz düzeltme yapılmadı; lütfen kontrol edip elle düzenleyin.",
        );
      } else if (isUncertain) {
        setOcrWarning(
          "Plaka okumasında düşük güven / belirsiz karakter tespit edildi. Onaylamadan önce plakayı doğrulayın.",
        );
      } else {
        setOcrWarning("");
      }
    },
    [],
  );

  const captureFrame = async () => {
    const video = videoRef.current;
    if (!video || isProcessing) return;

    setIsProcessing(true);
    setOcrStatus("Plaka görüntüsü taranıyor...");
    setOcrWarning("");

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setIsProcessing(false);
      setOcrStatus("");
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();

    try {
      const match = await recognizePlateFromCanvas(canvas, { preferCenterCrop: true });
      applyDetectedMatch(match.bestResult, match.isValidTurkishPlate);
    } catch {
      applyDetectedMatch(
        {
          rawText: "",
          cleanedPlate: "",
          confidence: 0,
          isAmbiguous: true,
        },
        false,
      );
    } finally {
      setIsProcessing(false);
      setOcrStatus("");
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || isProcessing) return;

    setIsProcessing(true);
    setOcrStatus("Fotoğraftan plaka okunuyor...");
    setOcrWarning("");
    stopCamera();

    try {
      const match = await recognizePlateFromImageFile(file);
      applyDetectedMatch(match.bestResult, match.isValidTurkishPlate);
    } catch {
      applyDetectedMatch(
        {
          rawText: "",
          cleanedPlate: "",
          confidence: 0,
          isAmbiguous: true,
        },
        false,
      );
    } finally {
      setIsProcessing(false);
      setOcrStatus("");
    }
  };

  const handleOpenManualEntry = () => {
    stopCamera();
    setOcrWarning("Plakayı klavyeden yazıp onaylayın.");
    setScannedResult({
      rawText: "",
      cleanedPlate: "",
      confidence: 1,
      isAmbiguous: false,
    });
    setEditablePlate("");
  };

  const handleSelectSample = (samplePlate: string) => {
    stopCamera();
    const formatted = formatPlate(samplePlate) || samplePlate;
    setOcrWarning("");
    setScannedResult({
      rawText: samplePlate,
      cleanedPlate: formatted,
      confidence: 0.99,
      isAmbiguous: false,
    });
    setEditablePlate(formatted);
  };

  const handleConfirm = () => {
    const formatted = formatPlate(editablePlate) || editablePlate.trim().toUpperCase();
    if (!formatted) return;
    stopCamera();
    onOpenChange(false);
    onPlateConfirmed(formatted);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ux-scanner-dialog">
        <div className="ux-scanner-header">
          <div className="ux-scanner-title-wrap">
            <span className="app-overline">KAMERA VE OCR İLE PLAKA OKUMA</span>
            <DialogTitle className="app-dialog-title">Plaka Okut</DialogTitle>
          </div>
        </div>

        <DialogDescription className="sr-only">
          Cihaz kamerası veya galeriden seçtiğiniz fotoğrafla araç plakasını okuyun ve doğrulayın.
        </DialogDescription>

        {!scannedResult ? (
          <div className="ux-scanner-body">
            <div className="ux-scanner-viewport-wrap">
              <div
                className="ux-camera-container"
                style={{ display: cameraActive && !isProcessing ? "flex" : "none" }}
              >
                <video
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className="ux-camera-video"
                />
                <div className="ux-plate-target-box">
                  <div className="ux-plate-target-tr">TR</div>
                  <span className="ux-plate-target-hint">
                    Plakayı bu çerçevenin içine hizalayın
                  </span>
                  <div className="ux-plate-target-scanline" />
                </div>
              </div>

              {isProcessing ? (
                <div className="ux-scanner-fallback" role="status" aria-live="polite">
                  <Loader2 size={32} className="app-spinner" />
                  <p>{ocrStatus || "Plaka analiz ediliyor..."}</p>
                </div>
              ) : !cameraActive ? (
                <div className="ux-scanner-fallback">
                  <Camera size={32} />
                  <p>{cameraError || "Kamera başlatılıyor..."}</p>
                  <div className="ux-scanner-fallback-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void startCameraStream()}
                    >
                      <RefreshCw size={14} /> Kamerayı Dene
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleOpenManualEntry}
                    >
                      <Keyboard size={14} /> Elle Plaka Gir
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="ux-scanner-controls">
              {cameraActive && (
                <Button
                  type="button"
                  size="lg"
                  className="ux-capture-btn"
                  onClick={() => void captureFrame()}
                  disabled={isProcessing}
                >
                  <Scan size={18} /> Fotoğraf Çek ve Oku
                </Button>
              )}

              <input
                ref={captureInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                aria-label="Kamerayla plaka fotoğrafı çek"
                onChange={(e) => void handleFileUpload(e)}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Galeriden plaka fotoğrafı yükle"
                onChange={(e) => void handleFileUpload(e)}
              />

              {!cameraActive && (
                <Button
                  type="button"
                  size="lg"
                  className="ux-capture-btn"
                  onClick={() => captureInputRef.current?.click()}
                  disabled={isProcessing}
                >
                  <Camera size={18} /> Kamerayla Fotoğraf Çek
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => galleryInputRef.current?.click()}
                disabled={isProcessing}
                data-testid="plate-upload-trigger"
              >
                <FileImage size={15} /> Galeriden Yükle
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenManualEntry}
                disabled={isProcessing}
              >
                <Keyboard size={15} /> Elle Gir
              </Button>
            </div>

            {demo.isDemo ? (
              <div className="ux-scanner-sample-strip">
                <span className="ux-sample-title">
                  <Sparkles size={13} /> Hızlı Test Plakaları:
                </span>
                <div className="ux-sample-chips">
                  <button
                    type="button"
                    data-tour="demo-plate-chip"
                    onClick={() => handleSelectSample("31 ABC 123")}
                  >
                    31 ABC 123 (Fiat Egea)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSample("34 XYZ 456")}
                  >
                    34 XYZ 456 (Ford Focus)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSample("01 ACB 789")}
                  >
                    01 ACB 789 (Fiat)
                  </button>
                  <button
                    type="button"
                    className="is-new-car"
                    onClick={() => handleSelectSample("31 SAN 999")}
                  >
                    31 SAN 999 (Kayıtsız Yeni)
                  </button>
                </div>
              </div>
            ) : (
              demo.vehicles.length > 0 && (
                <div className="ux-scanner-sample-strip">
                  <span className="ux-sample-title">
                    <Sparkles size={13} /> Kayıtlı Araçlarınızdan Seçin:
                  </span>
                  <div className="ux-sample-chips">
                    {demo.vehicles.slice(0, 4).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => handleSelectSample(v.plate)}
                      >
                        {v.plate}
                        {v.model ? ` (${v.model})` : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="ux-scanner-result-screen">
            <div className="ux-result-badge-row">
              <span className="app-overline">OKUNAN / DÜZENLENEBİLİR PLAKA</span>
              {scannedResult.isAmbiguous && (
                <span className="ux-ambiguous-badge">
                  <AlertCircle size={13} /> Belirsiz Sonuç · Elle Kontrol Edin
                </span>
              )}
            </div>

            <div className="ux-result-plate-display">
              <div className="ux-license-plate-graphic">
                <div className="ux-license-plate-tr">
                  <span className="ux-license-plate-tr-stars">★★★</span>
                  <span>TR</span>
                </div>
                <input
                  type="text"
                  value={editablePlate}
                  onChange={(e) => setEditablePlate(e.target.value.toUpperCase())}
                  className="ux-license-plate-input"
                  aria-label="Okunan plaka"
                  autoFocus
                  placeholder="31 ABC 123"
                  maxLength={14}
                />
                <Edit2 size={16} className="ux-plate-edit-icon" />
              </div>
            </div>

            {ocrWarning ? (
              <p className="ux-result-help-text" role="status">
                {ocrWarning}
              </p>
            ) : (
              <p className="ux-result-help-text">
                Plaka yanlış okunduysa kutuya dokunup düzenleyebilirsiniz.
              </p>
            )}

            <div className="ux-result-actions">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setScannedResult(null);
                  setOcrWarning("");
                  void startCameraStream();
                }}
              >
                <RefreshCw size={14} /> Tekrar Tara
              </Button>
              <Button
                type="button"
                onClick={handleConfirm}
                disabled={!editablePlate.trim()}
                className="ux-confirm-btn"
                data-tour="plate-inspect-btn"
              >
                <Check size={16} /> Onayla ve Araç Ara
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
