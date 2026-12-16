"use client";

import React, { createContext, useContext, useMemo, useCallback, type ReactNode } from "react";
import { createSuperAdminBusinessAction } from "@/app/super-admin/actions";
import {
  PLATFORM_PACKAGES,
  INITIAL_BUSINESSES,
  INITIAL_EXTENSION_LOGS,
  INITIAL_PLATFORM_PAYMENTS,
  calculateRemainingDays,
  calculateBusinessStatus,
  type PlatformPackage,
  type PlatformBusiness,
  type SubscriptionHistoryRecord,
  type PlatformPaymentRecord,
} from "./super-admin-data";
import { useLocalRepository } from "./local-repository";

export interface SuperAdminAlert {
  id: string;
  type: "expiring" | "expired" | "payment" | "suspended";
  severity: "info" | "warning" | "danger";
  title: string;
  subtitle: string;
  daysRemaining?: number;
  businessId?: string;
  href?: string;
}

interface SuperAdminContextType {
  businesses: PlatformBusiness[];
  packages: PlatformPackage[];
  extensionLogs: SubscriptionHistoryRecord[];
  payments: PlatformPaymentRecord[];
  stats: {
    activeCount: number;
    expiringCount: number;
    expiredCount: number;
    newThisMonthCount: number;
    pendingCollectionCount: number;
  };
  alerts: SuperAdminAlert[];
  extendSubscription: (businessId: string, days: number, note?: string) => boolean;
  changePackage: (businessId: string, packageId: string) => boolean;
  toggleSuspension: (businessId: string) => boolean;
  createBusiness: (input: {
    name: string;
    ownerName: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    district: string;
    branchName?: string;
    loginEmail: string;
    tempPassword: string;
    packageId: string;
    startDate: string;
    days: number;
  }) => Promise<{ business?: PlatformBusiness; error?: string }>;
  recordPayment: (payment: {
    businessId: string;
    amount: number;
    paymentDate: string;
    paymentMethod: "Havale/EFT" | "Kredi Kartı" | "Nakit" | "Diğer";
    status: "COMPLETED" | "PENDING";
    notes?: string;
  }) => void;
  getBusinessById: (id: string) => PlatformBusiness | undefined;
  serverBackendReady: boolean;
}

const SuperAdminContext = createContext<SuperAdminContextType | null>(null);

