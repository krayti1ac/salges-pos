"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode"
import { X, Camera, CameraOff, Volume2, VolumeX, Flashlight, CheckCircle2 } from "lucide-react"

interface FastBarcodeScannerProps {
  open: boolean
  onClose: () => void
  onScan: (decodedText: string) => void
  isAr?: boolean
  recentScanLabel?: string | null
}

interface CameraDevice {
  deviceId: string
  label: string
}

/**
 * Plays a clean synthesizer "beep" via Web Audio API without needing external audio files.
 */
function playBeepSound() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioContextClass) return
    const ctx = new AudioContextClass()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = "sine"
    osc.frequency.setValueAtTime(880, ctx.currentTime) // High A note

    gain.gain.setValueAtTime(0.15, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start()
    osc.stop(ctx.currentTime + 0.12)
  } catch {
    // Audio context may be restricted by browser policy before first interaction
  }
}

export default function FastBarcodeScanner({
  open,
  onClose,
  onScan,
  isAr = true,
  recentScanLabel,
}: FastBarcodeScannerProps) {
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cameras, setCameras] = useState<CameraDevice[]>([])
  const [selectedCamera, setSelectedCamera] = useState<string | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [scanCount, setScanCount] = useState(0)
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null)

  const scannerRef = useRef<Html5Qrcode | null>(null)
  const lastScanTimestamp = useRef<number>(0)
  const lastScannedText = useRef<string>("")
  const barcodeInFrameRef = useRef(false)
  const containerId = "fast-barcode-reader"

  const stopScanning = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop()
      } catch {}
      try {
        scannerRef.current.clear()
      } catch {}
      scannerRef.current = null
    }
    setScanning(false)
  }, [])

  const handleBarcodeDetected = useCallback(
    (decodedText: string) => {
      const now = Date.now()
      // Prevent accidental rapid duplicate scans of the exact same product within 1.4 seconds
      if (
        decodedText === lastScannedText.current &&
        now - lastScanTimestamp.current < 1400
      ) {
        return
      }

      lastScanTimestamp.current = now
      lastScannedText.current = decodedText

      if (soundEnabled) {
        playBeepSound()
      }

      // Haptic feedback
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        try {
          navigator.vibrate(60)
        } catch {}
      }

      setScanCount((c) => c + 1)
      setLastScannedCode(decodedText)
      onScan(decodedText)
    },
    [onScan, soundEnabled]
  )

  const startScanningWithCamera = useCallback(
    async (cameraId: string) => {
      setError(null)
      setScanning(true)

      const formatsToSupport = [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.QR_CODE,
      ]

      const html5QrCode = new Html5Qrcode(containerId, {
        formatsToSupport,
        verbose: false,
      })
      scannerRef.current = html5QrCode

      try {
        await html5QrCode.start(
          cameraId,
          {
            fps: 15,
            qrbox: { width: 280, height: 160 }, // Wide rectangular box tailored for FMCG 1D barcodes
            aspectRatio: 1.777778,
          },
          (decodedText) => {
            // Edge-trigger: fire only once per barcode presentation. The failure
            // callback resets the latch when the barcode leaves the frame, so a
            // code held in view no longer re-fires onScan (and its "not found"
            // toast) endlessly.
            if (barcodeInFrameRef.current) return
            barcodeInFrameRef.current = true
            handleBarcodeDetected(decodedText)
          },
          () => {
            // Frame scanned with no barcode - reset the latch so the next
            // presentation of a barcode is detected again.
            barcodeInFrameRef.current = false
          }
        )
      } catch (err) {
        console.error("Camera scanner error:", err)
        setError(
          err instanceof Error
            ? err.message
            : isAr
            ? "تعذر تشغيل الكاميرا"
            : "Erreur d'accès caméra"
        )
        setScanning(false)
      }
    },
    [handleBarcodeDetected, isAr]
  )

  const startScanning = useCallback(async () => {
    setError(null)
    setScanning(true)

    try {
      const cameraDevices = await Html5Qrcode.getCameras()
      const formattedCameras: CameraDevice[] = cameraDevices.map((device) => ({
        deviceId: device.id,
        label: device.label || `Camera ${device.id}`,
      }))
      setCameras(formattedCameras)

      if (formattedCameras.length > 0) {
        // Prefer back camera for scanning
        const backCam = formattedCameras.find(
          (c) =>
            c.label.toLowerCase().includes("back") ||
            c.label.toLowerCase().includes("arrière") ||
            c.label.toLowerCase().includes("environment")
        )
        const cameraId = selectedCamera || backCam?.deviceId || formattedCameras[0].deviceId
        setSelectedCamera(cameraId)
        await startScanningWithCamera(cameraId)
      } else {
        setError(isAr ? "لا توجد كاميرا متصلة" : "Aucune caméra détectée")
        setScanning(false)
      }
    } catch (err) {
      console.error("Camera list error:", err)
      setError(
        err instanceof Error
          ? err.message
          : isAr
          ? "يرجى منح إذن استخدام الكاميرا"
          : "Veuillez autoriser l'accès à la caméra"
      )
      setScanning(false)
    }
  }, [selectedCamera, startScanningWithCamera, isAr])

  useEffect(() => {
    if (open) {
      setScanCount(0)
      setLastScannedCode(null)
      barcodeInFrameRef.current = false
      startScanning()
    } else {
      void stopScanning()
      setError(null)
      setCameras([])
      setSelectedCamera(null)
    }
    return () => {
      void stopScanning()
    }
  }, [open, startScanning, stopScanning])

  const handleSwitchCamera = async () => {
    if (cameras.length <= 1) return
    const currentIndex = cameras.findIndex((c) => c.deviceId === selectedCamera)
    const nextIndex = (currentIndex + 1) % cameras.length
    const nextCamera = cameras[nextIndex].deviceId
    setSelectedCamera(nextCamera)

    await stopScanning()
    await startScanningWithCamera(nextCamera)
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-xs font-sans">
      <div className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-zinc-800 p-4 shadow-2xl flex flex-col text-white">
        {/* Top Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h3 className="text-sm font-bold tracking-tight">
              {isAr ? "ماسح باركود المنتجات (EAN-13)" : "Scanner Code-Barres Danone"}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition"
              title={soundEnabled ? "كتم الصوت" : "تفعيل الصوت"}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4 text-emerald-400" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Video Viewport Container */}
        <div className="relative my-3 w-full overflow-hidden rounded-xl bg-black border border-zinc-800 shadow-inner">
          <div
            id={containerId}
            className="w-full"
            style={{ minHeight: "240px" }}
          />

          {/* Laser Guide Line overlay */}
          {scanning && !error && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-center">
              <div className="h-0.5 w-[80%] bg-red-500 shadow-[0_0_8px_#ef4444] animate-pulse" />
            </div>
          )}
        </div>

        {/* Live Feedback Toast if product scanned */}
        {recentScanLabel && (
          <div className="mb-2.5 p-2 rounded-xl bg-emerald-950/80 border border-emerald-600/60 text-emerald-200 text-xs flex items-center justify-between animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center gap-2 truncate">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="font-semibold truncate">{recentScanLabel}</span>
            </div>
            <span className="text-[10px] font-mono bg-emerald-900 px-1.5 py-0.5 rounded text-emerald-300 shrink-0">
              +1
            </span>
          </div>
        )}

        {/* Error Notification */}
        {error && (
          <div className="mb-3 rounded-xl bg-red-950/80 border border-red-800 p-2.5 text-center text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Scanning Instructions & Tally */}
        <div className="flex items-center justify-between text-[11px] text-zinc-400 pb-2">
          <span>{isAr ? "وجّه الكاميرا نحو باركود الصندوق أو العلبة" : "Pointez vers le code-barres du produit"}</span>
          <span className="font-mono font-bold text-sky-400 bg-sky-950/60 px-2 py-0.5 rounded border border-sky-800">
            {isAr ? `${scanCount} مادة` : `${scanCount} art.`}
          </span>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
          {cameras.length > 1 && (
            <button
              type="button"
              onClick={handleSwitchCamera}
              className="flex-1 py-2 rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition active:scale-95"
            >
              <CameraOff className="h-3.5 w-3.5 text-zinc-400" />
              <span>{isAr ? "تبديل الكاميرا" : "Changer caméra"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-[#2196f3] hover:bg-[#1e88e5] text-white font-bold text-xs shadow-md transition active:scale-95"
          >
            {isAr ? "إتمام والعودة للسلة" : "Terminer et voir le panier"}
          </button>
        </div>
      </div>
    </div>
  )
}

