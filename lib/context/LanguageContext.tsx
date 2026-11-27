"use client"

import { createContext, useContext, useEffect, useState } from "react"
import type { Language } from "@/lib/i18n/translations"
import { translations } from "@/lib/i18n/translations"
import { translateFrToAr, translateArToFr } from "@/lib/i18n/fr-ar-dictionary"
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

interface LanguageContextValue {
  language: Language
  isAr: boolean
  setLanguage: (lang: Language) => void
  t: (key: keyof typeof translations.ar) => string
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined)

const STORAGE_KEY = "salges_pos_language"

interface AppliedTranslation {
  lang: Language
  value: string
}

const origTextNodes = new WeakMap<Node, string>()
const origArTextNodes = new WeakMap<Node, string>()
const lastTranslatedNodes = new WeakMap<Node, AppliedTranslation>()
const origPlaceholders = new WeakMap<Element, string>()
const origArPlaceholders = new WeakMap<Element, string>()
const lastTranslatedPlaceholders = new WeakMap<Element, AppliedTranslation>()
const origTitles = new WeakMap<Element, string>()
const origArTitles = new WeakMap<Element, string>()
const lastTranslatedTitles = new WeakMap<Element, AppliedTranslation>()

const HAS_ARABIC_RE = /[\u0600-\u06FF]/

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("ar")

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem("salges_language")
      if (stored === "ar" || stored === "fr") {
        setLanguageState(stored)
      }
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr"

    if (typeof document === "undefined" || !document.body) return
    const isAr = language === "ar"
    let isUpdating = false

    const applyTranslation = () => {
      const targetRoot = document.body
      if (!targetRoot || isUpdating) return
      isUpdating = true
      try {
        const walker = document.createTreeWalker(targetRoot, NodeFilter.SHOW_TEXT, {
          acceptNode(node) {
            const parentEl = node.parentElement
            if (!parentEl) return NodeFilter.FILTER_REJECT
            const parentTag = parentEl.tagName
            if (
              parentTag === "SCRIPT" ||
              parentTag === "STYLE" ||
              parentTag === "NOSCRIPT" ||
              parentTag === "CODE" ||
              parentTag === "PRE" ||
              parentTag === "TEXTAREA" ||
              parentTag === "INPUT" ||
              parentEl.closest("svg, [data-no-translate='true']")
            ) {
              return NodeFilter.FILTER_REJECT
            }
            if (
              parentEl.closest("tbody") &&
              !parentEl.closest("button") &&
              !parentEl.closest("td[colspan]")
            ) {
              return NodeFilter.FILTER_REJECT
            }
            return NodeFilter.FILTER_ACCEPT
          },
        })
        let node: Node | null = walker.nextNode()
        while (node) {
          const val = node.nodeValue || ""
          if (val.trim()) {
            const last = lastTranslatedNodes.get(node)
            if (isAr) {
              if (!last || last.lang !== "ar" || val !== last.value) {
                const origAr = origArTextNodes.get(node)
                if (origAr && last?.lang === "fr" && val === last.value) {
                  lastTranslatedNodes.set(node, { lang: "ar", value: origAr })
                  if (node.nodeValue !== origAr) {
                    node.nodeValue = origAr
                  }
                } else {
                  const baseFr = !HAS_ARABIC_RE.test(val) ? val : (origTextNodes.get(node) ?? val)
                  const translated = translateFrToAr(baseFr)
                  if (translated !== val) {
                    if (!HAS_ARABIC_RE.test(val)) {
                      origTextNodes.set(node, val)
                    }
                    lastTranslatedNodes.set(node, { lang: "ar", value: translated })
                    if (node.nodeValue !== translated) {
                      node.nodeValue = translated
                    }
                  }
                }
              }
            } else {
              if (!last || last.lang !== "fr" || val !== last.value) {
                const orig = origTextNodes.get(node)
                if (orig && last?.lang === "ar" && node.nodeValue === last.value) {
                  if (node.nodeValue !== orig) {
                    node.nodeValue = orig
                  }
                  lastTranslatedNodes.delete(node)
                }
                const currentVal = node.nodeValue || ""
                if (HAS_ARABIC_RE.test(currentVal)) {
                  const frVal = translateArToFr(currentVal)
                  if (frVal !== currentVal) {
                    if (!origTextNodes.has(node)) {
                      origArTextNodes.set(node, currentVal)
                    }
                    lastTranslatedNodes.set(node, { lang: "fr", value: frVal })
                    node.nodeValue = frVal
                  }
                }
              }
            }
          }
          node = walker.nextNode()
        }

        const inputs = targetRoot.querySelectorAll("input[placeholder], textarea[placeholder]")
        inputs.forEach((el) => {
          if (el.closest("[data-no-translate='true']")) return
          const ph = el.getAttribute("placeholder") || ""
          if (!ph.trim()) return
          const lastPh = lastTranslatedPlaceholders.get(el)
          if (isAr) {
            if (!lastPh || lastPh.lang !== "ar" || ph !== lastPh.value) {
              const origArPh = origArPlaceholders.get(el)
              if (origArPh && lastPh?.lang === "fr" && ph === lastPh.value) {
                lastTranslatedPlaceholders.set(el, { lang: "ar", value: origArPh })
                if (ph !== origArPh) {
                  el.setAttribute("placeholder", origArPh)
                }
              } else {
                const basePh = !HAS_ARABIC_RE.test(ph) ? ph : (origPlaceholders.get(el) ?? ph)
                const translatedPh = translateFrToAr(basePh)
                if (translatedPh !== ph) {
                  if (!HAS_ARABIC_RE.test(ph)) {
                    origPlaceholders.set(el, ph)
                  }
                  lastTranslatedPlaceholders.set(el, { lang: "ar", value: translatedPh })
                  if (ph !== translatedPh) {
                    el.setAttribute("placeholder", translatedPh)
                  }
                }
              }
            }
          } else {
            if (!lastPh || lastPh.lang !== "fr" || ph !== lastPh.value) {
              const origPh = origPlaceholders.get(el)
              if (origPh && lastPh?.lang === "ar" && ph === lastPh.value) {
                if (ph !== origPh) {
                  el.setAttribute("placeholder", origPh)
                }
                lastTranslatedPlaceholders.delete(el)
              }
              const currentPh = el.getAttribute("placeholder") || ""
              if (HAS_ARABIC_RE.test(currentPh)) {
                const frPh = translateArToFr(currentPh)
                if (frPh !== currentPh) {
                  if (!origPlaceholders.has(el)) {
                    origArPlaceholders.set(el, currentPh)
                  }
                  lastTranslatedPlaceholders.set(el, { lang: "fr", value: frPh })
                  el.setAttribute("placeholder", frPh)
                }
              }
            }
          }
        })

        const titledEls = targetRoot.querySelectorAll("[title]")
        titledEls.forEach((el) => {
          if (el.closest("[data-no-translate='true']")) return
          const ttl = el.getAttribute("title") || ""
          if (!ttl.trim()) return
          const lastTtl = lastTranslatedTitles.get(el)
          if (isAr) {
            if (!lastTtl || lastTtl.lang !== "ar" || ttl !== lastTtl.value) {
              const origArTtl = origArTitles.get(el)
              if (origArTtl && lastTtl?.lang === "fr" && ttl === lastTtl.value) {
                lastTranslatedTitles.set(el, { lang: "ar", value: origArTtl })
                if (ttl !== origArTtl) {
                  el.setAttribute("title", origArTtl)
                }
              } else {
                const baseTtl = !HAS_ARABIC_RE.test(ttl) ? ttl : (origTitles.get(el) ?? ttl)
                const translatedTtl = translateFrToAr(baseTtl)
                if (translatedTtl !== ttl) {
                  if (!HAS_ARABIC_RE.test(ttl)) {
                    origTitles.set(el, ttl)
                  }
                  lastTranslatedTitles.set(el, { lang: "ar", value: translatedTtl })
                  if (ttl !== translatedTtl) {
                    el.setAttribute("title", translatedTtl)
                  }
                }
              }
            }
          } else {
            if (!lastTtl || lastTtl.lang !== "fr" || ttl !== lastTtl.value) {
              const origTtl = origTitles.get(el)
              if (origTtl && lastTtl?.lang === "ar" && ttl === lastTtl.value) {
                if (ttl !== origTtl) {
                  el.setAttribute("title", origTtl)
                }
                lastTranslatedTitles.delete(el)
              }
              const currentTtl = el.getAttribute("title") || ""
              if (HAS_ARABIC_RE.test(currentTtl)) {
                const frTtl = translateArToFr(currentTtl)
                if (frTtl !== currentTtl) {
                  if (!origTitles.has(el)) {
                    origArTitles.set(el, currentTtl)
                  }
                  lastTranslatedTitles.set(el, { lang: "fr", value: frTtl })
                  el.setAttribute("title", frTtl)
                }
              }
            }
          }
        })
      } finally {
        isUpdating = false
      }
    }

    applyTranslation()

    let rafId: number | null = null
    const observer = new MutationObserver((mutations) => {
      const hasExternalChange = mutations.some((m) => {
        if (m.type === "childList") return true
        if (m.type === "characterData") {
          const entry = lastTranslatedNodes.get(m.target)
          return !entry || entry.lang !== language || m.target.nodeValue !== entry.value
        }
        if (m.type === "attributes" && m.target instanceof Element) {
          if (m.attributeName === "title") {
            const entry = lastTranslatedTitles.get(m.target)
            return !entry || entry.lang !== language || m.target.getAttribute("title") !== entry.value
          }
          if (m.attributeName === "placeholder") {
            const entry = lastTranslatedPlaceholders.get(m.target)
            return !entry || entry.lang !== language || m.target.getAttribute("placeholder") !== entry.value
          }
        }
        return false
      })
      if (!hasExternalChange || rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        applyTranslation()
      })
    })
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["title", "placeholder"],
      subtree: true,
    })

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      observer.disconnect()
    }
  }, [language])

  const setLanguage = (lang: Language) => {
    setLanguageState(lang)
    try {
      safeLocalStorageSetItem(STORAGE_KEY, lang)
    } catch {
      // ignore
    }
    document.documentElement.lang = lang
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr"
  }

  const t = (key: keyof typeof translations.ar) => {
    return translations[language]?.[key] || translations.ar[key] || key
  }

  return (
    <LanguageContext.Provider value={{ language, isAr: language === "ar", setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useLanguage() {
  const context = useContext(LanguageContext)
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider")
  }
  return context
}
