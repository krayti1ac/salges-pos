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
<<<<<<< HEAD
- **لا تطابق المظهر القديم:** يمنع محاكاة النوافذ الرمادية أو التخطيط المتقادم الخاص بـ MS Access.
- **المعيار المعتمد (Next.js Achats Standard):** تكييف المكونات لتطابق المظهر والأسلوب العصري المعتمد في موديول المشتريات `components/achats/` (مثل `F32RendusAgenceView.tsx` و `F32RecapManquantsModal.tsx`):
  - واجهات React عصرية مبنية بـ Tailwind CSS (Cards, Badges, Modals, Responsive Grids, Tabs).
  - استخدام أيقونات عصرية (Lucide React) وعناصر التصفية والبحث السريع.
  - نوافذ حوارية حديثة ومودالات بدلاً من رسائل `MsgBox` و `InputBox` الكلاسيكية.
=======
- **لا تطابق المظهر القديم:** يمنع محاكاة النوافذ الرمادية أو التخطيط المتقادم الخاص بـ MS Access (مثل ألوان `#d4d0c8` أو الحواف ثلاثية الأبعاد أو الخطوط الرديئة).
- **المعيار المعتمد (Next.js Achats Standard):** تكييف المكونات لتطابق المظهر والأسلوب العصري المعتمد في موديول المشتريات `components/achats/` ومجمل مشروع SALGES:
  - واجهات React عصرية مبنية بـ Tailwind CSS (Cards, Badges, Modals, Responsive Grids, Tabs).
  - استخدام أيقونات عصرية (Lucide React) وعناصر التصفية والبحث السريع.
  - نوافذ حوارية حديثة ومودالات بدلاً من رسائل `MsgBox` و `InputBox` الكلاسيكية.
- **تجاهل شريط التنقل الأفقي الكلاسيكي (Pas de barre horizontale "Modules :"):**
  - في MS Access، كانت النماذج تحتوي على شريط أزرار أفقي كلاسيكي للتنقل بين النماذج (`Modules : Articles & Produits | Familles | Commandes Tournées | Rendus & Facturation | Transferts Inter-Dépôts | Préparations Chargement | Réceptions Achats | Inventaire Frigo | Situation Matière | Avariés & Redressements | BL & Factures | Clôture Caisse Vendeur | Objectifs & Comparatifs | Emballages & Rendus`).
  - **يمنع تماماً إعادة بناء أو تكرار هذا الشريط الأفقي في النوافذ أو الشاشات المستوردة**؛ لأن جميع هذه الأقسام والروابط موجودة ومنظمة بالكامل في **القائمة الرأسية الجانبية (Menu vertical / Sidebar)** لتطبيق SALGES (`SalgesDesktopShell`).

---

## 🔄 قاعدة الدمج الذكي وتفادي الشاشات الموازية (Smart Merging & Deduplication)
- **مبدأ الدمج عند التشابه:** في حال وجود شاشة، نافذة، تقرير، أو استمارة في **SALGES** تؤدي غرضاً مشابهاً أو متقارباً لما يتم استنساخه أو ترحيله من MS Access:
  1. **يُمنع إنشاء نوافذ وشاشات موازية مكررة أو معزولة تؤدي لتشتت المستخدم.**
  2. **الدمج التكاملي (Deep Integration):** تُدمج الميزات، الحقول، والاستعلامات الخاصة بـ Access مباشرة في الشاشة أو المكون القائم في SALGES (مثال: دمج تقارير الاستلامات والفوارق في مركز تقارير موحد `Unified Report Hub` بدلاً من فتح نوافذ منبثقة متعددة).
  3. **توحيد حقول الإدخال والفلاتر:** استخدام نفس فلاتر التاريخ، الوكالة، والمورد، وتفادي تكرار نفس المدخلات في أكثر من نافذة.
  4. **دمج التبويبات وأنماط العرض:** إذا كان المكون الفرعي يمثل حالة خاصة لنفس المستند (مثل `Rendus` مقابل `Réception`)، يتم دمجه كنمط عرض (View Mode) أو تبويب داخلي سلس بنفس النمط البصري المتناسق.
  5. **قاعدة تجميع تقارير الفترات وتفادي تضخم القائمة الجانبية (Consolidated Period Reports Hub & Sidebar Slimming):**
     - في MS Access، كان المطورون ينشئون نماذج مستقلة متكررة لمجرد إدخال (التاريخ من / إلى) وفتح تقرير معين (مثلاً: نموذج لتحديد تاريخ تقرير الاستلامات، وآخر لتقرير المرتجعات، وثالث لتقرير الفوارق، ورابع لتقرير عائلات المنتجات).
     - **القاعدة الإلزامية:** يتم تجميع كافة التقارير التجميعية التي تعتمد على نفس فلتر الفترة (من تاريخ ... إلى تاريخ ...) في **شاشة أو نافذة موحدة لتقارير الفترات (Consolidated Period Reports Hub)**:
       - فلاتر فترة موحدة (Date Début / Date Fin) مع الحقول المشتركة (Fournisseur, Chauffeur, Agence).
       - بطاقات أو قائمة اختيارات عصرية (Report Selectors: Radio Cards أو Tabs) لتحديد التقرير المراد عرضه للمعاينة والطباعة والتصدير.
       - **حظر تضخيم القائمة الجانبية:** يُمنع إنشاء عناصر قائمة جانبية متعددة لكل تقرير فرعي، بل يُنشأ عنصر واحد جامع (مثل `États & Récapitulatifs`) يختصر على المستخدم الوصول لكافة التقارير في مكان واحد.
>>>>>>> 113620d (chore: add morning stock confirmation column and fix client update)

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
<<<<<<< HEAD
=======

