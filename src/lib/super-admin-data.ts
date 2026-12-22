export interface PlatformPackage {
  id: string;
  name: string;
  code: "baslangic" | "standart" | "pro";
  priceMonthly: number;
  priceYearly: number;
  defaultDays: number;
  description: string;
  features: string[];
  active: boolean;
  maxBranches: number | "unlimited";
  maxUsers: number | "unlimited";
}

export interface PlatformBusiness {
  id: string;
  organizationId: string;
  name: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  district: string;
  packageId: string;
  packageName: string;
  startDate: string; // ISO date string YYYY-MM-DD
  endDate: string;   // ISO date string YYYY-MM-DD
  isSuspended: boolean;
  loginEmail: string;
  createdAt: string;
  paymentPending: boolean;
  pendingAmount?: number;
  trade?: string;
}

export interface SubscriptionHistoryRecord {
  id: string;
  businessId: string;
  businessName: string;
  daysAdded: number;
  previousEndDate: string;
  newEndDate: string;
  extendedBy: string;
  createdAt: string;
  note?: string;
}

export interface PlatformPaymentRecord {
  id: string;
  businessId: string;
  businessName: string;
  packageId: string;
  packageName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: "Havale/EFT" | "Kredi Kartı" | "Nakit" | "Diğer";
  status: "COMPLETED" | "PENDING";
  notes?: string;
  invoiceNo?: string;
}

export type BusinessStatus = "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "SUSPENDED";

export const PLATFORM_PACKAGES: PlatformPackage[] = [
  {
    id: "pkg-baslangic",
    name: "Başlangıç Paketi",
    code: "baslangic",
    priceMonthly: 1490,
    priceYearly: 14900,
    defaultDays: 30,
    description: "Küçük ölçekli tek şubeli atölyeler ve yeni başlayan servisler için temel paket.",
    features: [
      "1 Şube",
      "3 Personel Hesabı",
      "Dijital Araç Kabul & İş Emri",
      "Müşteri ve Araç Geçmişi",
      "Temel İş Durum Takibi",
      "Standart E-posta Desteği",
    ],
    active: true,
    maxBranches: 1,
    maxUsers: 3,
  },
  {
    id: "pkg-standart",
    name: "Standart Paket",
    code: "standart",
    priceMonthly: 2890,
    priceYearly: 28900,
    defaultDays: 90,
    description: "Büyüyen servisler için parça, stok ve randevu yönetimini içeren ideal çözüm.",
    features: [
      "2 Şube Desteği",
      "10 Personel Hesabı",
      "Stok ve Kritik Parça Uyarıları",
      "Randevu Takvimi",
      "Teklif ve Müşteri Onay Takibi",
      "WhatsApp & SMS Bildirim Altyapısı",
      "Öncelikli Telefon Desteği",
    ],
    active: true,
    maxBranches: 2,
    maxUsers: 10,
  },
  {
    id: "pkg-pro",
    name: "Pro Paket",
    code: "pro",
    priceMonthly: 4490,
    priceYearly: 44900,
    defaultDays: 365,
    description: "Tam yetkili, çok şubeli servisler için plaka okuma, yapay zeka ve eksiksiz finans paketi.",
    features: [
      "Sınırsız Şube",
      "Sınırsız Personel Hesabı",
      "Kamera ile Plaka Okuma (OCR)",
      "Hazır Bakım Şablonları & Hızlı İşlem Masası",
      "Detaylı Gelir / Gider & Bakiye Takibi",
      "Performans ve Verimlilik Raporları",
      "7/24 Kesintisiz VIP Destek & Yedekleme",
    ],
    active: true,
    maxBranches: "unlimited",
    maxUsers: "unlimited",
  },
];

