"use client"

import { useEffect } from "react"
import { registerServiceWorker, unregisterServiceWorker } from "@/lib/pwa/registerServiceWorker"
import { initializeOfflineData } from "@/lib/offline/syncManager"
import { useSeller } from "@/lib/context/SellerContext"
import { toast } from "sonner"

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

    void registerServiceWorker().then((res) => {
      if (res.status !== "registered") return
      if (!("serviceWorker" in navigator)) return
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return
        reg.addEventListener("updatefound", () => {
          const next = reg.installing
          if (!next) return
          next.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) {
              toast.message("Mise à jour disponible", {
                description: "Rechargez l'application pour appliquer la nouvelle version.",
                duration: 8000,
              })
            }
          })
        })
      }).catch(() => {})
    })
  }, [])

  useEffect(() => {
    if (seller?.id && agency?.id) {
      void initializeOfflineData(seller.id, agency.id)
    }
  }, [seller?.id, agency?.id])

  return null
}