6. **ديناميكية القوائم المنسدلة والربط بالجداول المرجعية (Standard Dropdowns Dynamiques & Référentiels):**
   - **يمنع منعاً باتاً الخيارات الثابتة (No Hardcoded Dropdowns):** أي قائمة منسدلة (`<select>` أو Combobox) تخص كياناً في النظام (وكالات، موردين، سائقين/مندوبين، زبناء، أصناف، تغليف، عهدة، طرق أداء، بنوك) يجب أن تقرأ بياناتها حصراً من جدول مرجعي حقيقي (Master Table) مدعوم بشاشة إدارة وتكوين.
   - **الربط مع شاشات الإدارة المخصصة:**
     - الوكالات والمستودعات ⬅️ `@/lib/user-agencies.ts` + `/admin/finance/agences`
     - الموردون ⬅️ `@/lib/user-suppliers.ts` + `/admin/fournisseurs`
     - السائقون ومسؤولو النقل ⬅️ `@/lib/user-chauffeurs.ts` + `/admin/personnel`
     - التغليف والعهدة ⬅️ `@/lib/user-emballages.ts` + `/admin/articles/emballages`
     - المواد والأصناف ⬅️ كتالوج الأصناف الموحد + `/admin/articles`
   - **الفلترة الذكية حسب سياق الشاشة (Context-Aware Filtering):**
     - في شاشات المشتريات والواردات: تصفية القوائم لإظهار فقط الوكالات المعتمدة للشراء (`isAchat: true`)، الموردين النشطين، وسائقي نقل المصانع (`usine_livreur`).
     - في شاشات البيع والتوزيع: تصفية القوائم لإظهار شاحنات ومندوبي الجولات (`camion` / `vendeur_tournee`).
   - **التحديث التفاعلي اللحظي (Reactive Events):** عند إضافة أو تعديل أو تفعيل أي عنصر في شاشة الإدارة، يجب إرسال أحداث مخصصة (`salges_*_updated` + `storage`) لتحديث القوائم المنسدلة في كافة الشاشات المفتوحة فورياً دون إعادة تحميل الصفحة.
   - **حماية البيانات التاريخية والأرشيف (Historical Fallback Preservation):** في حال تحميل فاتورة أو مستند تاريخي مسجل بقيمة لم تعد نشطة أو غير معتمدة حالياً، يمنع مسح القيمة أو جعل الحقل فارغاً، بل تُعرض القيمة القديمة ضمن خيارات القائمة مع شارة توضيحية خفيفة (مثلاً: `⚠️ [Nom] (Valeur historique)`).
   - **التعرف الديناميكي والمواءمة التلقائية (Dynamic Name Resolution & Auto-Aliasing):**
     - عند تغيير اسم كيان في شاشة إدارته (مثل `Depot` إلى `Depot_Boz`، أو `C.PLF` إلى `C.PLF2`)، يجب توفير دالة مواءمة (`resolveDisplayAgency`, `resolveDisplaySupplier`, `resolveDisplayChauffeur`, `resolveDisplayPackaging`, إلخ) مجمعة في `@/lib/master-dropdowns` تقوم بربط الاسم القديم بالاسم الجديد فوراً، وتحديث الوثائق المعروضة دون إظهار `(Non répertoriée)` أو تعطيل الحفظ.
   - **منع خطأ تجاوز السعة نهائياً (SafeStorage Engine & No QuotaExceededError):**
     - يمنع استخدام `localStorage.setItem` المباشر غير المحمي. يجب استخدام `safeLocalStorageSetItem` من `@/lib/safe-storage` دائماً، مع الحفظ القرصي المتزامن في ملفات الخادم (`shared-*.json`) عبر مسارات `/api/sync-*`.
   - **قاعدة فصل الأسعار التاريخية (Historical Price Integrity):**
     - تعديل أسعار المراجع في جداول الإعدادات يطبق **حصراً عند إنشاء وثيقة جديدة (`Ajouter`)**، ويمنع منعاً باتاً تعديل أسعار أو مجاميع الوثائق السابقة المسجلة في الأرشيف وقواعد البيانات.
   - **زر الإدارة السريع (`Gérer ↗`):** وضع رابط وصول سريع بجانب تسمية كل حقل رئيسي ينقل المستخدم بضغطة زر إلى شاشة الإدارة الخاصة بالجدول المرجعي.


7. **تجميع التقارير الدورية ومنع تضخم القائمة الجانبية (Consolidated Period Reports Hub & Sidebar Slimming):**
   - **القاعدة الذهبية:** عند ترحيل أو نسخ عدة تقارير تجميعية من MS Access تشترك في شاشة إدخال فترة زمنية (`DateDebut` إلى `DateFin`)، **يمنع منعاً باتاً إنشاء شاشات مستقلة متعددة أو إضافة روابط فرعية مكررة في القائمة الجانبية (Sidebar)**.
   - **بناء مجمع تقارير موحد (Consolidated Modal / Hub):**
     - يتم دمج كافة التقارير المتشابهة في نافذة أو واجهة موحدة واحدة (مثل `F32RecapReceptionsModal`).
     - توفير أزرار اختيار سريعة (Segmented Radio Cards / Tabs) في رأس النافذة تتيح للمستخدم تحديد نوع التقرير المطلوب معاينته وطباعته (مثال: `Par Article`، `Par Gamme`، `Manquants & Écarts`).
     - تحديث خيارات التصفية بذكاء حسب نوع التقرير المختار (مثلاً: إظهار قائمة الموردين لتقرير المواد، وإظهار قائمة السائقين لتقرير الفوارق والنواقص).
     - توفير أزرار تصدير موحدة إلى Excel و PDF / Print مع توليد الجداول والمجاميع الخاصة بالتقرير المختار بدقة.
   - **نقطة دخول واحدة في الواجهات:**
     - وضع زر وصول رئيسي واحد في شريط الأدوات (مثل `📊 États Périodiques (F32)`) يفتح المجمع مع إمكانية تمرير نوع التقرير الافتراضي (`initialReportType`).
     - الحفاظ على بساطة وأناقة القائمة الجانبية وشريط الأوامر دون ازدحام أو تشتيت للمستخدم.


8. **عزل وفصل شاشات الإحصائيات (Statistiques Ventes vs Statistiques Achats Isolation):**
   - **القاعدة الذهبية:** إحصائيات المبيعات (`Statistiques Ventes`) وإحصائيات المشتريات (`Statistiques Achats`) شاشتان مختلفتان وظيفياً وسياقياً، **ويمنع دمجها في شاشة واحدة بألسنة تبويب مختلطة مثل بقايا MS Access**.
   - **الاستقلالية التامة لكل موديول:**
     - شاشة إحصائيات المبيعات تقع في مسار مستقل (`/admin/statistiques/ventes` و `/admin/ventes/statistiques`) وتركز على العملاء، المندوبين، الجولات، القطاعات (`user-sectors`)، والأصناف المباعة وفوارق الأثمان.
     - شاشة إحصائيات المشتريات تقع في مسار مستقل (`/admin/statistiques/achats` و `/admin/achats/statistiques`) وتركز على الموردين، الاستلامات، الدفاتر ومستودعات الشراء، والخصومات الصناعية.
   - **التصميم العصري بـ Next.js و Tailwind CSS:**
     - الالتزام بنظام التصميم العصري للمشروع (بطاقات مؤشرات KPI، جداول حديثة مع فرز وتصدير فوري إلى Excel، ونظام ألوان متناسق مع الوضع الليلي والنهاري) وتجنب المظهر العتيق لـ MS Access.


9. **توحيد صيغة عرض التواريخ في كافة الشاشات والتقارير (jj/mm/aaaa - DD/MM/YYYY):**
   - **القاعدة الإلزامية:** يجب أن تظهر جميع التواريخ المعروضة في الجداول، والبطاقات، والمعاينات، والتقارير المطبوعة بصيغة موحدة قياسية: `jj/mm/aaaa` (اليوم/الشهر/السنة الكاملة: `DD/MM/YYYY`).
   - يمنع عرض التواريخ بصيغة قواعد البيانات الخام مثل `2026-11-02` أمام المستخدم.
   - استخدام دالة `formatDate(value)` المعرفة مركزياً في `@/lib/utils` لضمان تحويل أي صيغة تاريخ (ISO، Date، YYYY-MM-DD) إلى `02/11/2026` فوراً وبشكل متناسق 100%.


10. **اعتماد مصطلح 'Par Famille' بدلاً من 'Par Gamme' في كافة التقارير والواجهات:**
   - **القاعدة الإلزامية:** كل ما يُشار إليه في MS Access أو الاستعلامات بـ `Par Gamme` أو `Gamme` يُعتبر ويُعالج برمجياً ويُعرض للمستخدم دائماً بـ **`Par Famille` (Famille)**.
   - تقنياً: البيانات ترتبط بجدول العائلات `[T00 Familles]`، وحقل `[T00 Familles].Famille` وعمود `[T01 Articles].CodeFamille`.
   - يظهر التقرير في الواجهات والطباعة بعنوان: **`CONTROLE DES RENDUS PAR FAMILLE`**، وعمود التصنيف يحمل اسم **`Famille`**، وخيار التحديد هو **`Réception Par Famille (En qte / Litres)`**.