// Helper: Calculate remaining days
// Helper: Calculate remaining days from actual current date (or optional reference date)
export function calculateRemainingDays(
  endDate: string,
  fromDateStr: string = new Date().toISOString().slice(0, 10),
): number {
  const target = new Date(endDate);
  const from = new Date(fromDateStr);
  if (Number.isNaN(target.getTime()) || Number.isNaN(from.getTime())) return 0;
  const diffTime = target.getTime() - from.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

// Helper: Calculate business status
export function calculateBusinessStatus(
  endDate: string,
  isSuspended: boolean,
  fromDateStr: string = new Date().toISOString().slice(0, 10),
): BusinessStatus {
  if (isSuspended) return "SUSPENDED";
  const days = calculateRemainingDays(endDate, fromDateStr);
  if (days <= 0) return "EXPIRED";
  if (days <= 7) return "EXPIRING_SOON";
  return "ACTIVE";
}

export const STATUS_LABELS: Record<
  BusinessStatus,
  { label: string; tone: "success" | "warning" | "danger" | "neutral"; badgeClass: string }
> = {
  ACTIVE: { label: "Aktif", tone: "success", badgeClass: "badge-active" },
  EXPIRING_SOON: { label: "Süresi Yaklaşıyor", tone: "warning", badgeClass: "badge-expiring" },
  EXPIRED: { label: "Süresi Doldu", tone: "danger", badgeClass: "badge-expired" },
  SUSPENDED: { label: "Askıya Alındı", tone: "neutral", badgeClass: "badge-suspended" },
};

// Demo platform seeding removed; starts clean without synthetic demo records.
export const INITIAL_BUSINESSES: PlatformBusiness[] = [];

export const INITIAL_EXTENSION_LOGS: SubscriptionHistoryRecord[] = [];

export const INITIAL_PLATFORM_PAYMENTS: PlatformPaymentRecord[] = [];

export type TenantSubscriptionStatus = "NONE" | BusinessStatus;

export type ResolvedTenantSubscription = {
  status: TenantSubscriptionStatus;
  organizationName: string;
  ownerName: string;
  packageName?: string;
  startDate?: string;
  endDate?: string;
  remainingDays?: number;
  features: string[];
};

const PACKAGE_BY_PLAN: Record<string, PlatformPackage> = {
  baslangic: PLATFORM_PACKAGES[0],
  standart: PLATFORM_PACKAGES[1],
  atolye: PLATFORM_PACKAGES[1],
  pro: PLATFORM_PACKAGES[2],
  profesyonel: PLATFORM_PACKAGES[2],
};

function toIsoDateOnly(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10);
}

export function resolveTenantSubscription(input: {
  activeTenantInfo?: {
    organizationId?: string;
    organizationName?: string;
    displayName?: string;
    createdAt?: string;
    plan?: string;
    subscriptionStartDate?: string;
    subscriptionEndDate?: string;
    subscriptionPackageName?: string;
    subscriptionSuspended?: boolean;
  } | null;
  localBusinesses?: readonly PlatformBusiness[];
  serverBackendReady?: boolean;
  referenceDateStr?: string;
}): ResolvedTenantSubscription {
  const info = input.activeTenantInfo;
  const organizationId = info?.organizationId?.trim() || "";
  const organizationName = info?.organizationName?.trim() || "";
  const ownerFromSession = info?.displayName?.trim() || organizationName || "";

  // Match super-admin local repository ONLY in local non-backend mode and strictly by organizationId
  const matchedBiz =
    !input.serverBackendReady && organizationId
      ? (input.localBusinesses ?? []).find(
          (b) => b.organizationId && b.organizationId === organizationId,
        )
      : undefined;

  if (matchedBiz && toIsoDateOnly(matchedBiz.endDate)) {
    const endDate = toIsoDateOnly(matchedBiz.endDate)!;
    const startDate = toIsoDateOnly(matchedBiz.startDate);
    const remainingDays = calculateRemainingDays(endDate, input.referenceDateStr);
    const status = calculateBusinessStatus(
      endDate,
      matchedBiz.isSuspended,
      input.referenceDateStr,
    );
    const pkg =
      PLATFORM_PACKAGES.find((p) => p.id === matchedBiz.packageId) ??
      PACKAGE_BY_PLAN[matchedBiz.packageName.toLowerCase()];
    return {
      status,
      organizationName: matchedBiz.name || organizationName,
      ownerName: matchedBiz.ownerName || ownerFromSession,
      packageName: matchedBiz.packageName || pkg?.name || "SanayiPro Paketi",
      startDate,
      endDate,
      remainingDays,
      features: pkg?.features ?? [],
    };
  }

  const endDate = toIsoDateOnly(info?.subscriptionEndDate);
  if (!endDate) {
    return {
      status: "NONE",
      organizationName,
      ownerName: ownerFromSession,
      features: [],
    };
  }

  const startDate =
    toIsoDateOnly(info?.subscriptionStartDate) || toIsoDateOnly(info?.createdAt);
  const remainingDays = calculateRemainingDays(endDate, input.referenceDateStr);
  const status = calculateBusinessStatus(
    endDate,
    Boolean(info?.subscriptionSuspended),
    input.referenceDateStr,
  );
  const planKey = (info?.plan || "").trim().toLowerCase();
  const matchedPkg =
    PACKAGE_BY_PLAN[planKey] ??
    PLATFORM_PACKAGES.find(
      (p) =>
        p.name.toLowerCase() ===
        (info?.subscriptionPackageName || "").trim().toLowerCase(),
    );

  return {
    status,
    organizationName,
    ownerName: ownerFromSession,
    packageName:
      info?.subscriptionPackageName?.trim() ||
      matchedPkg?.name ||
      "Aktif İşletme Lisansı",
    startDate,
    endDate,
    remainingDays,
    features: matchedPkg?.features ?? [],
  };
}
