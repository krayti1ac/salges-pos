---
name: salges-ms-access-migrator
description: >-
  دليل وقواعد دمج وترحيل مكونات وقواعد بيانات واستعلامات MS Access إلى مشروع SALGES،
  مع تحويلها إلى مكونات Next.js عصرية مطابقة لمعايير موديول achats، وتجنب الأخطاء الشائعة.
---

# دليل ومهارة استنساخ وتكييف مكونات MS Access لمشروع SALGES

تمثل هذه المهارة المرجع الإلزامي عند ترحيل أو تكييف أي شاشة، تقرير، كود VBA، أو استعلام SQL من **MS Access** إلى نسختي مشروع **SALGES** (`SALGES_pos` و `SALGES_Desktop`).

---

## 🎨 الرؤية التصميمية: تكييف عصري لا استنساخ بصري كلاسيكي
- **لا تطابق المظهر القديم:** يمنع محاكاة النوافذ الرمادية أو التخطيط المتقادم الخاص بـ MS Access.
- **المعيار المعتمد (Next.js Achats Standard):** تكييف المكونات لتطابق المظهر والأسلوب العصري المعتمد في موديول المشتريات `components/achats/` (مثل `F32RendusAgenceView.tsx` و `F32RecapManquantsModal.tsx`):
  - واجهات React عصرية مبنية بـ Tailwind CSS (Cards, Badges, Modals, Responsive Grids, Tabs).
  - استخدام أيقونات عصرية (Lucide React) وعناصر التصفية والبحث السريع.
  - نوافذ حوارية حديثة ومودالات بدلاً من رسائل `MsgBox` و `InputBox` الكلاسيكية.

---

## ⚙️ معمارية فصل منطق الأعمال (The Engine Pattern)

يجب تقسيم أي مكون Access إلى طبقتين منفصلتين تماماً:

### 1. محرك الأعمال النقي (Pure TypeScript Business Engine في `lib/`)
* اقتداءً بنموذج `lib/msAccessReceptionsEngine.ts`:
  - **الأنواع (Interfaces):** تمثيل جداول ورؤوس وتفاصيل Access بأنواع TypeScript واضحة وقوية.
  - **الاستعلامات (Queries):** تحويل استعلامات SQL ومعادلات التجميع إلى دوال نقية تقبل البيانات وتعيد النتائج المحسوبة.
  - **منطق VBA:** تحويل دوال ومعادلات VBA (مثل `nz()`، والعمليات الحسابية، وقواعد التحقق) إلى دوال مساعدة نقية وموثقة.

### 2. مكون الواجهة (Modern React / Next.js Component)
* استخدام `useMemo` للحسابات المشتقة، و `useState` لإدارة الفلاتر وحالات التحرير.
* تحويل أحداث VBA (مثل `Form_BeforeUpdate` أو أزرار الأوامر) إلى دوال تفاعلية (Event Handlers) مع إشعارات وبانرات عصرية (Banners/Toasts).

---

## ⚠️ أخطاء شائعة وقواعد إلزامية للنسختين

1. **تسميات الحقول المعتمدة:**
   - يمنع استخدام أسماء عامة (`name`، `price`، `cash`/`credit`).
   - الالتزام التام بـ: `designation`، `pu` أو `unit_price`، `packaging_qty`، وطرق الدفع `ESPECE`، `CHEQ/EFF`، `CREDIT`.

2. **عزل الوكالات والديناميكية (No Hardcoded Agencies):**
   - يمنع كتابة أرقام وكالات ثابتة في الفلاتر.
   - استخدام دالة `getCurrentUserAgencies()` من `@/lib/user-agencies` دائماً لدعم جميع الوكالات النشطة (16 وكالة).

3. **التكامل مع الـ Migrations وقواعد البيانات:**
   - فحص `lib/db/migrations/` و `supabase/migrations/` قبل إنشاء أي جداول أو RPCs لتفادي التكرار (مثل دالة `create_pda_sale` التي تخصم من `truck_inventory.stock`).

4. **التكامل مع النسختين (`SALGES_pos` و `SALGES_Desktop`):**
   - في `SALGES_Desktop`: دمج الواجهات في `SalgesDesktopShell.tsx` والتبويبات المعرفة في `menu-permissions-tree.ts`.
   - استخدام دالة `formatAmount` من `@/lib/utils` لجميع المبالغ.
   - اعتماد هوية وعلامة **SALGES** حصرياً دون أي تسميات قديمة.

5. **فحص الأنواع البرمجية:**
   - تشغيل `npx tsc --noEmit` بعد كل عملية لضمان انعدام الأخطاء تماماً (0 TypeScript Errors).
