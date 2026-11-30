"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { X, Camera, CameraOff, RefreshCw } from "lucide-react";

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
  const containerIdRef = useRef<string>("qr-reader");
  const mountRef = useRef(false);
  const lastScanTimestamp = useRef<number>(0);
  const lastScannedText = useRef<string>("");
  const scanGuard = useRef<string | null>(null);
  const isStopping = useRef(false);

  // Unique container id per instance to avoid conflicts across pages
  if (!containerIdRef.current) {
    containerIdRef.current = `qr-reader-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  const containerId = containerIdRef.current;

  const stopScanning = useCallback(async () => {
    if (isStopping.current) return;
    isStopping.current = true;
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // ignore stop errors
      }
      try {
        scannerRef.current.clear();
      } catch {
        // ignore clear errors
      }
      scannerRef.current = null;
    }
    setScanning(false);
    isStopping.current = false;
  }, []);

  const startScanningWithCamera = useCallback(
    async (cameraId: string) => {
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
            // Strong guard: ignore duplicate scans of the same code within 2 seconds
            const now = Date.now();
            if (scanGuard.current === decodedText && now - lastScanTimestamp.current < 2000) {
              return;
            }
            scanGuard.current = decodedText;
            lastScanTimestamp.current = now;
            lastScannedText.current = decodedText;
            onScan(decodedText);
            void stopScanning();
            onClose();
          },
          () => {
            // ignore scan errors (no QR in frame)
          }
        );
      } catch (err: any) {
        console.error("Camera start error:", err);
        setScanning(false);
        if (retryCount < 2) {
          setRetryCount((prev) => prev + 1);
          setTimeout(() => {
            startScanningWithCamera(cameraId);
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
    [onScan, onClose, stopScanning, containerId, retryCount]
  );

  const startScanning = useCallback(async () => {
    setError(null);
    setScanning(true);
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
          selectedCamera ||
          formattedCameras.find((c) => c.label.toLowerCase().includes("back"))?.deviceId ||
          formattedCameras[0].deviceId;
        setSelectedCamera(cameraId);
        await startScanningWithCamera(cameraId);
      } else {
        setError("لا توجد كاميرا متاحة على هذا الجهاز");
        setScanning(false);
      }
    } catch (err: any) {
      console.error("Camera error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "تعذر الوصول للكاميرا. تأكد من منح صلاحية الكاميرا للمتصفح."
      );
      setScanning(false);
    }
  }, [selectedCamera, startScanningWithCamera]);

  useEffect(() => {
    if (open && !mountRef.current) {
      mountRef.current = true;
      startScanning();
    } else if (!open) {
      void stopScanning();
      setError(null);
      setCameras([]);
      setSelectedCamera(null);
      setRetryCount(0);
      mountRef.current = false;
    }
    return () => {
      void stopScanning();
    };
  }, [open, startScanning, stopScanning]);

  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (
        event.reason instanceof Error &&
        event.reason.name === 'AbortError' &&
        event.reason.message?.includes('play() request was interrupted')
      ) {
        event.preventDefault();
      }
    };

    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  }, []);

  const handleSwitchCamera = async () => {
    if (cameras.length === 0) return;
    const currentIndex = cameras.findIndex((c) => c.deviceId === selectedCamera);
    const nextIndex = (currentIndex + 1) % cameras.length;
    const nextCamera = cameras[nextIndex].deviceId;
    setSelectedCamera(nextCamera);

    await stopScanning();
    await startScanningWithCamera(nextCamera);
  };

  const handleRetry = () => {
    setRetryCount(0);
    setError(null);
    void stopScanning();
    setTimeout(() => {
      startScanning();
    }, 500);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl dark:bg-zinc-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground">مسح QR Code</h2>
          <button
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
            {error}
            {retryCount < 2 && (
              <button
                type="button"
                onClick={handleRetry}
                className="mt-2 text-xs text-[#0059b3] underline hover:text-[#004a99]"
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

        {cameras.length > 1 && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={handleSwitchCamera}
              className="flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <CameraOff className="h-4 w-4" />
              تبديل الكاميرا
            </button>
          </div>
        )}

        <div className="mt-4 flex justify-center">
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