11. **معايير تقارير المقارنة الدورية بين فترتين (Comparatif des Réceptions par Famille - F32C):**
   - **القاعدة:** استعلامات المقارنة الدورية مثل `[F32C Comparatif des Réceptions (Gamme)]` تقارن بين فترتين مستقلتين: **الفترة المستهدفة (Période Cible - P1)** و**فترة المرجع المقابلة (Période Référence - P2)**.
   - **المتوسط اليومي (En Moyenne Journalière):** عند تفعيل هذا الخيار يتم تقسيم الكميات والمبالغ على عدد أيام كل فترة (`nbJoursP1` و `nbJoursP2`) لضمان مقارنة موضوعية ودقيقة حتى في حال اختلاف أطوال الفترتين.
   - **محاور المقارنة:**
     - خيار **Achats**: يقارن الكميات المستلمة الصافية (`Vnet1 vs Vnet2`)، والمبالغ المالية المفوترة (`VVNET1 vs VVNET2`)، ويحسب الفارق الصافي (`Écart DH`) ونسبة التطور والنمو (`Évolution %`).
     - خيار **Rendus (RC+RT)**: يقارن المرتجع التجاري (`RC`) والتقني (`RT`) ومجموع المرتجعات، مع نسبة الإرجاع من إجمالي الاستلام (`Taux de Rendu %`).
   - يتم دمج شاشة المقارنة كخيار رابع ضمن نافذة F32 المركزية مع تخصيص عناصر الإدخال ديناميكياً بدلاً من فتح شاشات منبثقة منفصلة.


12. **مصفوفة الاستلامات الشهرية حسب العائلة (Reception Par Mois - Par Famille):**
    - **القاعدة الإلزامية الصريحة:** عند استعراض استلامات السنة عبر أشهرها الـ 12 (من Janvier إلى Decembre)، يتم التجميع حصراً **حسب العائلة (Par Famille)** وليس حسب المقال الفردي (Article).
    - **الأنماط الحسابية الأربعة المدعومة:**
      1. **Commande:** إجمالي الكميات الخام المطلوبة والمستلمة لكل شهر عبر العائلات.
      2. **Ventes En Quantite:** الكميات الصافية المستلمة والمباعة (حساب: `Commande - Jetés`).
      3. **Ventes En Valeur:** القيمة المالية الصافية المحصلة بالدرهم المغربي (DH) بناء على أسعار الشراء الصافية.
      4. **Jetés:** حجم التوالف والمردودات المرمية (R.TECH + R.Comer) لكل شهر.
    - **التصميم والعرض:**
      - نموذج حوار مطابق لـ Access (عنوان أخضر `Reception Par Mois`، حقل السنة `Année`، قائمة الموردين، وإطار الخيارات الأربعة).
      - مصفوفة جدولية متكاملة بـ 12 عموداً شهرياً + عمود إجمالي السنة (`Total Annuel`) وسطر المجاميع العامة للمورد، مع دعم الطباعة المباشرة والتصدير الكامل إلى Excel.


13. **تقرير المشتريات بسعر البيع وهامش المساهمة (Achat Par Prix de Vente - F321 / R321):**
    - **الاستعلام وقاعدة البيانات:** استعلام `[R321 Recap Achat Prix vente]` المرتبط بـ `[T01 Articles]` مع الترتيب `[T01 Articles].ord` وتصفية المورد `Codefournisseur`.
    - **الحقول الأساسية المحسوبة:**
      - **Commande:** الكمية الإجمالية المطلوبة والمستلمة (`Cde`).
      - **Valeur (Prix Achat):** قيمة الشراء بسعر التكلفة الصافي (`CAchat`).
      - **Valeur (Prix Vente):** القيمة التقديرية بسعر البيع (`CVent`).
      - **Marge:** فارق الهامش الإجمالي (`CVent - CAchat`).
      - **% Contrib:** نسبة المساهمة المئوية في إجمالي النشاط (`% Contribution`).
    - **التجميع المزدوج الذكي (Dual Aggregation):**
      - الوضع الأساسي والمفضل: **Par Famille (تجميعي)** لتقديم رؤية استراتيجية واضحة لكل عائلة منتجات.
      - الوضع التفصيلي: **Par Article (تفصيلي)** لمطابقة أسطر تقرير MS Access الفردية لكل صنف.
      - تم دمجه مباشرة في مركز تقارير الاستلامات الموحد (`F32 Recap Hub`) عبر المعيار `?type=achat_prix_vente`.


14. **تطوير وتنسيق المكونات القائمة بدلاً من إنشاء شاشات جديدة (Enhance Existing Over Creating New):**
    - **القاعدة الذهبية الصريحة:** عند نسخ أو تقديم أي شاشة أو استعلام أو تقرير جديد من MS Access أو YCOM:
      - إذا كانت البيانات أو الوظيفة مشابهة أو متقاطعة مع ما هو موجود بالفعل في SALGES (مثل موديول المشتريات `achats`، مركز التقارير `recap`، أو مودال `F32`):
      - **يُمنع منعاً باتاً إنشاء صفحات جديدة أو شاشات موازية منعزلة تشتت المستخدم وتكرر عناصر الواجهة.**
    - **خطوات التحسين والتنسيق التكاملي:**
      1. **إثراء المكون القائم:** إضافة الحقول أو الاستعلامات الجديدة كأعمدة جديدة، أو كتبويب فرعي (Sub-Tab)، أو كنمط عرض إضافي (View Mode) داخل الشاشة القائمة نفسها.
      2. **توحيد الفلاتر والمدخلات:** استخدام نفس فلاتر البحث الحالية (المورد، التواريخ `jj/mm/aaaa`، الوكالة) وتجنب تكرار إدخالها.
      3. **توحيد التجميع الإداري:** اعتماد التجميع حسب العائلة **Par Famille** كعرض افتراضي نظيف ومختصر، مع زر تفريد تفصيلي **Par Article** عند الحاجة.
      4. **إلغاء البيانات المكررة بين البرامج القديمة:** تجميع الرؤى المتشابهة من Access و YCOM في لوحة موحدة واحدة تمنح المستخدم القوة والوضوح دون ازدواجية.


15. **تقرير مراقبة حركة التغليف والصناديق حسب السائق (Etat de Controle Mvt Emballages Par Chauffeur - f1000):**
    - **الاستعلام والمصدر:** استعلام حركة التغليف من جدول `[T32 Receptions  Entetes]`، مع التصفية بالفترة الزمنية `Datecommande Between [Datedebut] And [Datefin]` واشتراط الفواتير المعتمدة `Valider = Yes` وتجميع السائقين `GROUP BY CodeChauffeur`.
    - **الأعمدة والمقاييس (Consignation & Déconsignation):**
      - تتبع 6 فئات رئيسية للتغليف (`CASIER 24`، `D40 HAUT`، `C.PLF`، `Casier Tetra`، `PALETTE EN BOIS`، `C. A LAIT`).
      - لكل فئة تغليف 3 أعمدة أساسية:
        1. **Depart:** عدد الصناديق المستلمة ممتلئة مع الشاحنة (Consignation).
        2. **Retour:** عدد الصناديق الفارغة المرجعة مع السائق للمصنع (Déconsignation).
        3. **Ecart:** الفارق الصافي العالق في العهدة والذمة (`Depart - Retour`).
    - **التكامل التام مع المركز الموحد (Hub F32):**
      - تطبيقاً للقاعدة 14، تم دمجه كنمط عرض متكامل داخل مركز التقارير الموحد (`/admin/achats/recap?type=mvt_emballages`) دون شاشات منفصلة.
      - ربطه بجدول السائقين المرجعي وزر الإدارة السريع `Gérer ↗`، وتصديره كصفحة خامسة مستقلة في حزمة التدقيق `Pack Audit (5 Feuilles)`.


