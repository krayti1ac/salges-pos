export type Language = "ar" | "fr"

export interface Translations {
  preOrders: string
  ordersReview: string
  delivery: string
  chargementRequest: string
  directSales: string
  salesReview: string
  creditSales: string
  returns: string
  returnsReview: string
  inventory: string
  stockChange: string
  change: string
  searchClient: string
  addClient: string
  transfersList: string
  expenses: string
  salesByProduct: string
  back: string
  newTransfer: string
  transferType: string
  transferOut: string
  transferIn: string
  sourceWarehouse: string
  destinationWarehouse: string
  product: string
  quantity: string
  notes: string
  confirm: string
  cancel: string
  save: string
  category: string
  amount: string
  date: string
  description: string
  total: string
  today: string
  cumulative: string
  selectClient: string
  client: string
  products: string
  quantities: string
  status: string
  pending: string
  delivered: string
  cancelled: string
  validateDelivery: string
  order: string
  orders: string
  ready: string
  print: string
  search: string
  add: string
  noData: string
  loading: string
  error: string
  success: string
  submit: string
  close: string
  open: string
  warehouse: string
  truck: string
  stock: string
  unitPrice: string
  value: string
  packaging: string
  boxes: string
  units: string
  emballage: string
  casier: string
  casiers: string
  consigne: string
  carton: string
  packagingQty: string
  fuel: string
  maintenance: string
  meals: string
  washing: string
  other: string
  receipt: string
  thermal: string
  inventoryReceipt: string
  seller: string
  sellerCode: string
  dateTime: string
  productCode: string
  productName: string
  totalValue: string
  thankYou: string
  deliveryNote: string
  invoice: string
  payment: string
  cash: string
  check: string
  credit: string
  amountPaid: string
  balance: string
  method: string
  validate: string
  items: string
  qty: string
  unit: string
  discount: string
  totalLine: string
  price: string
  cartons: string
  remise: string
  infoEspece: string
  regAmount: string
  changeDue: string
  infoCheque: string
  chequeNumber: string
  dueDate: string
  infoCredit: string
  reportedBalance: string
  currentBalance: string
  newBalance: string
  articles: string
  cart: string
  famille: string
  all: string
  view: string
  list: string
  grid: string
  searchPlaceholder: string
  searchBy: string
  nameOrCode: string
  noClientFound: string
  quickClient: string
  addQuickClient: string
  clientDetails: string
  select: string
  code: string
  phone: string
  address: string
  balanceLabel: string
  priceType: string
  detail: string
  gros: string
  active: string
  notesLabel: string
  createdAt: string
  updatedAt: string
  actions: string
  delete: string
  edit: string
  viewDetails: string
  filter: string
  fromDate: string
  toDate: string
  reset: string
  export: string
  settings: string
  logout: string
  login: string
  dashboard: string
  home: string
  sales: string
  purchases: string
  suppliers: string
  reports: string
  profile: string
  language: string
  arabic: string
  french: string
  online: string
  offline: string
  sync: string
  battery: string
  time: string
  dailySummary: string
  welcome: string
  confirmLogout: string
  yes: string
  no: string
  history: string
  currency: string
  syncStatus: string
  lastSync: string
  pendingSync: string
  syncError: string
  syncNow: string
  resetData: string
}

