"use client"

import React, { createContext, useContext, useEffect, useState, useCallback } from "react"
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

export type ThemeMode = "light" | "dark"

interface ThemeContextType {
  theme: ThemeMode
  isDark: boolean
  toggleTheme: () => void
  setTheme: (mode: ThemeMode) => void
}

const ThemeContext = createContext<ThemeContextType>({
  theme: "light",
  isDark: false,
  toggleTheme: () => {},
  setTheme: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light")
  const [mounted, setMounted] = useState(false)

  // Initialize theme from localStorage on client
  useEffect(() => {
    setMounted(true)
    try {
      const savedTheme = localStorage.getItem("salges_pos_theme") as ThemeMode | null
      if (savedTheme === "dark" || savedTheme === "light") {
        setThemeState(savedTheme)
        if (savedTheme === "dark") {
          document.documentElement.classList.add("dark")
        } else {
          document.documentElement.classList.remove("dark")
        }
      } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        setThemeState("dark")
        document.documentElement.classList.add("dark")
      }
    } catch {}
  }, [])

  const applyTheme = useCallback((newTheme: ThemeMode) => {
    setThemeState(newTheme)
    try {
      safeLocalStorageSetItem("salges_pos_theme", newTheme)
      if (newTheme === "dark") {
        document.documentElement.classList.add("dark")
      } else {
        document.documentElement.classList.remove("dark")
      }
    } catch {}
  }, [])

  const toggleTheme = useCallback(() => {
    applyTheme(theme === "dark" ? "light" : "dark")
  }, [theme, applyTheme])

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === "dark",
        toggleTheme,
        setTheme: applyTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}

