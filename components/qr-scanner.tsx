"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { X, Camera, SwitchCamera } from "lucide-react";

interface QrScannerProps {
  open: boolean;
  onClose: () => void;
  onScan: (decodedText: string) => void;
}

interface CameraDevice {
  deviceId: string;
  label: string;
}

export default function QrScanner({ open, onClose, onScan }: QrScannerProps) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerIdRef = useRef<string>("");
  const mountRef = useRef(false);
  const lastScanTimestamp = useRef<number>(0);
  const scanGuard = useRef<string | null>(null);
  const isStopping = useRef(false);
  const selectedCameraRef = useRef<string | null>(null);
  const retryCountRef = useRef<number>(0);

  /* Keep the latest callbacks in refs so the start/stop effect does not
     re-run on every parent render (which caused a stop/start race that
     left the camera open and blocked other scanner screens). */
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  if (!containerIdRef.current) {
    containerIdRef.current = `qr-reader-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  const containerId = containerIdRef.current;

  const stopScanning = useCallback(async () => {
    if (isStopping.current) return;
    isStopping.current = true;

    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // Ignorer les erreurs si le scanner est déjà arrêté
      }
      try {
        scannerRef.current.clear();
      } catch {
        // Ignorer les erreurs de nettoyage DOM
      }
      scannerRef.current = null;
    }

    /* Explicitly release any lingering camera MediaStream tracks so the
       device is free for another scanner screen. */
    try {
      const container = document.getElementById(containerId);
      const video = container?.querySelector("video") as HTMLVideoElement | null;
      const stream = video?.srcObject as MediaStream | null;
      if (stream && typeof stream.getTracks === "function") {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (video) {
        video.pause();
        video.srcObject = null;
      }
    } catch {
      // ignore
    }

    setScanning(false);
    setCameras([]);
    selectedCameraRef.current = null;
    setSelectedCamera(null);
    isStopping.current = false;
  }, [containerId]);

  const startScanningWithCamera = useCallback(
    async (cameraId: string) => {
      await stopScanning();
      // Small delay to ensure camera is fully released
      await new Promise(resolve => setTimeout(resolve, 100));
      setError(null);
      setScanning(true);

      const html5QrCode = new Html5Qrcode(containerId);
      scannerRef.current = html5QrCode;

      try {
        await html5QrCode.start(
          cameraId,
          {
            fps: 10,
            qrbox: { width: 250, height: 250 },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            const now = Date.now();
            if (scanGuard.current === decodedText && now - lastScanTimestamp.current < 2000) {
              return;
            }
            scanGuard.current = decodedText;
            lastScanTimestamp.current = now;

            if (typeof navigator !== "undefined" && "vibrate" in navigator) {
              navigator.vibrate(100);
            }

            onScanRef.current(decodedText);
            void stopScanning();
            onCloseRef.current();
          },
          () => {
            // Ignorer les frames sans QR code détecté
          }
        );
        retryCountRef.current = 0;
        setRetryCount(0);
      } catch (err: unknown) {
        console.error("Camera start error:", err);
        setScanning(false);

        if (retryCountRef.current < 2) {
          retryCountRef.current += 1;
          setRetryCount(retryCountRef.current);
          setTimeout(() => {
            if (mountRef.current) {
              void startScanningWithCamera(cameraId);
            }
          }, 1000);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "تعذر تشغيل الكاميرا. يرجى منح صلاحية الكاميرا للمتصفح."
          );
        }
      }
    },
    [stopScanning, containerId]
  );

  const startScanning = useCallback(async () => {
    setError(null);
    setScanning(true);
    retryCountRef.current = 0;
    setRetryCount(0);
    scanGuard.current = null;

    try {
      const cameraDevices = await Html5Qrcode.getCameras();
      const formattedCameras: CameraDevice[] = cameraDevices.map((device) => ({
        deviceId: device.id,
        label: device.label || `Camera ${device.id}`,
      }));
      setCameras(formattedCameras);

      if (formattedCameras.length > 0) {
        const cameraId =
          selectedCameraRef.current ||
          formattedCameras.find(
            (c) =>
              c.label.toLowerCase().includes("back") ||
              c.label.toLowerCase().includes("rear") ||
              c.label.toLowerCase().includes("environment")
          )?.deviceId ||
          formattedCameras[0].deviceId;

        selectedCameraRef.current = cameraId;
        setSelectedCamera(cameraId);
        await startScanningWithCamera(cameraId);
      } else {
        setError("لا توجد كاميرا متاحة على هذا الجهاز");
        setScanning(false);
      }
    } catch (err: unknown) {
      console.error("Camera error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "تعذر الوصول للكاميرا. تأكد من منح صلاحية الكاميرا للمتصفح."
      );
      setScanning(false);
    }
  }, [startScanningWithCamera]);

  useEffect(() => {
    if (open && !mountRef.current) {
      mountRef.current = true;
      void startScanning();
    } else if (!open) {
      mountRef.current = false;
      void stopScanning();
      setError(null);
      retryCountRef.current = 0;
      setRetryCount(0);
    }

    return () => {
      mountRef.current = false;
      void stopScanning();
    };
  }, [open, startScanning, stopScanning]);

  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (
        event.reason instanceof Error &&
        event.reason.name === "AbortError" &&
        event.reason.message?.includes("play() request was interrupted")
      ) {
        event.preventDefault();
      }
    };

    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => window.removeEventListener("unhandledrejection", handleUnhandledRejection);
  }, []);

  const handleSwitchCamera = async () => {
    if (cameras.length <= 1) return;
    const currentIndex = cameras.findIndex((c) => c.deviceId === selectedCamera);
    const nextIndex = (currentIndex + 1) % cameras.length;
    const nextCamera = cameras[nextIndex].deviceId;

    selectedCameraRef.current = nextCamera;
    setSelectedCamera(nextCamera);
    await startScanningWithCamera(nextCamera);
  };

  const handleRetry = () => {
    retryCountRef.current = 0;
    setRetryCount(0);
    setError(null);
    void startScanning();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl dark:bg-zinc-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground">مسح QR Code</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          id={containerId}
          className="w-full overflow-hidden rounded-lg bg-black"
          style={{ minHeight: "300px" }}
        />

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-center text-sm text-red-600 dark:bg-red-900/20 dark:text-red-400">
            <p>{error}</p>
            {retryCount >= 2 && (
              <button
                type="button"
                onClick={handleRetry}
                className="mt-2 text-xs text-[#0059b3] underline hover:text-[#004a99] dark:text-blue-400"
              >
                إعادة المحاولة
              </button>
            )}
          </div>
        )}

        {scanning && !error && (
          <div className="mt-4 flex flex-col items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <Camera className="h-4 w-4 animate-pulse" />
            <span>وجّه الكاميرا نحو QR Code...</span>
          </div>
        )}

        <div className="mt-4 flex items-center justify-center gap-3">
          {cameras.length > 1 && (
            <button
              type="button"
              onClick={handleSwitchCamera}
              className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <SwitchCamera className="h-4 w-4" />
              تبديل الكاميرا
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-200 px-4 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}