---
description: قواعد ملزمة لاستنساخ وتكييف مكونات MS Access وفق معيار موديول achats وعمارة Next.js لمشروع SALGES
always_on: true
---

# قواعد تكييف مكونات MS Access - مشروع SALGES

عند التعامل مع أي استنساخ أو تكييف لشاشات، تقارير، استعلامات SQL، أو كود VBA من MS Access، يجب الالتزام التام بالقواعد التالية:

## 1. التكييف العصري (Next.js Achats Standard)
- **لا تطابق المظهر الكلاسيكي لـ Access:** لا تنقل التصميم الرمادي القديم؛ بل صمم واجهات Next.js عصرية مطابقة لأسلوب موديول المشتريات `components/achats/` (مثل `F32RendusAgenceView` و `F32RecapManquantsModal`).
- استخدم Tailwind CSS، والبطاقات الحديثة (Cards)، والمودالات التفاعلية (Dialogs/Modals)، والتبويبات السلسة بدلاً من نوافذ ورسائل Access القديمة.

## 2. فصل منطق الأعمال (The Engine Pattern)
- اعزل المنطق الحسابي والاستعلامات وأنواع البيانات في محرك TypeScript نقي بداخل `lib/` (على غرار `lib/msAccessReceptionsEngine.ts`).
- اربط الواجهة بالمحرك عبر React Hooks (`useMemo`, `useState`)، مع تحويل أحداث VBA إلى Event Handlers متناسقة.

## 3. المعايير والتسميات الصارمة
- **الحقول:** التزم بـ `designation` (اسم المادة)، `pu` / `unit_price` (سعر الوحدة)، `packaging_qty` (التعبئة)، وطرق الدفع `ESPECE`, `CHEQ/EFF`, `CREDIT`.
- **المبالغ المالية:** استخدم دالة `formatAmount` من `@/lib/utils` دائماً.
- **الوكالات:** استدعِ دائماً `getCurrentUserAgencies()` من `@/lib/user-agencies` وتجنب أي قيم ثابتة (Hardcoded).
- **قواعد البيانات:** راجع `lib/db/migrations/` و `supabase/migrations/` قبل كتابة جداول أو RPCs لتفادي التكرار.
- **الهوية:** اعتماد اسم وعلامة **SALGES** حصرياً.
- **فحص الأخطاء:** شغّل دائماً `npx tsc --noEmit` للتحقق من عدم وجود أي خطأ برمجي.