16. **دفتر يومية المشتريات التراكمي (Livre Journal des Achats - Grand Cumulatif Périodique):**
    - **المفهوم المحاسبي الصريح:** نظير يومية المبيعات (Journal des Ventes)، يمثل دفتر يومية المشتريات السجل المحاسبي والعملياتي الشامل لكافة فواتير الشراء المستلمة خلال فترة زمنية محددة (`Du [Date Début] Au [Date Fin]`) في **جدول تراكمي موحد (Dans un seul cumulatif)**.
    - **الأعمدة والمقاييس الأساسية:**
      1. **# (N° d'ordre):** الترتيب التسلسلي المحاسبي للفاتورة.
      2. **Date Facture:** تاريخ الفاتورة بصيغة `jj/mm/aaaa` الصارمة (القاعدة 9).
      3. **N° Facture:** رقم الفاتورة الصادر عن المصنع / المورد (ex: `26/1584558`).
      4. **N° BL / Bon Réception:** رقم سند الاستلام المرتبط.
      5. **Fournisseur:** كود واسم المورد.
      6. **Chauffeur / Livreur:** اسم السائق ومسؤول التسليم.
      7. **Montant Brut HT:** المبلغ الخام الإجمالي.
      8. **Remise Usine:** الخصومات الممنوحة من المصنع.
      9. **Net Facture (DH):** الصافي النهائي للفوترة.
      10. **CUMUL PROGRESSIF (DH):** الرصيد التراكمي المتصاعد سطر بسطر (Cumulative Running Total) حيث يتراكم كل سطر مع الأسطر السابقة، ليعطي في النهاية إجمالي المشتريات التراكمي الدقيق للفترة.
      11. **Statut:** شارة الاعتماد والمطابقة (`✓ Validée`).
    - **التكامل والتطبيق في SALGES:**
      - تم دمجه مباشرة في مركز تقارير المشتريات الموحد `F32 Recap Hub` عبر الخيار `Livre Journal des Achats (Grand Cumulatif)` مع دعم المسار السريع `?type=journal_achats`.
      - شريط أدوات لحظي: بحث سريع برقم الفاتورة أو المورد أو السائق، مع فلترة فورية حسب المورد أو إظهار كافة الموردين كافتراضي.
      - جدول تلخيص تحليلي يوضح حصة كل مورد من إجمالي المشتريات التراكمية (`% du Cumul`).
      - تصدير كامل إلى Excel وطباعة رسمية A4.


