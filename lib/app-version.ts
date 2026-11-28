// AUTO-GENERATED FILE BY scripts/auto-version.mjs — DO NOT EDIT MANUALLY
export interface AppVersionHistoryEntry {
  version: string
  build: number
  bumpType: 'initial' | 'patch' | 'minor' | 'major' | 'deploy'
  date: string
  deployId?: string
  summary: string
}

export const APP_VERSION = "3.0.7"
export const APP_BUILD_NUMBER = 8
export const APP_VERSION_UPDATED_AT = "2026-11-28"
export const APP_DEPLOY_ID = "git-commit"
export const APP_VERSION_HISTORY: AppVersionHistoryEntry[] = [
  {
    "version": "3.0.7",
    "build": 8,
    "bumpType": "patch",
    "date": "2026-11-28",
    "deployId": "git-commit",
    "summary": "تحديث تلقائي قبل الرفع إلى GitHub (1 ملف)"
  },
  {
    "version": "3.0.5",
    "build": 6,
    "bumpType": "patch",
    "date": "2026-11-27",
    "deployId": "git-commit",
    "summary": "تحديث تلقائي قبل الرفع إلى GitHub (1 ملف)"
  },
  {
    "version": "3.0.3",
    "build": 4,
    "bumpType": "patch",
    "date": "2026-11-27",
    "deployId": "git-commit",
    "summary": "تحديث تلقائي قبل الرفع إلى GitHub (3 ملف)"
  },
  {
    "version": "3.0.1",
    "build": 2,
    "bumpType": "patch",
    "date": "2026-11-27",
    "deployId": "git-commit",
    "summary": "تحديث تلقائي قبل الرفع إلى GitHub (8 ملف)"
  },
  {
    "version": "3.0.0",
    "build": 1,
    "bumpType": "initial",
    "date": "2026-11-27",
    "deployId": "local",
    "summary": "تهيئة نظام التحديث التلقائي للنسخة"
  }
]
