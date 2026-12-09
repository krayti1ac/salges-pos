"use client"

import { useEffect } from "react"
import { registerServiceWorker, unregisterServiceWorker } from "@/lib/pwa/registerServiceWorker"
import { initializeOfflineData } from "@/lib/offline/syncManager"
import { useSeller } from "@/lib/context/SellerContext"
import { APP_VERSION, APP_BUILD_NUMBER } from "@/lib/app-version"

export default function SWRegistrar() {
  const { seller, agency } = useSeller()

  useEffect(() => {
    const isDev = process.env.NODE_ENV !== "production"
    if (isDev) {
      void unregisterServiceWorker()
      if (typeof window !== "undefined" && "caches" in window) {
        caches.keys().then((keys) => { keys.forEach((key) => caches.delete(key)) }).catch(() => {})
      }
      return
    }

    const checkServerVersionAndSW = async () => {
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration()
          await reg?.update()
        }
        const res = await fetch("/api/version", { cache: "no-store" })
        if (!res.ok) return
        const data = (await res.json()) as { version?: string; build?: number }
        if (
          data?.version &&
          (data.version !== APP_VERSION || Number(data.build || 0) > APP_BUILD_NUMBER)
        ) {
          window.location.reload()
        }
      } catch {
        // ignore offline check failures
      }
    }

    void registerServiceWorker().then((res) => {
      if (res.status !== "registered") return
      if (!("serviceWorker" in navigator)) return
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return
        let reloadedForUpdate = false
        const activateWaiting = () => {
          const waiting = reg.waiting
          if (waiting) waiting.postMessage({ type: "SKIP_WAITING" })
        }
        const reloadOnController = () => {
          if (!reloadedForUpdate) {
            reloadedForUpdate = true
            window.location.reload()
          }
        }
        reg.addEventListener("updatefound", () => {
          const next = reg.installing
          if (!next) return
          next.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) {
              activateWaiting()
            }
          })
        })
        if (navigator.serviceWorker.controller) {
          activateWaiting()
          navigator.serviceWorker.addEventListener("controllerchange", reloadOnController)
        }
      }).catch(() => {})
      void checkServerVersionAndSW()
    })

    const onOnline = () => {
      void checkServerVersionAndSW()
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkServerVersionAndSW()
      }
    }
    window.addEventListener("online", onOnline)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("online", onOnline)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  useEffect(() => {
    if (seller?.id && agency?.id) {
      void initializeOfflineData(seller.id, agency.id)
    }
  }, [seller?.id, agency?.id])

  return null
}
