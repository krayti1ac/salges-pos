export interface PosHeaderMeta {
  code: string;
  title: string;
  subtitle: string;
}

/**
 * Pure route metadata resolver for the unified POS header (`PdaHeader`).
 * Kept framework-agnostic so Node contract tests can import it directly.
 */
export function resolvePosHeaderMeta(pathname: string, isAr: boolean): PosHeaderMeta {
  const path = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";

  if (path === "/") {
    return {
      code: "POS",
      title: isAr ? "نقطة البيع المتنقلة" : "SALGES Mobile POS",
      subtitle: "",
    };
  }

  if (path === "/sales/new") {
    return {
      code: "BL",
      title: isAr ? "فاتورة جديدة" : "Nouvelle Facture",
      subtitle: isAr ? "البيع المباشر وسلة المشتريات" : "Facturation directe & Panier",
    };
  }

  if (path === "/sales/history") {
    return {
      code: "HIST",
      title: isAr ? "سجل الفواتير ونسخ الوصولات" : "Rapport BLs & Duplicata",
      subtitle: isAr ? "سجل المبيعات وإعادة الطباعة" : "Historique des ventes & impression",
    };
  }

  if (path === "/sales/credit") {
    return {
      code: "CRED",
      title: isAr ? "مبيعات الكريدي (اليوم)" : "Ventes à Crédit (Jour)",
      subtitle: isAr ? "فواتير اليوم غير المسددة" : "Factures crédit du jour non réglées",
    };
  }

  if (path === "/sales/pre-orders") {
    return {
      code: "CMD",
      title: isAr ? "طلبيات الزبناء" : "Commandes Clients",
      subtitle: isAr ? "تسجيل ومتابعة طلبيات الزبناء المسبقة" : "Saisie & suivi des commandes clients",
    };
  }

  if (path === "/chargement") {
    return {
      code: "CHRG",
      title: isAr ? "تحضير الشحن المقبل (Chargement)" : "Préparation Chargement",
      subtitle: isAr ? "طلب الشحن ومتابعة ما تم قبوله بالمكتب" : "Demande & suivi des quantités acceptées",
    };
  }

  if (path === "/orders/history") {
    return {
      code: "R-CMD",
      title: isAr ? "سجل الطلبيات" : "Revue des Commandes",
      subtitle: isAr ? "تتبع وحالة الطلبيات" : "Suivi & états des commandes",
    };
  }

  if (path === "/delivery") {
    return {
      code: "LIV",
      title: isAr ? "تسليم الطلبيات" : "Livraison Commandes",
      subtitle: isAr ? "تأكيد وتسليم طلبيات الزبائن" : "Validation & remise client",
    };
  }

  if (path === "/clients/map") {
    return {
      code: "MAP",
      title: isAr ? "سجل المسارات" : "Journal des Trajets",
      subtitle: isAr
        ? "تتبع المسارات والزيارات حسب التاريخ والسكتور"
        : "Suivi des trajets et visites par date et secteur",
    };
  }

  if (path === "/clients") {
    return {
      code: "CLI",
      title: isAr ? "قائمة الزبناء والتوجيه (GPS)" : "Clients & Tournée (GPS)",
      subtitle: isAr ? "الزيارات المبرمجة والموقع الجغرافي" : "Visites planifiées & géolocalisation",
    };
  }

  if (path === "/clients/new") {
    return {
      code: "N-CLI",
      title: isAr ? "إضافة زبون جديد" : "Ajouter Client",
      subtitle: isAr ? "بطاقة زبون جديد وتحديد الموقع" : "Nouvelle fiche client & GPS",
    };
  }

  if (/^\/clients\/[^/]+\/edit$/.test(path)) {
    return {
      code: "M-CLI",
      title: isAr ? "تعديل بيانات الزبون" : "Modifier Client",
      subtitle: isAr ? "تحديث بيانات وإحداثيات الزبون" : "Mise à jour fiche & coordonnées",
    };
  }

  if (/^\/clients\/[^/]+$/.test(path)) {
    return {
      code: "F-CLI",
      title: isAr ? "بطاقة الزبون" : "Fiche Client",
      subtitle: isAr ? "تفاصيل الحساب والرصيد" : "Détails & solde du compte",
    };
  }

  if (path === "/caisse/collection") {
    return {
      code: "REC",
      title: isAr ? "تحصيل الكريدي" : "Recouvrement des Crédits",
      subtitle: isAr ? "قائمة زبناء الكريدي وتحصيل الدفعات" : "Liste des créances & encaissements",
    };
  }

  if (path === "/caisse") {
    return {
      code: "CAISSE",
      title: isAr ? "الخزينة المالية" : "Trésorerie & Caisse",
      subtitle: isAr ? "سجل الوصولات وحركات الصندوق" : "Journal des quittances & mouvements",
    };
  }

  if (path === "/discharge") {
    return {
      code: "DECH",
      title: isAr ? "الجرد والتفريغ (نهاية اليوم)" : "Jard & Déchargement",
      subtitle: isAr ? "متبقي الشاحنة + تبديلات + صناديق" : "Reste camion + échanges + caisses",
    };
  }

  if (path === "/crates") {
    return {
      code: "CAIS",
      title: isAr ? "حالة الصناديق المرافقة للسلع" : "État des Caisses",
      subtitle: isAr ? "صناديق ممتلئة وفارغة — حالة مادية غير مالية" : "Caisses pleines & vides — état matériel",
    };
  }

  if (path === "/inventory") {
    return {
      code: "STOCK",
      title: isAr ? "مخزون الشاحنة وجرد التفريغ" : "Stock Camion & Déchargement",
      subtitle: isAr ? "الستوك النظري والجرد الفعلي" : "Stock théorique & écart physique",
    };
  }

  if (path === "/inventory/change") {
    return {
      code: "S-CHG",
      title: isAr ? "مخزون التبديلات والتوالف" : "Stock Change & Avaries",
      subtitle: isAr ? "المنتجات المسترجعة والتالفة" : "Produits récupérés en tournée",
    };
  }

  if (path === "/inventory/morning") {
    return {
      code: "STK-M",
      title: isAr ? "الستوك الصباحي" : "Stock Matin",
      subtitle: isAr ? "تحميل الشاحنة قبل بدء البيع" : "Chargement du camion avant les ventes",
    };
  }

  if (path === "/inventory/current") {
    return {
      code: "STK-C",
      title: isAr ? "الستوك الحالي" : "Stock Actuel",
      subtitle: isAr ? "حالة الستوك المتاح على الشاحنة خلال اليوم" : "État du stock disponible sur le camion",
    };
  }

  if (path === "/inventory/unload") {
    return {
      code: "STK-U",
      title: isAr ? "تفريغ الستوك" : "Déchargement Stock",
      subtitle: isAr ? "الجرد الفعلي لمتبقي الشاحنة في نهاية اليوم" : "Inventaire physique du reste camion en fin de journée",
    };
  }

  if (path === "/exchanges") {
    return {
      code: "CHG",
      title: isAr ? "إدارة التبديل والتوالف" : "Change & Avaries",
      subtitle: isAr ? "مراقبة سقف التبديل اليومي و DLC" : "Contrôle du quota journalier & DLC",
    };
  }

  if (path === "/returns/new" || path === "/returns") {
    return {
      code: "AVOIR",
      title: isAr ? "المرتجعات والأفوار" : "Avoirs & Retours",
      subtitle: isAr ? "تسجيل مرتجع سلعة للزبون" : "Saisie d'un retour client",
    };
  }

  if (path === "/returns/history") {
    return {
      code: "H-AVR",
      title: isAr ? "سجل الإرجاعات" : "Revue des Retours",
      subtitle: isAr ? "سجل ومراقبة المرتجعات" : "Historique & contrôle des avoirs",
    };
  }

  if (path === "/transfers") {
    return {
      code: "TRF",
      title: isAr ? "سجل التحويلات والإمداد" : "Transferts Inter-Camions",
      subtitle: isAr ? "عمليات التحويل بين الشاحنات" : "Historique des cessions en tournée",
    };
  }

  if (path === "/transfers/new") {
    return {
      code: "N-TRF",
      title: isAr ? "إمداد وتحويل بين الشاحنات" : "Nouveau Transfert (Dépannage)",
      subtitle: isAr ? "تسليم أو استلام بضاعة في الميدان" : "Cession ou réception entre vendeurs",
    };
  }

  if (path === "/expenses") {
    return {
      code: "FRAIS",
      title: isAr ? "مصاريف الجولة وعداد الشاحنة" : "Dépenses & Kilométrage",
      subtitle: isAr ? "الوقود ومصاريف الطريق والعداد" : "Carburant, frais de route & compteur",
    };
  }

  if (path === "/summary") {
    return {
      code: "CLÔT",
      title: isAr ? "إغلاق اليومية (Ticket Z)" : "Clôture Journalière (Ticket Z)",
      subtitle: isAr ? "ملخص الصندوق والمبيعات والعمولة" : "Récapitulatif caisse, ventes & prime",
    };
  }

  if (path === "/settings") {
    return {
      code: "CONF",
      title: isAr ? "الإعدادات" : "Configuration",
      subtitle: isAr ? "الطابعة والمزامنة وإعدادات النظام" : "Imprimante, synchronisation & système",
    };
  }

  if (path === "/sales") {
    return {
      code: "VENTES",
      title: isAr ? "سجل المبيعات" : "Revue des Ventes",
      subtitle: isAr ? "بحث وتصفية الفواتير" : "Recherche & filtrage des factures",
    };
  }

  if (/^\/sales\/[^/]+$/.test(path)) {
    return {
      code: "FACT",
      title: isAr ? "تفاصيل الفاتورة" : "Détails Facture",
      subtitle: isAr ? "معاينة وطباعة الفاتورة" : "Consultation & impression",
    };
  }

  return {
    code: "POS",
    title: isAr ? "نقطة البيع SALGES" : "SALGES POS",
    subtitle: "",
  };
}