export const translations: Record<Language, Translations> = {
  ar: {
    preOrders: "طلبيات الزبناء",
    ordersReview: "سجل الطلبيات",
    delivery: "تسليم الطلبيات",
    chargementRequest: "تحضير الشحن المقبل",
    directSales: "فاتورة جديدة",
    salesReview: "سجل المبيعات",
    creditSales: "مبيعات الكريدي",
    returns: "إرجاع",
    returnsReview: "سجل الإرجاعات",
    inventory: "الستوك",
    stockChange: "مخزون الشونج",
    change: "الشونج",
    searchClient: "قائمة الزبناء",
    addClient: "إضافة زبون",
    transfersList: "التحويل الى بائع اخر",
    expenses: "المصروفات",
    salesByProduct: "مبيعات حسب المنتوج",
    back: "رجوع",
    newTransfer: "تحويل جديد",
    transferType: "نوع التحويل",
    transferOut: "خروج بضاعة",
    transferIn: "استلام بضاعة",
    sourceWarehouse: "المستودع / الشاحنة المصدر",
    destinationWarehouse: "المستودع / الشاحنة المستقبلة",
    product: "المنتج",
    quantity: "الكمية",
    notes: "ملاحظات",
    confirm: "تأكيد",
    cancel: "إلغاء",
    save: "حفظ",
    category: "الفئة",
    amount: "المبلغ",
    date: "التاريخ",
    description: "البيان",
    total: "المجموع",
    today: "اليوم",
    cumulative: "التراكمي",
    selectClient: "اختر الزبون",
    client: "الزبون",
    products: "المنتجات",
    quantities: "الكميات",
    status: "الحالة",
    pending: "قيد الانتظار",
    delivered: "تم التسليم",
    cancelled: "ملغى",
    validateDelivery: "تأكيد التسليم",
    order: "الطلبية",
    orders: "الطلبيات",
    ready: "جاهز",
    print: "طباعة",
    search: "بحث",
    add: "إضافة",
    noData: "لا توجد بيانات",
    loading: "جاري التحميل...",
    error: "خطأ",
    success: "نجاح",
    submit: "إرسال",
    close: "إغلاق",
    open: "فتح",
    warehouse: "مستودع",
    truck: "شاحنة",
    stock: "الستوك",
    unitPrice: "سعر الوحدة",
    value: "القيمة",
    emballage: "التغليف",
    casiers: "الصناديق",
    casier: "الصندوق",
    consigne: "العهدة",
    carton: "الكرتون",
    packaging: "التغليف",
    boxes: "الصناديق",
    packagingQty: "سعة الصندوق",
    units: "وحدات",
    fuel: "وقود",
    maintenance: "صيانة",
    meals: "غداء",
    washing: "غسيل",
    other: "أخرى",
    receipt: "وصل",
    thermal: "حراري",
    inventoryReceipt: "تذكرة جرد الستوك",
    seller: "البائع",
    sellerCode: "كود البائع",
    dateTime: "التاريخ والوقت",
    productCode: "كود المنتج",
    productName: "اسم المنتج",
    totalValue: "المجموع الكلي",
    thankYou: "شكرا",
    deliveryNote: "بون دي ليفرايزون",
    invoice: "فاتورة",
    payment: "الدفع",
    cash: "نقدي",
    check: "شيك",
    credit: "آجل",
    amountPaid: "المبلغ المدفوع",
    balance: "الرصيد",
    method: "طريقة الدفع",
    validate: "تحقق",
    items: "العناصر",
    qty: "الكمية",
    unit: "وحدة",
    discount: "خصم",
    totalLine: "مجموع السطر",
    price: "السعر",
    cartons: "الكراتين",
    remise: "خصم",
    infoEspece: "معلومات النقدي",
    regAmount: "المبلغ المسجل",
    changeDue: "الباقي",
    infoCheque: "معلومات الشيك",
    chequeNumber: "رقم الشيك",
    dueDate: "تاريخ الاستحقاق",
    infoCredit: "معلومات الآجل",
    reportedBalance: "الرصيد المحول",
    currentBalance: "الرصيد الحالي",
    newBalance: "الرصيد الجديد",
    articles: "مقالات",
    cart: "سلة",
    famille: "الفئة",
    all: "الكل",
    view: "عرض",
    list: "قائمة",
    grid: "شبكة",
    searchPlaceholder: "بحث...",
    searchBy: "بحث حسب",
    nameOrCode: "الاسم أو الكود",
    noClientFound: "لا يوجد زبون",
    quickClient: "زبون سريع",
    addQuickClient: "إضافة زبون سريع",
    clientDetails: "تفاصيل الزبون",
    select: "اختر",
    code: "الكود",
    phone: "الهاتف",
    address: "العنوان",
    balanceLabel: "الرصيد",
    priceType: "نوع السعر",
    detail: "تفصيل",
    gros: "جملة",
    active: "فعال",
    notesLabel: "ملاحظات",
    createdAt: "تاريخ الإنشاء",
    updatedAt: "تاريخ التحديث",
    actions: "الإجراءات",
    delete: "حذف",
    edit: "تعديل",
    viewDetails: "عرض التفاصيل",
    filter: "تصفية",
    fromDate: "من تاريخ",
    toDate: "إلى تاريخ",
    reset: "إعادة تعيين",
    export: "تصدير",
    settings: "الإعدادات",
    logout: "تسجيل خروج",
    login: "تسجيل دخول",
    dashboard: "لوحة التحكم",
    home: "الرئيسية",
    sales: "المبيعات",
    purchases: "المشتريات",
    suppliers: "الموردون",
    reports: "التقارير",
    profile: "الملف الشخصي",
    language: "اللغة",
    arabic: "العربية",
    french: "الفرنسية",
    online: "متصل",
    offline: "غير متصل",
    sync: "مزامنة",
    battery: "البطارية",
    time: "الوقت",
    dailySummary: "ملخص اليوم",
    welcome: "مرحبا",
    confirmLogout: "تأكيد تسجيل الخروج",
    yes: "نعم",
    no: "لا",
    history: "السجل",
    currency: "درهم",
    syncStatus: "حالة المزامنة",
    lastSync: "آخر مزامنة",
    pendingSync: "عمليات معلقة",
    syncError: "خطأ في المزامنة",
    syncNow: "مزامنة الآن",
    resetData: "إعادة تعيين البيانات",
  },
  fr: {
    preOrders: "Préventes",
    ordersReview: "C.Commandes",
    delivery: "Livraison de Commandes",
    chargementRequest: "Demande Chargement Prochain",
    directSales: "Nouvelle Facture",
    salesReview: "Ventes Rapports",
    creditSales: "Ventes Crédit",
    returns: "Avoirs",
    returnsReview: "C.Avoirs",
    inventory: "État du Stock",
    stockChange: "Stock (Change)",
    change: "Change",
    searchClient: "Liste des Clients",
    addClient: "Ajouter Client",
    transfersList: "Liste Transferts",
    expenses: "Dépenses",
    salesByProduct: "Ventes par Produit",
    back: "Retour",
    newTransfer: "Nouveau Transfert",
    transferType: "Type de Transfert",
    transferOut: "Sortie de Marchandise",
    transferIn: "Réception de Marchandise",
    sourceWarehouse: "Entrepôt / Camion Source",
    destinationWarehouse: "Entrepôt / Camion Destination",
    product: "Produit",
    quantity: "Quantité",
    notes: "Notes",
    confirm: "Confirmer",
    cancel: "Annuler",
    save: "Enregistrer",
    category: "Catégorie",
    amount: "Montant",
    date: "Date",
    description: "Description",
    total: "Total",
    today: "Aujourd'hui",
    cumulative: "Cumulé",
    selectClient: "Sélectionner Client",
    client: "Client",
    products: "Produits",
    quantities: "Quantités",
    status: "Statut",
    pending: "En attente",
    delivered: "Livrée",
    cancelled: "Annulée",
    validateDelivery: "Valider la Livraison",
    order: "Commande",
    orders: "Commandes",
    ready: "Prêt",
    print: "Imprimer",
    search: "Rechercher",
    add: "Ajouter",
    noData: "Aucune donnée",
    loading: "Chargement...",
    error: "Erreur",
    success: "Succès",
    submit: "Soumettre",
    close: "Fermer",
    open: "Ouvrir",
    warehouse: "Entrepôt",
    truck: "Camion",
    stock: "Stock",
    unitPrice: "Prix Unitaire",
    value: "Valeur",
    emballage: "Emballage",
    casiers: "Casiers",
    casier: "Casier",
    consigne: "Consigne",
    carton: "Carton",
    packaging: "Emballage",
    boxes: "Cartons",
    packagingQty: "Capacité du casier",
    units: "Unités",
    fuel: "Gasoil",
    maintenance: "Entretien",
    meals: "Repas",
    washing: "Lavage",
    other: "Autre",
    receipt: "Reçu",
    thermal: "thermique",
    inventoryReceipt: "Bon d'Inventaire",
    seller: "Vendeur",
    sellerCode: "Code Vendeur",
    dateTime: "Date et Heure",
    productCode: "Code Produit",
    productName: "Désignation",
    totalValue: "Total",
    thankYou: "Merci",
    deliveryNote: "Bon de Livraison",
    invoice: "Facture",
    payment: "Paiement",
    cash: "Espèce",
    check: "Chèque",
    credit: "Crédit",
    amountPaid: "Montant Payé",
    balance: "Solde",
    method: "Méthode",
    validate: "Valider",
    items: "Articles",
    qty: "Qté",
    unit: "Unité",
    discount: "Remise",
    totalLine: "Total Ligne",
    price: "Prix",
    cartons: "Cartons",
    remise: "Remise",
    infoEspece: "Info Espèce",
    regAmount: "Montant Encaissé",
    changeDue: "Monnaie",
    infoCheque: "Info Chèque",
    chequeNumber: "N° Chèque",
    dueDate: "Date Échéance",
    infoCredit: "Info Crédit",
    reportedBalance: "Solde Reporté",
    currentBalance: "Solde Actuel",
    newBalance: "Nouveau Solde",
    articles: "articles",
    cart: "Panier",
    famille: "Famille",
    all: "Toutes",
    view: "Vue",
    list: "Liste",
    grid: "Grille",
    searchPlaceholder: "Rechercher...",
    searchBy: "Rechercher par",
    nameOrCode: "Nom ou code",
    noClientFound: "Aucun client trouvé",
    quickClient: "Client Rapide",
    addQuickClient: "Ajouter Client Rapide",
    clientDetails: "Détails Client",
    select: "Sélectionner",
    code: "Code",
    phone: "Téléphone",
    address: "Adresse",
    balanceLabel: "Solde",
    priceType: "Type Prix",
    detail: "Détail",
    gros: "Gros",
    active: "Actif",
    notesLabel: "Notes",
    createdAt: "Créé le",
    updatedAt: "Mis à jour",
    actions: "Actions",
    delete: "Supprimer",
    edit: "Modifier",
    viewDetails: "Voir Détails",
    filter: "Filtrer",
    fromDate: "Du",
    toDate: "Au",
    reset: "Réinitialiser",
    export: "Exporter",
    settings: "Paramètres",
    logout: "Déconnexion",
    login: "Connexion",
    dashboard: "Tableau de Bord",
    home: "Accueil",
    sales: "Ventes",
    purchases: "Achats",
    suppliers: "Fournisseurs",
    reports: "Rapports",
    profile: "Profil",
    language: "Langue",
    arabic: "Arabe",
    french: "Français",
    online: "En ligne",
    offline: "Hors ligne",
    sync: "Sync",
    battery: "Batterie",
    time: "Heure",
    dailySummary: "Résumé Jour",
    welcome: "Bienvenue",
    confirmLogout: "Confirmer la déconnexion",
    yes: "Oui",
    no: "Non",
    history: "Historique",
    currency: "MAD",
    syncStatus: "État Sync",
    lastSync: "Dernière Sync",
    pendingSync: "En attente",
    syncError: "Erreur Sync",
    syncNow: "Sync Maintenant",
    resetData: "Réinitialiser",
  },
}

export function t(lang: Language, key: keyof Translations): string {
  return translations[lang]?.[key] || translations.ar[key] || key
}
