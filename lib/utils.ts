import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatAmount(value: number | string | undefined | null): string {
  const n = typeof value === "number" ? value : parseFloat(String(value || 0))
  if (Number.isNaN(n)) return "0,00"
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "-"
  const digits = phone.replace(/\D/g, "")
  if (digits.length === 9 && digits.startsWith("0")) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 6)} ${digits.slice(6, 8)} ${digits.slice(8, 10)}`
  }
  return phone
}

export function formatDate(value: string | Date | undefined | null): string {
  if (!value) return "--/--/----"
  const raw = value instanceof Date ? value.toISOString() : String(value)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim())
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`
  }
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const yyyy = d.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}
