'use client'

import { toast } from 'sonner'
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

export type SmartRoleId =
  | 'admin'
  | 'magasinier'
  | 'comptable'
  | 'superviseur'
  | 'vendeur_pda'

export type WorkspaceUiMode = 'smart' | 'classic'

export interface TelegramAlertEvent {
  id: string
  timestamp: string
  type: 'SUPP_TICKET' | 'REMISE_EXCEPTIONNELLE' | 'CHEQUE_IMPAYE' | 'ECART_STOCK' | 'CLOTURE_VENDEUR'
  severity: 'critical' | 'warning' | 'info'
  title: string
  message: string
  agency: string
  user: string
  sentToTelegram: boolean
}

const ALERTS_STORAGE_KEY = 'salges_telegram_smart_alerts_v1'
const ROLE_STORAGE_KEY = 'salges_active_smart_role_v1'
const MODE_STORAGE_KEY = 'salges_workspace_ui_mode_v1'

export const SEED_TELEGRAM_ALERTS: TelegramAlertEvent[] = [
  {
    id: 'TG-904',
    timestamp: '17/10/2026 16:42',
    type: 'CHEQUE_IMPAYE',
    severity: 'critical',
    title: '🚨 Chèque Impayé Détecté (#CHQ-884120)',
    message:
      'Client: SUPERMARCHÉ RIF (Code 1402) — Montant: 8 450,00 DH. Solde crédit débité automatiquement + Crédit client BLOQUÉ + Notification envoyée au vendeur 105:SAID KENCHOUR.',
    agency: '105:SAID KENCHOUR',
    user: 'Comptable (Guichet)',
    sentToTelegram: true,
  },
  {
    id: 'TG-903',
    timestamp: '17/10/2026 15:18',
    type: 'ECART_STOCK',
    severity: 'critical',
    title: '⚠️ Écart Inventaire Soir Dépassant le Plafond',
    message:
      'Camion 235:BACHAOU MOHAMED — Écart de -14 unités sur [1022 CENTRALE JIBI *24] (Valeur: -39,20 DH). Validation bloquée en attente du superviseur.',
    agency: '235:BACHAOU MOHAMED',
    user: 'Magasinier Quai',
    sentToTelegram: true,
  },
  {
    id: 'TG-902',
    timestamp: '17/10/2026 12:05',
    type: 'SUPP_TICKET',
    severity: 'warning',
    title: '🗑️ Suppression Facture Terrain (Supp.Ticket)',
    message:
      'Ticket BL #BL-2026-09841 (1 240,00 DH) annulé sur PDA par 105:SAID KENCHOUR chez Épicerie Al Amal (Secteur Beni Enssar).',
    agency: '105:SAID KENCHOUR',
    user: '105:SAID KENCHOUR',
    sentToTelegram: true,
  },
  {
    id: 'TG-901',
    timestamp: '17/10/2026 10:30',
    type: 'REMISE_EXCEPTIONNELLE',
    severity: 'warning',
    title: '🏷️ Remise Exceptionnelle Accordée (> 5%)',
    message:
      'Remise de 8.5% appliquée sur 48 cartons [1010 LP SALIM ELO 47CL] pour Café Central Nador.',
    agency: '027:ABDELAILAH BOUKATCHA',
    user: '027:ABDELAILAH BOUKATCHA',
    sentToTelegram: true,
  },
]

export function getTelegramAlerts(): TelegramAlertEvent[] {
  if (typeof window === 'undefined') return SEED_TELEGRAM_ALERTS
  try {
    const raw = window.localStorage.getItem(ALERTS_STORAGE_KEY)
    if (!raw) {
      safeLocalStorageSetItem(ALERTS_STORAGE_KEY, JSON.stringify(SEED_TELEGRAM_ALERTS))
      return SEED_TELEGRAM_ALERTS
    }
    return JSON.parse(raw)
  } catch {
    return SEED_TELEGRAM_ALERTS
  }
}

export function triggerTelegramSmartAlert(
  alert: Omit<TelegramAlertEvent, 'id' | 'timestamp' | 'sentToTelegram'>
): TelegramAlertEvent {
  const now = new Date()
  const timestamp = `${String(now.getDate()).padStart(2, '0')}/${String(
    now.getMonth() + 1
  ).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(
    2,
    '0'
  )}:${String(now.getMinutes()).padStart(2, '0')}`

  const newEvent: TelegramAlertEvent = {
    ...alert,
    id: `TG-${Math.floor(1000 + Math.random() * 9000)}`,
    timestamp,
    sentToTelegram: true,
  }

  if (typeof window !== 'undefined') {
    const current = getTelegramAlerts()
    const updated = [newEvent, ...current].slice(0, 50)
    safeLocalStorageSetItem(ALERTS_STORAGE_KEY, JSON.stringify(updated))
    window.dispatchEvent(new CustomEvent('salges-telegram-alert', { detail: newEvent }))

    const savedBotToken = window.localStorage.getItem('salges_telegram_bot_token') || ''
    const savedChatId = window.localStorage.getItem('salges_telegram_chat_id') || ''
    fetch('/api/telegram/alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newEvent,
        botToken: savedBotToken,
        chatId: savedChatId,
      }),
    }).catch(() => {
      // Offline or local mode fallback
    })
  }

  toast.info(`📲 Alerte Telegram envoyée : ${newEvent.title}`, {
    description: newEvent.message,
  })

  return newEvent
}

export function getSavedSmartRole(): SmartRoleId {
  if (typeof window === 'undefined') return 'admin'
  return (window.localStorage.getItem(ROLE_STORAGE_KEY) as SmartRoleId) || 'admin'
}

export function setSavedSmartRole(role: SmartRoleId) {
  if (typeof window === 'undefined') return
  safeLocalStorageSetItem(ROLE_STORAGE_KEY, role)
  window.dispatchEvent(
    new CustomEvent('salges-role-change', {
      detail: { role, mode: getSavedWorkspaceMode() },
    })
  )
}

export function getSavedWorkspaceMode(): WorkspaceUiMode {
  if (typeof window === 'undefined') return 'smart'
  return (window.localStorage.getItem(MODE_STORAGE_KEY) as WorkspaceUiMode) || 'smart'
}

export function setSavedWorkspaceMode(mode: WorkspaceUiMode) {
  if (typeof window === 'undefined') return
  safeLocalStorageSetItem(MODE_STORAGE_KEY, mode)
  window.dispatchEvent(
    new CustomEvent('salges-role-change', {
      detail: { role: getSavedSmartRole(), mode },
    })
  )
}