17. **مقارنة تالف الوكالة مع التالف المقبول من المصنع (Comparatif Des Jetés Agence / Jetés Acceptés par L'usine - R48):**
    - **الاستعلام والمصدر:**
      استعلام `[R48 Rendus Agence et Envoyes  (Jetés)/(article)]` مع جدول العائلات `[T00 Familles]` وجدول الأصناف `[T01 Articles]`، مع شرط تصفية الفوارق الحقيقية فقط:
      `HAVING (((Sum([VRagence]-[VVrenvoyer]))<>0));`
    - **الحقول المحسوبة بدقة:**
      1. **Gamme / Famille:** كود عائلة المنتجات واسمها.
      2. **Jetés Agence:** كمية التوالف المحسوبة بالوكالة `Sum([qteRAGENCE]/[UniteVente])`.
      3. **Jetés Usine:** كمية التوالف المقبولة والمعتمدة لدى المصنع `Sum([qteRenvoyer]/[UniteVente])`.
      4. **Ecart (Qte):** الفارق الصافي في الكميات `Sum(([QteRagence]-[QteRenvoyer])/[UniteVente])`.
      5. **Ecart (Valeur):** الفارق المالي الصافي بالدرهم `Sum([VRagence]-[VVrenvoyer])`.
    - **التكامل والتطبيق في SALGES:**
      - تم دمجه مباشرة في مركز تقارير المشتريات الموحد `F32 Recap Hub` كنمط تقرير مستقل `jetes_agence_usine` (R48)، مدعوماً بالمسار المباشر `?type=jetes_agence_usine`.
      - واجهة إدخال فترة مزدوجة مطابقة لنموذج Access: **Période Facturation** (من .. إلى) و **Période De Réception** (من .. إلى).
      - مطابقة تامة مع معطيات ناضور المرجعية الـ 49 عائلة، ومجموع فوارق نهائي مطابق للمصنع: **6 138,41 DH**.
      - خيار التصفية اللحظية لحجب الأسطر بدون فوارق، وتصدير مباشر إلى Excel، وإضافتها كورقة سادسة في حزمة التدقيق `Pack Audit (6 Feuilles)`.


18. **معالجة وإصدار الوضعية اليومية للمادة والتغليف (Traitement & Édition Situation Matière - F45 / R45):**
    - **المصدر ومعادلات MS Access الحسابية الصارمة:**
      - استمارة المعالجة: `[F45 Traitement situation Matiére]` مع حقلي التاريخ: `Date Traitement (DAT1)` و `Date Réception / Stock Veille (DAT2)`.
      - **معادلة رصيد المادة المخزنية (StockFin):**
        $$StockFin = StF + Rec - Man - degus - Vent - Jete - Abim - redressement$$
        - `StF`: رصيد اليوم السابق `[T45 Stocks]` بتاريخ `DateRecepStockVeille`.
        - `Rec`: مجموع استلامات المصنع الواردة `[T32 Receptions Détails].QteTotal`.
        - `Man`: مجموع النواقص المسجلة على استلام المصنع `[T32 Receptions Détails].qtesupp`.
        - `degus`: كميات التذوق المجانية الموزعة عبر الجولة الخاصة `999998` (`Afacturer = No`).
        - `Abim`: التوالف والأضرار المسجلة داخل المستودع `[T46 Abimès]`.
        - `Vent`: المبيعات الصافية المعتمدة للجولات `Sum(QteTotal - TotRend)` من `[T15 Commandes]`.
        - `Jete`: التوالف المرمية العائدة من الجولات `Sum(RTeche + RComer)`.
        - `redressement`: تسويات وتعديلات الجرد المباشرة `[T47 Redressement]`.
      - **معادلة رصيد التغليف والصناديق (6 فئات) (StockF Emballages):**
        $$StockF = StF + Rec + Rendu - Cde - Envoy + Rd - Mq$$
        - الفئات الست: `CORB` (Corbeille), `CAISS` (Caisse), `CASIER` (Casier 24), `CASIER4` (Casier Tetra), `CASIER5` (Palette Bois), `CASIER6` (C. à Lait).
    - **التكامل والتطبيق في SALGES:**
      - إنشاء المحرك النقي `lib/msAccessSituationMatiereEngine.ts` لحساب المعادلات بدقة تامة وبأداء لحظي.
      - نافذة متكاملة عصرية `components/achats/F45SituationMatiereModal.tsx` تجمع بين:
        1. شاشة المعالجة `[ ⚙️ Traiter ]` مع التاريخين.
        2. شاشة الإصدار `Édition Situation Matière` بتبويبات مستقلة (المادة، التغليف، والتقييم المالي).
        3. تصدير مباشر إلى Excel بورقتين منفصلتين، وطباعة رسمية A4.
      - تمكين الوصول من شاشتي: موديول المشتريات `app/admin/achats` وشاشة الأوضاع والتقارير `app/admin/situations`.


19. **تسويات وتعديلات الجرد ورد المادة والتغليف (Bons & État de Redressement de Stock - T47 / F47):**
    - **المصدر واستعلامات MS Access:**
      - جدول الرؤوس `[T47 Redressement  Entetes]` وجدول التفاصيل `[T47 Redressement Détails]` وجدول الأصناف `[T01 Articles]`.
      - تتبع التغليف بـ 6 فئات: `Corbielle`, `Caisier`, `Casier 32`, `Casier Tetra`, `Casier Squarer`, `Autre Casier`.
      - استعلام تقرير `[ETAT DE REDRESSEMENT DE STOCK]`:
        ```sql
        SELECT [T01 Articles].CodeFamille, 
               Sum([T47 Redressement Détails].QteRed) AS Qte, 
               Sum([QteRed]*[T47 Redressement Détails]!PrixUnitaire) AS Val, 
               Sum([QteRed]*[T01 Articles]!PrixUnitaire) AS Valv
        FROM [T01 Articles] INNER JOIN ([T47 Redressement  Entetes] INNER JOIN [T47 Redressement Détails] ON [T47 Redressement  Entetes].NBon = [T47 Redressement Détails].NBon) ON [T01 Articles].CodeArticle = [T47 Redressement Détails].CodeArticle
        WHERE ((([T47 Redressement  Entetes].[CodePersonnel])=[Formulaires]![F47 Recapitulaif des Redressement]![controleur]) AND (([T47 Redressement  Entetes].DateRed) Between [Formulaires]![F47 Recapitulaif des Redressement]![Datedebut] And [Formulaires]![F47 Recapitulaif des Redressement]![Datefin])) OR ((([T47 Redressement  Entetes].DateRed) Between [Formulaires]![F47 Recapitulaif des Redressement]![Datedebut] And [Formulaires]![F47 Recapitulaif des Redressement]![Datefin]) AND (([Formulaires]![F47 Recapitulaif des Redressement]![controleur]) Is Null))
        GROUP BY [T01 Articles].CodeFamille
        ORDER BY [T01 Articles].CodeFamille;
        ```
      - مقارنة القيمة بسعر الشراء والتكلفة (`Val`) مع القيمة بسعر البيع العمومي (`Valv`).
    - **التكامل والتطبيق في SALGES:**
      - محرك نقي `lib/msAccessRedressementEngine.ts` مع بيانات مرجعية للناضور وقائمة المراقبين الرسمية.
      - نافذة `components/achats/F47RedressementModal.tsx` تدعم وضع السمسرة/الإدخال والبحث `F47`، ووضع التقرير الشامل `Etat de Redressement` مع التصدير إلى Excel والطباعة A4.


20. **الجرد الميداني اليومي لغرفة التبريد والمستودع بعد خروج آخر شاحنة توزيع (H15 FRIGO - Inventaire Physique Quotidien):**
    - **الواقع العملي في مستودع دانون الناضور:**
      بعد انطلاق آخر شاحنة محملة بالبضاعة إلى مناطق البيع والتوزيع، يقوم فريق المستودع بحصر وإحصاء المخزون المتبقي فعلياً داخل غرف التبريد (Frigo) لتوثيق الجرد الواقعي المباشر.
    - **المعادلة الحسابية الصارمة للكمية الإجمالية:**
      $$QteTotal = (QteEmballage \times UniteEmb) + QteUnite$$
      حيث يتم احتساب الصناديق/الكراتين الكاملة مضروبة في سعة التغليف، مضافاً إليها الوحدات الفردية (+/-).
    - **الاستعلام الحسابي MS Access:**
      ```sql
      SELECT [H15 FRIGO DETAILS].*, [H15 FRIGO ENTETE].Datecommande, [T01 Articles].CodeFamille, 
             [PrixUnitaireC]*[QteTotal] AS Expr1, [T00 Familles].ordF
      FROM [T00 Familles] INNER JOIN ([H15 FRIGO ENTETE] INNER JOIN ([H15 FRIGO DETAILS] INNER JOIN [T01 Articles] ON [H15 FRIGO DETAILS].CodeArticle = [T01 Articles].CodeArticle) ON [H15 FRIGO ENTETE].NCommande = [H15 FRIGO DETAILS].NCommande) ON [T00 Familles].CodeFamille = [T01 Articles].CodeFamille
      WHERE ((([PrixUnitaireC]*[QteTotal])<>0) AND (([H15 FRIGO DETAILS].NCommande)=[Formulaires]![H15 FRIGO]![nCommande]))
      ORDER BY [T00 Familles].ordF;
      ```
    - **التكامل والتطبيق في SALGES:**
      - محرك حسابي نقي `lib/msAccessFrigoEngine.ts` مع التوثيق الكامل لكافة الأصناف الـ 46 المرجعية لطلب رقم `6172` بتاريخ `04/11/2026` بإجمالي دقيق مطابق للميليمتر: **3 618 707,77 DH**.
      - نافذة متطورة `components/achats/H15FrigoModal.tsx` تدعم:
        1. شاشة إدخال وحصر المخزون في الـ Frigo (كرتون + حبات فرط) مع تحديث فوري للمجموع والقيمة.
        2. شاشة التقرير الرسمي A4 المطبوع بنمطين: **H15 FRIGO par famille (FAM)** و **H15 FRIGO par article (ART)**.
        3. تصدير كامل إلى Excel وطباعة مطابقة للأصل.


21. **التصريح وحصر البضائع المتضررة والتالفة بالمستودع (Déclaration & État Récapitulatif des Abîmés - T46 / F46):**
    - **المصدر واستعلامات MS Access:**
      - استمارة الإدخال `[F46 Abimès]` وجدول `[T46 Abimès]` لتسجيل المنتجات المتضررة داخل المستودع أثناء التنزيل أو الترتيب (كود الصنف، الكمية، سعر الشراء، القيمة = الكمية × السعر).
      - استعلام تقرير التوالف الدوري `[Etat des Abimés]` (F46):
        ```sql
        SELECT [T01 Articles].ord, [T46 Abimès].CodeArticle, 
               Sum([T46 Abimès].Qte) AS SommeDeQte, 
               Sum([T46 Abimès].Vqte) AS SommeDeVqte
        FROM [T46 Abimès] INNER JOIN [T01 Articles] ON [T46 Abimès].CodeArticle = [T01 Articles].CodeArticle
        WHERE ((([T46 Abimès].DateAbime) Between [Formulaires]![F46 Recapitulaif des Abimés]![Datedebut] And [Formulaires]![F46 Recapitulaif des Abimés]![Datefin]))
        GROUP BY [T01 Articles].ord, [T46 Abimès].CodeArticle
        ORDER BY [T01 Articles].ord;
        ```
    - **التكامل والتطبيق في SALGES:**
      - محرك حسابي نقي `lib/msAccessAbimesEngine.ts` ومصفوفة الحساب الدقيق `executeAbimesRecapQuery`.
      - نافذة متكاملة `components/achats/F46AbimesModal.tsx` تدعم:
        1. شاشة إدخال وتعديل التصريح اليومي للأضرار بأسلوب ألوان وخانات MS Access الكلاسيكية مع الحساب التلقائي اللحظي للقيمة.
        2. شاشة استخراج ومطابقة تقرير التوالف الدوري `Etat des Abimés` للفترة (من تاريخ .. إلى تاريخ).
        3. مطابقة بصرية وهندسية للطباعة A4 مع شريط المجاميع والتاريخ والتصدير المباشر لـ Excel.


22. **الفصل المعماري الصارم للمخزون عن المشتريات وتوحيد معادلة الجرد الهجينة (Unified Stock Hub: MS Access F45/H15 × Yocom PMP):**
    - **الفصل التام عن `Achats`:**
      - تُحصر شاشة `app/admin/achats/page.tsx` حصرياً في وصولات الاستلام (`T32`), فواتير الشراء، والملخصات الدورية للمشتريات (`F32 Hub` و `Réception Par Mois`).
      - جميع شاشات ومحركات المخزون (`H15 Frigo`, `F45 Situation Matière & Emballages`, `F47 Redressements`, `F46 Abîmés`, `MInventaire`, `RecalculeStock`, `Valorisation PMP`) تُجمع حصرياً تحت **أيقونة الستوك (`Stock` - `/admin/inventory`)**.
    - **المعادلة الهجينة المحسنة لحساب ومطابقة الستوك (MS Access + Yocom):**
      - تجمع بين التفصيل التحليلي لـ `F45`، والعدّ الميداني السريع بالكراتين والفرط بعد خروج آخر شاحنة في `H15 FRIGO`، ومحرك إعادة الحساب والتقييم بالسعر المتوسط المرجح `PMP` في `Yocom`:
        $$\text{StockThéorique (F45/Yocom)} = \text{StockVeille} + (\text{Rec} - \text{Man}) - (\text{Ventes} + \text{Degust}_{999998} + \text{Jetés}) - \text{Abîmés}_{F46} - \text{Redr}_{F47}$$
        $$\text{StockPhysique (H15)} = (\text{QteEmballage} \times \text{UniteEmb}) + \text{QteUnite}$$
        $$\text{Écart Unifié} = \text{StockPhysique (H15)} - \text{StockThéorique (F45/Yocom)}$$
      - إمكانية توليد سند تسوية آلي (`Bon de Redressement F47`) بضغطة زر واحدة لمطابقة الرصيد الدفتري مع الجرد الفعلي للـ Frigo.


23. **الترحيل اليومي الحقيقي للمخزون، تخطي يوم الراحة الأسبوعي وعطل العيد، والعرض بالصناديق/الفرط (Cycle Quotidien & Décomposition Caisses/Qté `STOCKACT_uniteF` / `STOCKACT_qteF`):**
    - **دورة الترحيل اليومية الواقعية في مستودع الناضور:**
      - الجرد الفعلي لغرفة التبريد اليوم (`Inventaire Physique H15` بعد خروج آخر شاحنة) يصبح هو **`St.Veille`** لليوم المفتوح الموالي ($J+1_{\text{ouvré}}$).
      - البضائع السليمة غير المباعة العائدة مع الشاحنات في المساء (`Récupérés Non Vendus Ce Soir`) تُضاف كـ **مدخلات (`+Entrée Récup.Soir`)** في حساب مخزون اليوم المفتوح الموالي:
        $$\text{StockThéo}(J) = \text{St.Veille}_{\text{H15}(J-1_{\text{ouvré}})} + \text{Récup.NonVendus}_{\text{Soir}(J-1_{\text{ouvré}})} + (\text{Rec} - \text{Manq}) - \text{Sorties} - \text{Abîmés}_{F46} - \text{Redr}_{F47}$$
    - **تخطي يوم الراحة الأسبوعي القابل للتعديل وعطل الأعياد (3 أو 4 أيام):**
      - يوم الراحة الأسبوعي حالياً هو **الجمعة (`Vendredi`)** (قابل للتغيير مستقبلاً في الإعدادات)، وعليه فإن جرد `H15` ومرتجعات مساء **الخميس** تصبح تلقائياً هي `St.Veille` ومدخلات يوم **السبت**.
      - دعم عطل العيد (`Vacances de l'Aïd`: من يوم إلى 5 أيام راحة متتالية) بحيث يسحب أول يوم عمل بعد العيد رصيد `St.Veille` ومرتجعات المساء من آخر يوم عمل قبل عطلة العيد (`resolveWorkingStockCycle` في `lib/msAccessSituationMatiereEngine.ts`).
    - **معادلة تفكيك وإظهار الكميات بالصناديق والوحدات (`Caisses / Qté`):**
      - تطبيق معادلة MS Access الرسمية في كافة شاشات الجرد والمطابقة (`/admin/inventory` و `F45SituationMatiereModal.tsx`):
        $$\text{STOCKACT\_uniteF} = \text{Ent}\left(\frac{\text{Somme}([\text{STOCKACT}])}{[\text{UniteEmballage}]}\right) \quad (\text{Caisses / Packs pleins})$$
        $$\text{STOCKACT\_qteF} = \text{Somme}([\text{STOCKACT}]) - (\text{STOCKACT\_uniteF} \times [\text{UniteEmballage}]) \quad (\text{Reste en unités})$$
      - إتاحة القراءة والإدخال المباشر بوضع **`📦 Caisses / Qté (UniteF / QteF)`** (الوضع الافتراضي المفضل لأن رؤية القيم بالصناديق أوضح وأدق عملياً من الوحدات المفردة فقط) مع إمكانية التبديل الفوري إلى `🧱 Vue Caisses` أو `🔢 Unités Seules`.


24. **طلبيات الجولات ووصولات شحن الشاحنات (COMMANDES TOURNEES `F15` & État `BON DE CHARGEMENT R15` - `T15 Commandes entetes / Détails`):**
    - **المصدر واستعلامات ومعادلات VBA MS Access:**
      - جدول الرؤوس `[T15 Commandes entetes]` (مرتب تنازلياً `ORDER BY NCommande DESC`) مع 7 خانات لتغليف الذهاب (`CodeEmballage1..7`, `QteEmballage1..7`) و 7 خانات للإرجاع (`QteEmballageR1..7`).
      - جدول التفاصيل `[T15 Commandes Détails]` مع المعادلات الصارمة في `RecalculerTotaux()`:
        $$\text{QteTotal} = \text{Nz}(\text{QteCommandée}, 0) \times \text{Nz}(\text{UniteEmballage}, 1) + \text{Nz}(\text{qtesupp}, 0)$$
        $$\text{CHARGEMENT} = \text{QteTotal} \times \text{PrixUnitaireC} \quad | \quad \text{CHARGEMENTPVN} = \text{QteTotal} \times \text{PrixUnitaireNormal}$$
        $$\text{TotRend} = \text{Nz}(\text{RRecup}, 0) + \text{Nz}(\text{RComer}, 0) + \text{Nz}(\text{RTeche}, 0) \quad | \quad \text{VTotRend} = \text{TotRend} \times \text{PrixUnitaireR}$$
      - اختيار السعر التلقائي في `CodeArticle_AfterUpdate()` حسب نوع الجولة `TYPTRN` (`"G"` = جملة، `"S"` = خاص، وإلا عادي) والتحقق من الأصناف الموقوفة (`CodeSusp = -1` -> `"Article suspendu"`).
      - زر السهم الأخضر (`Commande17_Click` / `Commande67_Click`) للتبديل بين إظهار الأصناف المطلوبة فقط (`nz(QteCommandée)+nz(qtesupp) <> 0`) وإدراج جميع الأصناف النشطة (`affichcmd = Yes`).
      - معادلة عمود الكمية في تقرير الشحن المطبوع `R15 Bon Chargement (1)`:
        `IIf([QteCommandée]=0 And [QteTotal]<>0, "---", [QteCommandée]) AS QteCommandée1`
        مع طباعة الأصناف الفرعية (النكهات) بخط صغير تحت كل صنف عائلي رئيسي، وإطار الصناديق المنقط باللون الأحمر في أسفل الورقة (`DEPART / RETOUR / =` و `CASIER 24 | D40 HAUT | C. A LAIT`).
    - **التكامل والتطبيق في SALGES:**
      - محرك متكامل `lib/msAccessCommandesTourneesEngine.ts` وصفحة `app/admin/loading/page.tsx` تحت أيقونة **Commandes**.


25. **جدول ونموذج عائلات المواد الأصلي في MS Access (`[T00 Familles]` & شاشة `Famille`):**
    - **الاستعلام الرسمي لجدول `[T00 Familles]` (22 عموداً):**
      `SELECT CodeFamille, Famille, CodeEmballage, PrixUnitaire, HTTTC, TauxTVA, TauxComis, Prevision01..Prevision12, UNITé_embalaga, ordF, CodeSusp FROM [T00 Familles]`
    - **الهوية البصرية والوظيفية للنموذج `Famille`:**
      - شريط علوي باللون الأزرق الملكي (`#0000ff`) يحتوي على عنوان `Famille` على اليسار، وعداد السجلات `Nombre de Fic` (مثل `48`) في أقصى اليمين، وقائمة البحث المنسدلة `Recherche` في الوسط.
      - خلفية رمادية كلاسيكية (`#c0c0c0`) مع حقل `Code Famille:` بخلفية سماوية (`#00ffff` مثل `C1286`)، وحقل ترتيب العائلة `ordF:` (`48`) متبوعاً بزر أيقونة القائمة (`📜`) لعرض جدول `[T00 Familles]` مرتباً حسب `ordF`، وحقل `Famille:` (`DANONE MAX 440G`)، وقائمة `Emballage` (`Casier Tetra`...)، وحقل `UNITé_embalaga`، وحقل `Prix Unitaire:` (`5,20 DH`)، وحقل `TauxComis:` بستة أرقام عشرية (`0,017000`)، وقائمة `HT ou TTC:` (`TTC` / `HT`)، وحقل `Taux TVA:` (`20,00%`)، ومربع الاختيار `Susp:` (`CodeSusp`).
      - تبويب متكامل للتوقعات الشهرية الاثني عشر (`Prevision01` إلى `Prevision12`) وتصدير Excel مباشر، منفذ في `lib/msAccessFamillesEngine.ts` و `components/admin/FamillesModal.tsx`.


26. **جدول ونموذج المواد الأصلي في MS Access (`[T01 Articles]` - 28 عموداً & شاشة `Articles`):**
    - **الاستعلام الرسمي لجدول `[T01 Articles]` (28 عموداً):**
      `SELECT CodeArticle, Article, CodeFamille, CodeEmballage, UniteEmballage, UniteVente, PrixUnitaireG, PrixUnitaire, PrixUnitaireRendus, PrixUnitaireRendusG, TauxTVA, CodeSusp, PrixAchat, Codefournisseur, CodeCategorie, PrixUnitaireSpecial, PrixUnitaireRendusSpecial, ord, PrixAchatHT, Promo, Unitepack, codebare, affichcmd, PRest1, PRest2, TauxResT, Naffichcmd, NbCaissePallette FROM [T01 Articles]`
    - **الهوية البصرية والمعادلات المحاسبية الدقيقة للنموذج (`C1601 CREME FRAICHE CL 200G`):**
      - شريط أزرق ملكي (`#0000ff`) يعرض `Nombre d'articles :464` وقائمة بحث `Recherche`.
      - السطر العلوي: `Code Article:` بخلفية سماوية (`#00ffff` مثل `C1601`)، و `ord:` بخلفية صفراء (`#ffff99` مثل `86`)، و `codebare:` بنص برتقالي/أحمر (`6111999990160`).
      - الحقول الأساسية: `Article:`، `Famille` (`CodeFamille` مرتبط بـ `[T00 Familles]`)، `Categorie:` (`Fromage FDD`)، `Fournisseur:` (`Centrale laitiére`)، `CodeEmballage` (`Carton`)، `Unite Statistique:` (`UniteVente` باللون الأحمر)، `Unite Emballage:` (`12`)، و `NbCaissePallette`.
      - **إطار أسعار البيع (`Prix de vent :`)**:
        - `vendu par unité:` (`Unitepack` = `1`)، سطر `Commande:` وزر ثلاثي الأبعاد `Rendus:` (ينسخ أسعار الطلب إلى أسعار المرتجعات).
        - 3 أعمدة بـ 4 أرقام عشرية: `Tarif secteur` (أزرق: `PrixUnitaire` / `PrixUnitaireRendus` = `11,7000 DH`)، `Tarif Grossiste` (وردي: `PrixUnitaireG` / `PrixUnitaireRendusG` = `11,1735 DH`)، و `Tarif normal` (برتقالي: `PrixUnitaireSpecial` / `PrixUnitaireRendusSpecial` = `11,7000 DH`) مع نسبة الفارق على اليمين (`4,50%`).
      - **إطار سعر الشراء (`Prix d'achat :`)**: `HT:` (`PrixAchatHT` = `11,7000 DH`)، `TauxTVA` بخلفية صفراء/سوداء (`0,00%`)، و `TTC:` باللون الأحمر (`PrixAchat` = `11,7000 DH`).
      - **إطار الحسومات والـ Ristourne وصافي الشراء**:
        - `%remise:` (`PRest1` = `9,50%`) $\rightarrow$ `1,1115` ($\text{PrixAchatHT} \times \text{PRest1}$)
        - `%promo s achat:` (`PRest2` = `15,40%` بخلفية خوخية `#ffcc99`) $\rightarrow$ `1,8018` ($\text{PrixAchatHT} \times \text{PRest2}$)
        - `Rist HT:` = `2,9133` ($1.1115 + 1.8018$) و `Rist TTC.:` (`TauxResT`) = `2,9133 DH`
        - `PAchat Net HT:` = **`8,7867`** ($\text{PrixAchatHT} - \text{RistHT}$) و `PAchat Net:` = `8,7867` ($\text{PrixAchat} - \text{RistTTC}$)
      - مربعات الاختيار السفلية: `commande:` (`affichcmd`), `change:` (`Promo`), `Suspendu:` (`CodeSusp`).
      - منفذ بالكامل في `lib/msAccessT01ArticlesEngine.ts` و `components/admin/T01ArticlesAccessForm.tsx` ومدمج داخل `/admin/products`.


27. **اعتماد الهوية البصرية الكلاسيكية لـ MS Access افتراضياً في نسخة المكتب فقط (`SALGES_Desktop` - `ms-access-classic-shell`):**
    - **الهدف:** عدم إرباك مستخدمي المستودع والمحاسبة المعتادين على ألوان وتنسيق MS Access الكلاسيكي عند الانتقال إلى `SALGES_Desktop` (دون المساس بنسخة الجوال `SALGES_Mobile`).
    - **المعايير البصرية المطبقة افتراضياً (`workspaceMode = 'classic'`):**
      - خلفية النوافذ الرمادية الكلاسيكية (`#c0c0c0` / `#d4d0c8`)، الخط القياسي `Tahoma, "MS Sans Serif"`، إلغاء الحواف الدائرية (`border-radius: 0px`)، حقول الإدخال الغائرة ثلاثية الأبعاد (`Sunken 3D Inputs`)، والأزرار البارزة (`Raised 3D Buttons`).
      - شريط علوي سريع للنوافذ الأساسية في `SalgesDesktopShell.tsx` (`🔑 [T01] Articles`, `📁 [T00] Familles`, `🚛 [F15] Commandes Tournées`, `📦 [T32] Réceptions Achats`, `❄️ [H15] Inventaire Frigo`, `📊 [F45] Situation Matière`, `⚠️ [F46/F47] Abîmés & Redr.`, `🧾 [Ventes] BL & Factures`, `💰 [Clôture] Caisse Vendeur`).
      - فتح شاشة المواد `/admin/products` افتراضياً على تبويب **`🔑 Fiche MS Access [T01 Articles]`**.


28. **قواعد الربط المركزي الثلاثي والتكامل التشغيلي بين قواعد البيانات (`appCom2032.mdb` $\leftrightarrow$ `Comptoir_2030.mdb` $\leftrightarrow$ `CONTROL VENTES.accdb`):**
    - **المعمارية الثلاثية للتوزيع والمبيعات:**
      1. **قاعدة العمليات والمصنع (`appCom2032.mdb`):**
         - مسؤولة عن الكتالوج الموحد (`[T01 Articles]`, `[T00 Familles]`)، شحن الصباح (`[F15 Commandes Tournées]`), استلامات المصنع (`[T32 Receptions]`), جرد غرفة التبريد (`[H15 FRIGO]`), ووضعية المادة والتغليف (`[F45 Situation Matière]`).
         - محركاتها الأساسية في `lib/`: `msAccessCommandesTourneesEngine.ts`, `msAccessFrigoEngine.ts`, `msAccessSituationMatiereEngine.ts`, `msAccessT01ArticlesEngine.ts`.
      2. **قاعدة الصندوق والإغلاق المسائي (`Comptoir_2030.mdb`):**
         - مسؤولة عن إغلاق صندوق البائع المسائي (`[F16 Clôture Vendeur]` / Décharge), ومقارنة المبيعات المحققة مع المبالغ النقدية والشيكات والائتمان المودع في شباك الإغلاق.
         - **قاعدة تحويل السنتيم / الدرهم الحتمية (`centimesToDH` / `dhToCentimes`):** المبالغ في `Comptoir_2030.mdb` مخزنة بوحدة **السنتيم (Centimes)** كما في حقول `prixUnitaire: 370` و `flouss` و `factureNador`. في واجهات العرض يجب حتماً تطبيق `centimesToDH(val) = val / 100` لتفادي تضخيم الأرقام بـ 100 ضعف، وتحويل المدخلات بـ `dhToCentimes(val) = Math.round(val * 100)`.
         - **قاعدة الترحيل الآلي للمرتجع الصالح (`rRecup` / `sousTotala` $\rightarrow$ رصيد افتتاحي لشحن الغد):** عند اعتماد وتفريغ صندوق المساء للبائع، يُحفظ المرتجع الصالح السليم كرصيد مرحل (`salges_rrecup_carryover`) ليُحقن تلقائياً ككمية افتتاحية في سند شحن اليوم الموالي (`app/admin/loading/page.tsx`).
         - محركها الأساسي: `lib/msAccessClotureComptoirEngine.ts`.
      3. **قاعدة تقييم الزبناء وحظيرة الثلاجات (`CONTROL VENTES.accdb`):**
         - مسؤولة عن الاستعلام الرسمي الشهري للزبناء `[r00]` ونموذج `[F_Clients_Analyses]` و `[F_Clients]`.
         - **معادلة أيام العمل الشهرية:** `joursOuvrablesMoisSansVendredi([Date])` باستثناء أيام الجمعة (`cur.getDay() !== 5`).
         - **مؤشرات السحب الخمسة الرسمية:**
           - `Derive` (مشتقات عدا 1040): `Math.round(deriveTtcSum / nbj / 50) * 50` (DH/j مقرب لأقرب 50 درهماً).
           - `UHT` (حليب معقم 1040): `Math.round((uhtQtSum / nbj / 6) * 7)` (باك/أسبوع بـ 6 وحدات للباك).
           - `Raibi` (رايبي جميلة 1160): `Math.round((raibiQtSum / nbj / 6) * 7)` (باك/أسبوع).
           - `LP` (حليب مبستر 1010): `Math.trunc(lpQtSum / nbj)` (وحدة/يوم).
           - `FDD` (أجبان 1400): `Math.trunc(fddQtSum)` (وحدة/شهر).
         - **المطابقة المزدوجة للثلاجات (Dual Frigo Matching):**
           - مطابقة الثلاجة عبر كود العميل `CodeClient` أو كود الثلاجة `code` أو الرقم التسلسلي `frigo`.
           - التمييز الصارم بين أسطول الجيل الأول **`EVR 2016`** (330 ثلاجة) وأسطول الجيل الجديد **`UGUR 2026`** (132 ثلاجة).
           - مصفوفة `mdf_vendeur`: فرز أسطول الثلاجات لكل بائع مع تحديد نسبة العقود المستلمة (`contratRendu`) والناقصة (`contratNonRendu`).
           - مصفوفة `Clients_frequa`: توزيع تكرار الزيارات الأسبوعية (`F1`, `F2`, `F3`, `F4`, `F6`) ومجموع الزيارات المجدولة أسبوعياً.
         - **استرجاع تاريخ الأعطال والإحداثيات البديلة من `T00ACTIONS`:**
           - استخراج أحدث تاريخ صيانة `DernierReparation` مع وصف العطل عند مطابقة `REFCLIENTS === Code`.
           - استخراج خطوط الطول والعرض الجغرافية البديلة `parseCoordinatesFromUrl` من روابط Google Maps في `Localisation` عند غياب إحداثيات الزبون الأصلية.
           - أزرار الإجراءات الميدانية: `+ طلب ثلاجة (DMD)` و `🔧 صيانة ثلاجة (SAV)` متصلة بدالة `reportNewFrigoBreakdown` مع توليد روابط فورية للإرسال عبر **WhatsApp** و **Telegram**.
         - محركها الأساسي: `lib/msAccessControlVentesEngine.ts`.

   29. **القالب الموحد للشاشات في الوضعين الكلاسيكي والعصري (Unified Dual-Mode Screen Template):**
       - جميع شاشات `/admin/*` في `SALGES_Desktop` تُغلف تلقائياً داخل **`SalgesScreenTemplate`** (`components/admin/SalgesScreenTemplate.tsx`) عبر `SalgesDesktopShell.tsx`، سواء كان المستخدم في **النمط المكتبي الكلاسيكي (`workspaceMode === 'classic'` / `.ms-access-classic-shell`)** أو **الواجهة العصرية الحديثة (`workspaceMode === 'smart'` / `.ms-access-modern-shell`)**.
       - بيانات العنوان والكود والوصف تُحل مركزياً عبر `resolveScreenHeaderMeta()` والخطاف التفاعلي `useSalgesWorkspaceMode()` والثوابت `SALGES_TEMPLATE_CLASSES` في **`lib/salges-ui-template.ts`**.
       - **ممنوع تكرار أشرطة النوافذ الخارجية:** لا تنشئ أزرار نافذة خارجية مكررة (`_ □ ✕`) أو شريط عنوان مكرر للشاشة نفسها؛ إذا احتوى مكون منقول على تبويبات تنقل فرعية في شريط `WindowTitleBar`، ضع السمة **`data-legacy-window-bar="true"`** على نص العنوان المكرر وأزرار `_ □ ✕` مع الإبقاء على أزرار التبويب الفرعية، وضع `data-legacy-window-bar="true"` على شريط العنوان بالكامل إذا لم يحتوِ على تبويبات (باستثناء النوافذ المنبثقة `Modal`/`Dialog` الداخلية).
       - **تجنب الألوان الثابتة والقياسات الضيقة في الشاشات المنقولة:** لا تغلف الشاشات بأبعاد نافذة ثابتة ضيقة مثل `w-[860px]` أو `max-w-lg` بل اجعلها مرنة (`w-full` أو `max-w-6xl`/`max-w-3xl`)، وتجنب خلفيات YCOM/Access المتضاربة مثل `#9ab5ce` و `#b4cbe0` و `#cbd5e1` (يتم توحيدها تلقائياً في `app/globals.css` مع الحفاظ على نظافة الطباعة A4 عبر `no-print print:hidden`).











>>>>>>> 113620d (chore: add morning stock confirmation column and fix client update)