export function SuperAdminProvider({
  children,
  initialBusinesses,
  serverBackendReady = false,
  localPersistenceEnabled = false,
}: {
  children: ReactNode;
  initialBusinesses?: PlatformBusiness[];
  serverBackendReady?: boolean;
  localPersistenceEnabled?: boolean;
}) {
  const allowLocal = localPersistenceEnabled && !serverBackendReady;
  const [localBusinesses, setLocalBusinesses] = useLocalRepository<PlatformBusiness[]>(
    "super-admin:businesses",
    INITIAL_BUSINESSES,
    allowLocal,
  );
  const businesses = serverBackendReady
    ? (initialBusinesses ?? INITIAL_BUSINESSES)
    : localBusinesses;
  const setBusinesses = setLocalBusinesses;
  const [packages] = useLocalRepository<PlatformPackage[]>(
    "super-admin:packages",
    PLATFORM_PACKAGES,
    allowLocal,
  );
  const [extensionLogs, setExtensionLogs] = useLocalRepository<SubscriptionHistoryRecord[]>(
    "super-admin:extension-logs",
    INITIAL_EXTENSION_LOGS,
    allowLocal,
  );
  const [payments, setPayments] = useLocalRepository<PlatformPaymentRecord[]>(
    "super-admin:payments",
    INITIAL_PLATFORM_PAYMENTS,
    allowLocal,
  );

  // Stats calculation
  const stats = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let expired = 0;
    let newThisMonth = 0;
    let pendingCollection = 0;

    for (const b of businesses) {
      const status = calculateBusinessStatus(b.endDate, b.isSuspended);
      if (status === "ACTIVE") active++;
      if (status === "EXPIRING_SOON") expiring++;
      if (status === "EXPIRED") expired++;
      if (b.paymentPending) pendingCollection++;

      // Check if created in current month
      const currentMonth = new Date().toISOString().slice(0, 7);
      if (b.createdAt && b.createdAt.startsWith(currentMonth)) {
        newThisMonth++;
      }
    }

    return {
      activeCount: active,
      expiringCount: expiring,
      expiredCount: expired,
      newThisMonthCount: newThisMonth,
      pendingCollectionCount: pendingCollection,
    };
  }, [businesses]);

  // Smart Alerts generation
  const alerts = useMemo<SuperAdminAlert[]>(() => {
    const list: SuperAdminAlert[] = [];

    // Expiring soon businesses
    const expiringBusinesses = businesses
      .map((b) => ({
        ...b,
        remainingDays: calculateRemainingDays(b.endDate),
        status: calculateBusinessStatus(b.endDate, b.isSuspended),
      }))
      .filter((b) => b.status === "EXPIRING_SOON" || b.status === "EXPIRED")
      .sort((a, b) => a.remainingDays - b.remainingDays);

    if (expiringBusinesses.length > 0) {
      list.push({
        id: "alert-summary-expiring",
        type: "expiring",
        severity: "warning",
        title: `Paketinin bitmesine 7 gün veya daha az kalan ${expiringBusinesses.length} işletme var.`,
        subtitle: "Yenileme görüşmeleri ve tahsilat takibi önerilir.",
        href: "/super-admin/businesses?filter=expiring",
      });
    }

    for (const b of expiringBusinesses) {
      const days = b.remainingDays;
      let severity: "info" | "warning" | "danger" = "info";
      if (days <= 0) severity = "danger";
      else if (days === 1) severity = "danger";
      else if (days <= 3) severity = "warning";

      const title =
        days <= 0
          ? `${b.name} işletmesinin paket süresi doldu!`
          : days === 1
            ? `${b.name} işletmesinin paketi bugün / yarın sona eriyor!`
            : `${b.name} işletmesinin paketinin bitmesine ${days} gün kaldı.`;

      list.push({
        id: `alert-biz-${b.id}`,
        type: days <= 0 ? "expired" : "expiring",
        severity,
        title,
        subtitle: `${b.city} / ${b.district} · ${b.packageName} · Yetkili: ${b.ownerName} (${b.phone})`,
        daysRemaining: days,
        businessId: b.id,
        href: `/super-admin/businesses/${b.id}`,
      });
    }

    // Pending payment alerts
    const pendingBusinesses = businesses.filter((b) => b.paymentPending);
    if (pendingBusinesses.length > 0) {
      list.push({
        id: "alert-pending-payments",
        type: "payment",
        severity: "warning",
        title: `Tahsilat bekleyen ${pendingBusinesses.length} işletme kaydı bulunuyor.`,
        subtitle: "Abonelik dekontu veya ödeme onayı bekleyen servisler.",
        href: "/super-admin/payments",
      });
    }

    return list;
  }, [businesses]);

  // Extend Subscription
  const extendSubscription = useCallback(
    (businessId: string, days: number, note = "Süper Admin paket uzatma işlemi"): boolean => {
      if (serverBackendReady) return false;
      const biz = businesses.find((b) => b.id === businessId);
      if (!biz) return false;

      // Calculate new end date based on current end date (or today if expired)
      const baseDate = new Date(biz.endDate);
      const today = new Date();
      const effectiveBase = baseDate > today ? baseDate : today;

      const newEnd = new Date(effectiveBase);
      newEnd.setDate(newEnd.getDate() + days);
      const newEndDateStr = newEnd.toISOString().split("T")[0];

      // Update business
      setBusinesses((prev) =>
        prev.map((item) =>
          item.id === businessId
            ? { ...item, endDate: newEndDateStr, isSuspended: false }
            : item,
        ),
      );

      // Append extension log
      const newLog: SubscriptionHistoryRecord = {
        id: `ext-${Date.now()}`,
        businessId,
        businessName: biz.name,
        daysAdded: days,
        previousEndDate: biz.endDate,
        newEndDate: newEndDateStr,
        extendedBy: "Platform Süper Admin",
        createdAt: new Date().toISOString(),
        note,
      };

      setExtensionLogs((prev) => [newLog, ...prev]);
      return true;
    },
    [serverBackendReady, businesses, setBusinesses, setExtensionLogs],
  );

  // Change Package
  const changePackage = useCallback(
    (businessId: string, packageId: string): boolean => {
      if (serverBackendReady) return false;
      const pkg = packages.find((p) => p.id === packageId);
      if (!pkg) return false;

      setBusinesses((prev) =>
        prev.map((item) =>
          item.id === businessId
            ? { ...item, packageId: pkg.id, packageName: pkg.name }
            : item,
        ),
      );
      return true;
    },
    [serverBackendReady, packages, setBusinesses],
  );

  // Toggle Suspension
  const toggleSuspension = useCallback(
    (businessId: string): boolean => {
      if (serverBackendReady) return false;
      setBusinesses((prev) =>
        prev.map((item) =>
          item.id === businessId
            ? { ...item, isSuspended: !item.isSuspended }
            : item,
        ),
      );
      return true;
    },
    [serverBackendReady, setBusinesses],
  );

  // Create Business (server-verified account creation + local platform catalog update)
  const createBusiness = useCallback(
    async (input: {
      name: string;
      ownerName: string;
      phone: string;
      email: string;
      address: string;
      city: string;
      district: string;
      branchName?: string;
      loginEmail: string;
      tempPassword: string;
      packageId: string;
      startDate: string;
      days: number;
    }): Promise<{ business?: PlatformBusiness; error?: string }> => {
      const serverRes = await createSuperAdminBusinessAction({
        organizationName: input.name,
        ownerName: input.ownerName,
        branchName: input.branchName,
        loginEmail: input.loginEmail,
        tempPassword: input.tempPassword,
        packageId: input.packageId,
        startDate: input.startDate,
        days: input.days,
      });
      if (!serverRes.ok) {
        return { error: serverRes.error };
      }

      const pkg = packages.find((p) => p.id === input.packageId) || packages[1];
      const newId = `biz-${Date.now().toString(36)}`;

      const newBiz: PlatformBusiness = {
        id: newId,
        organizationId: serverRes.data.organizationId,
        name: input.name,
        ownerName: input.ownerName,
        phone: input.phone,
        email: input.email,
        address: input.address,
        city: input.city,
        district: input.district,
        packageId: pkg.id,
        packageName: pkg.name,
        startDate: serverRes.data.startDate,
        endDate: serverRes.data.endDate,
        isSuspended: false,
        loginEmail: serverRes.data.loginEmail,
        createdAt: new Date().toISOString().split("T")[0],
        paymentPending: false,
      };

      setBusinesses((prev) => [newBiz, ...prev]);

      // Initial subscription log
      const initialLog: SubscriptionHistoryRecord = {
        id: `ext-${Date.now()}`,
        businessId: newId,
        businessName: input.name,
        daysAdded: input.days,
        previousEndDate: serverRes.data.startDate,
        newEndDate: serverRes.data.endDate,
        extendedBy: "Platform Süper Admin",
        createdAt: new Date().toISOString(),
        note: `Yeni işletme hesabı açılışı (${input.days} günlük ${pkg.name})`,
      };
      setExtensionLogs((prev) => [initialLog, ...prev]);

      return { business: newBiz };
    },
    [packages, setBusinesses, setExtensionLogs],
  );

  // Record Payment
  const recordPayment = useCallback(
    (input: {
      businessId: string;
      amount: number;
      paymentDate: string;
      paymentMethod: "Havale/EFT" | "Kredi Kartı" | "Nakit" | "Diğer";
      status: "COMPLETED" | "PENDING";
      notes?: string;
    }) => {
      if (serverBackendReady) return;
      const biz = businesses.find((b) => b.id === input.businessId);
      const pkg = packages.find((p) => p.id === biz?.packageId) || packages[0];

      const newPayment: PlatformPaymentRecord = {
        id: `pay-${Date.now()}`,
        businessId: input.businessId,
        businessName: biz?.name || "İşletme",
        packageId: pkg.id,
        packageName: pkg.name,
        amount: input.amount,
        paymentDate: input.paymentDate || new Date().toISOString().split("T")[0],
        paymentMethod: input.paymentMethod,
        status: input.status,
        notes: input.notes,
        invoiceNo: `SP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      };

      setPayments((prev) => [newPayment, ...prev]);

      // If completed payment, mark business pending status resolved
      if (input.status === "COMPLETED") {
        setBusinesses((prev) =>
          prev.map((b) =>
            b.id === input.businessId
              ? { ...b, paymentPending: false, pendingAmount: undefined }
              : b,
          ),
        );
      }
    },
    [serverBackendReady, businesses, packages, setPayments, setBusinesses],
  );

  const getBusinessById = useCallback(
    (id: string) => businesses.find((b) => b.id === id),
    [businesses],
  );

  const value = useMemo(
    () => ({
      businesses,
      packages,
      extensionLogs,
      payments,
      stats,
      alerts,
      extendSubscription,
      changePackage,
      toggleSuspension,
      createBusiness,
      recordPayment,
      getBusinessById,
      serverBackendReady,
    }),
    [
      businesses,
      packages,
      extensionLogs,
      payments,
      stats,
      alerts,
      extendSubscription,
      changePackage,
      toggleSuspension,
      createBusiness,
      recordPayment,
      getBusinessById,
      serverBackendReady,
    ],
  );

  return (
    <SuperAdminContext.Provider value={value}>
      {children}
    </SuperAdminContext.Provider>
  );
}

export function useSuperAdmin() {
  const ctx = useContext(SuperAdminContext);
  if (!ctx) {
    throw new Error("useSuperAdmin must be used within a SuperAdminProvider");
  }
  return ctx;
}
