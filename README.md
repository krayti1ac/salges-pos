<<<<<<< HEAD
# SALGES Mobile

Next.js app for SALGES Mobile (offline-capable).

## Setup
```bash
npm install
npm run dev
```

App runs on [http://localhost:3001](http://localhost:3001). Copy `.env.example` to `.env.local`, set Supabase keys, and set `POS_SESSION_SECRET` to a long random value in production.

## Verification
```bash
npm run typecheck
npm run lint
npm test
```

## Session/auth (P0)
- Signed `seller_session` cookie issued by server action; `proxy.ts` validates signature/expiry. Protected pages redirect to `/login?next=...`; protected API routes return `401 {"error":"Unauthorized","code":"INVALID_SESSION"}`.
- `/api/sales/sync` and other write-sensitive routes require a valid session and use server session identity (not client-supplied seller impersonation). Offline sync treats `401 INVALID_SESSION` as auth failure and prompts reconnect.
- `/api/telegram/alert` accepts `TELEGRAM_ALERT_WEBHOOK_SECRET` (`x-telegram-alert-secret`) or a valid seller session.
- `/settings` is accessible without session in development for PDA/device setup; protected by default in production. Override with `REQUIRE_SETTINGS_SESSION=true|false` after reviewing exposure.

## Auth policy decisions
- Set a strong production `POS_SESSION_SECRET`; never commit `.env.local`.
- Legacy/weak seed passwords in `authenticateSeller` are disabled by default. Set `ALLOW_LEGACY_SEED_PASSWORDS=true` only for controlled migration/testing where policy allows it.
- External integrations calling protected `/api/*` routes must use an explicit reviewed auth mechanism (webhook secret, signed token, or session).

## Testing notes
- Minimal Node contract tests live in `tests/` (`node --test`). Broader offline queue/idempotency/conflict and service-worker integration coverage is still needed.

## Deploy
Set production env vars (`NEXT_PUBLIC_SUPABASE_*`, `NEXT_PUBLIC_APP_URL`, `POS_SESSION_SECRET`, and any webhook/image-host vars). Run `npm run typecheck && npm run lint && npm run build`.
=======
# SALGES - Plateforme Intégrée de Distribution & Vente Directe Danone
## منظومة إدارة وتوزيع مبيعات دانون - الواجهة المركزية وتطبيق البائع الميداني

---

### 🌟 نظرة عامة على النظام (Architecture Overview)

تتكون منظومة **SALGES** من تطبيقين متكاملين يعملان معاً بشكل متزامن:

1. **`SALGES_Desktop` (بوابة الإدارة المركزية والـ ERP)**
   - **التقنيات:** Next.js 16 + React 19 + Tailwind v4 + Supabase + Shadcn UI
   - **المنفذ الافتراضي:** `http://localhost:3000`
   - **الوظائف:** إدارة المستودع المركزي، شحن وتفريغ الشاحنات، مطابقة عهدة السائقين، تقارير الحسابات والعمولات، إدارة العملاء والقطاعات، ومساعد ترحيل بيانات MS Access، وسندات إرجاع المصنع (BRU Danone)، ولوحة المؤشرات التنفيذية (KPIs)، وإدارة النسخ الاحتياطي.

2. **`SALGES_pos` (تطبيق الموزع ونقاط البيع الميدانية)**
   - **التقنيات:** Next.js 16 + PWA + IndexedDB Offline Mode + Web Bluetooth ESC/POS
   - **المنفذ الافتراضي:** `http://localhost:3001`
   - **الوظائف:** المبيعات المباشرة، الطلبيات المسبقة، الإرجاعات، التبديلات، المصروفات، المطابقة النقدية المسائية (Clôture Z)، جولة اليوم والتوجيه بالخرائط (GPS Tournée)، والطباعة الحرارية الميدانية (58mm / 80mm).

---

### 🚀 تشغيل وإدارة النظام (Démarrage & Outils)

- **تشغيل المنظومة بنقرة واحدة (التطوير):**
  قم بتشغيل الملف: `start-salges.bat`
  سيقوم بفتح خادمي التطبيق معاً وفتح المتصفح تلقائياً على المنافذ 3000 و 3001.

- **تشغيل وضع الإنتاج فائق السرعة (Production):**
  قم بتشغيل الملف: `start-salges-prod.bat`
  يبني تطبيقَي `SALGES_Desktop` و`SALGES_pos` في وضع الإنتاج ويشغّلهما على المنفذين `3000` و`3001`.

- **إيقاف المنظومة بنقرة واحدة:**
  قم بتشغيل الملف: `arreter-salges.bat`

- **النسخ الاحتياطي التلقائي بنقرة واحدة:**
  قم بتشغيل الملف: `backup-salges.bat`
  سيقوم بحفظ نسخة مؤرخة ومضغوطة من كافة قواعد البيانات المشتركة في مجلد `backups/`.

---

### 🔄 الدورة التشغيلية الموحدة وبنية الحفظ ثلاثية الطبقات

- **الدورة التشغيلية المتصلة (`Desktop ↔ POS`)**:
  `F15 Chargement (شحن الشاحنات)` ➔ `POS Mobile Offline/Hybrid (المبيعات، المصاريف، المرتجعات، Déchargement، Clôture Z)` ➔ `Clôture F16 / Guichet (المطابقة المسائية)` ➔ `R.Récup (الترحيل الصباحي)` ➔ `Stock Journalier H15 / T46 / T47`.
- **بنية الحفظ ثلاثية الطبقات (3-Tier Persistence)**:
  1. **محلي فوري بدون إنترنت**: `IndexedDB` + `SafeStorage` في المتصفح والهاتف.
  2. **حافلة JSON ذرية مشتركة (`shared-*.json`)**: كتابة محمية بأقفال الملفات مع نسخ احتياطي فوري `.bak` تضمن عمل Desktop وPOS معاً حتى بدون إنترنت.
  3. **جسر MS Access الحي (OLEDB للقراءة فقط) + سحابة Supabase**: دلتا تلقائية غير إتلافية من `CONTROL VENTES.accdb` مع مرآة سحابية لقاعدة Supabase عند الاتصال.

---

### 🗺️ جولات التوزيع الذكية والتوجيه الميداني (GPS Routing)

- قراءة إحداثيات GPS الحقيقية لـ 2,787 عميل.
- زر توجيه فوري **"توجيه GPS"** يفتح Google Maps أو Waze بلمسة واحدة للانتقال لمحل الزبون.
- زر فرز جغرافي يفرز عملاء الجولة من **الأقرب إلى الأبعد** مع إظهار المسافة بالكيلومتر والمتر.

---

### 📲 نظام التنبيهات الفورية للإدارة (Telegram Alerts)

- تنبيه لحظي عند إقفال المندوب ليومه موضحاً المبيعات والسيولة النقدية مع **تحذير فوري في حال وجود عجز نقدي (Manquant)**.
- إشعار فوري لفريق الصيانة عند تسجيل "ثلاجة معطلة / Panne Frigo" لسرعة التدخل.
- إشعار فوري عند إجراء مبيعات بالكريدي لعميل عليه ديون سابقة.

---

### 🥛 تواريخ الصلاحية وسند الإرجاع للمصنع (BRU Danone)

- طباعة سند الإرجاع الرسمي المعتمد لشركة دانون (**Bon de Retour Usine - BRU**) متضمناً أرقام الحصص (Lots)، وتواريخ الصلاحية (DLC)، وخانات التوقيع الثلاثية المعتمدة.
- أزرار سريعة وموحدة في تطبيق الموزع لتحديد سبب التلف (منتهي الصلاحية، كسر شحن، علبة منتفخة، تسريب الغطاء).

---

### 🛡️ طبقة حماية البيانات والنسخ الاحتياطي (Security & Backup)

- كتابة ذرية آمنة `writeJsonAtomically` مع نسخ احتياطي فوري `.bak` لمنع تلف ملفات البيانات.
- واجهة إدارة واسترجاع النسخ الاحتياطية من لوحة الإعدادات (`/admin/settings?tab=Sauvegarde`) مع إمكانية استرجاع أي نسخة سابقة بنقرة واحدة.
>>>>>>> 113620d (chore: add morning stock confirmation column and fix client update)
