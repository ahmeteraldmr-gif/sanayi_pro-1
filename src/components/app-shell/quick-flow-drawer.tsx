"use client";

import { useState, useMemo, useEffect, useRef, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Camera,
  CarFront,
  CheckCircle2,
  History,
  Phone,
  Plus,
  Search,
  UserCheck,
  Wallet,
  X,
  AlertTriangle,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  collectibleOpenBalance,
  formatPlate,
  isActive,
  money,
  normalizeSearch,
  number,
  parseQuickMileageInput,
  defaultAppointmentTime,
  workOrderRef,
  type Customer,
  type IntakePhoto,
  type Vehicle,
} from "@/lib/demo-data";
import { readPhoto } from "@/lib/photo-file";
import { useDemo } from "./demo-provider";
import { useOperations } from "@/components/modules/operations-store";

export const SERVICE_TEMPLATES = [
  { id: "oil", label: "Yağ Bakımı", desc: "Motor yağı ve filtre değişimi", defaultPrice: 2800 },
  { id: "periodic", label: "Periyodik Bakım", desc: "10.000 / 15.000 km standart bakım", defaultPrice: 4200 },
  { id: "brake_check", label: "Fren Kontrolü", desc: "Ön / arka fren sistemi ve hidrolik kontrolü", defaultPrice: 850 },
  { id: "brake_pads", label: "Balata Değişimi", desc: "Ön fren balatası sökme / takma", defaultPrice: 3200 },
  { id: "ac", label: "Klima Bakımı", desc: "Klima gaz dolumu ve polen filtresi", defaultPrice: 1900 },
  { id: "battery", label: "Akü Kontrolü", desc: "Akü şarj ve marş sistemi ölçümü", defaultPrice: 600 },
  { id: "diag", label: "Arıza Tespiti", desc: "OBD cihazı ile bilgisayarlı arıza teşhisi", defaultPrice: 1200 },
  { id: "tire", label: "Lastik İşlemi", desc: "Balans, rotasyon ve hava basıncı", defaultPrice: 950 },
] as const;

function todayDateInput(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

interface QuickFlowDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPlate?: string;
  initialVehicleId?: string;
  initialCustomerId?: string;
}

export function QuickFlowDrawer({
  open,
  onOpenChange,
  initialPlate = "",
  initialVehicleId = "",
  initialCustomerId = "",
}: QuickFlowDrawerProps) {
  const router = useRouter();
  const demo = useDemo();
  const { data: operations } = useOperations();

  const [activeTab, setActiveTab] = useState<
    "intake" | "appointment" | "history" | "payment"
  >("intake");

  const activeTemplates = useMemo(() => {
    if (demo.activeBranchProfile?.quickActions?.length) {
      return demo.activeBranchProfile.quickActions.map((qa) => ({
        id: qa.id,
        label: qa.title,
        desc: qa.description,
        defaultPrice: qa.defaultPrice,
      }));
    }
    return SERVICE_TEMPLATES;
  }, [demo.activeBranchProfile]);

  const [searchPlateQuery, setSearchPlateQuery] = useState(initialPlate);
  const [selectedVehicleOverrideId, setSelectedVehicleOverrideId] = useState("");
  const [selectedOperations, setSelectedOperations] = useState<string[]>([]);
  const [customOperationInput, setCustomOperationInput] = useState("");
  const [complaintText, setComplaintText] = useState("");
  const [technicianNote, setTechnicianNote] = useState("");
  const [startDate, setStartDate] = useState(todayDateInput);
  const [mileageInput, setMileageInput] = useState<string>("");
  const [mileageError, setMileageError] = useState<string>("");
  const [fuelInput, setFuelInput] = useState<string>("");
  const [selectedTechId, setSelectedTechId] = useState<string>("");
  const [photos, setPhotos] = useState<IntakePhoto[]>([]);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string>("");
  const [pendingApptId, setPendingApptId] = useState<string>("");

  const [appointmentAt, setAppointmentAt] = useState<string>(defaultAppointmentTime());
  const [appointmentNote, setAppointmentNote] = useState<string>("");
  const [paymentAmount, setPaymentAmount] = useState<string>("");
  const [newVehiclePlate, setNewVehiclePlate] = useState<string>(initialPlate);
  const [forceCreateVehicle, setForceCreateVehicle] = useState(false);
  const [matchedExistingCustomerId, setMatchedExistingCustomerId] = useState("");
  const [drawerError, setDrawerError] = useState<string>("");
  const errorRef = useRef<HTMLParagraphElement | null>(null);
  const regErrorRef = useRef<HTMLDivElement | null>(null);

  const [prevSessionKey, setPrevSessionKey] = useState(
    `${open}|${initialPlate}|${initialVehicleId}|${initialCustomerId}`,
  );
  const currentSessionKey = `${open}|${initialPlate}|${initialVehicleId}|${initialCustomerId}`;
  if (prevSessionKey !== currentSessionKey) {
    setPrevSessionKey(currentSessionKey);
    if (open) {
      setSearchPlateQuery(initialPlate);
      setNewVehiclePlate(initialPlate);
      setSelectedVehicleOverrideId(initialVehicleId);
      setForceCreateVehicle(false);
      setMatchedExistingCustomerId("");
      setActiveTab("intake");
      setDrawerError("");
      setMileageError("");
      setComplaintText("");
      setTechnicianNote("");
      setStartDate(todayDateInput());
      setPhotos([]);
      setMileageInput("");
      setFuelInput("");
      setSelectedTechId("");
      setPaymentAmount("");
      setIsSubmitting(false);
      setSelectedOperations([]);
      setCustomOperationInput("");
      setPendingOrderId("");
      setPendingApptId("");
    }
  }

  const effectivePlateLookup = searchPlateQuery.trim() || initialPlate.trim();

  const { foundVehicle, foundCustomer, activeOrder, allCustomerVehicles, vehicleOrders } =
    useMemo(() => {
      let v: Vehicle | undefined;
      let c: Customer | undefined;

      if (selectedVehicleOverrideId) {
        v = demo.vehicles.find((item) => item.id === selectedVehicleOverrideId);
        if (v) c = demo.customers.find((item) => item.id === v!.customerId);
      } else if (initialVehicleId) {
        v = demo.vehicles.find((item) => item.id === initialVehicleId);
        if (v) c = demo.customers.find((item) => item.id === v!.customerId);
      } else if (effectivePlateLookup) {
        const formatted = formatPlate(effectivePlateLookup) || effectivePlateLookup;
        v = demo.vehicles.find(
          (item) => normalizeSearch(item.plate) === normalizeSearch(formatted),
        );
        if (v) c = demo.customers.find((item) => item.id === v!.customerId);
      } else if (initialCustomerId) {
        c = demo.customers.find((item) => item.id === initialCustomerId);
        if (c) {
          v = demo.vehicles.find((item) => item.customerId === c!.id && item.active !== false);
        }
      }

      const order = v
        ? demo.orders.find(
            (o) => o.vehicleId === v!.id && o.branchId === demo.branchId && isActive(o.status),
          )
        : undefined;

      const custVehicles = c
        ? demo.vehicles.filter((item) => item.customerId === c!.id)
        : [];

      const historyOrders = v
        ? demo.orders
            .filter((o) => o.vehicleId === v!.id)
            .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        : [];

      return {
        foundVehicle: v,
        foundCustomer: c,
        activeOrder: order,
        allCustomerVehicles: custVehicles,
        vehicleOrders: historyOrders,
      };
    }, [
      selectedVehicleOverrideId,
      initialVehicleId,
      effectivePlateLookup,
      initialCustomerId,
      demo.vehicles,
      demo.customers,
      demo.orders,
      demo.branchId,
    ]);

  const branchTechs = useMemo(() => {
    const sameBranch = operations.employees.filter(
      (e) => e.branchId === demo.branchId && e.active,
    );
    if (sameBranch.length > 0 || demo.isDemo) return sameBranch;
    return operations.employees.filter((e) => e.active);
  }, [operations.employees, demo.branchId, demo.isDemo]);

  const sortedTechs = useMemo(() => {
    return [...branchTechs].sort((a, b) => {
      if (demo.currentUser.isTechnician) {
        const aIsMe =
          a.id === "mehmet" ||
          a.name.toLowerCase() === demo.currentUser.name.toLowerCase();
        const bIsMe =
          b.id === "mehmet" ||
          b.name.toLowerCase() === demo.currentUser.name.toLowerCase();
        if (aIsMe && !bIsMe) return -1;
        if (bIsMe && !aIsMe) return 1;
      }
      const aBusy = demo.orders.filter(
        (o) => (o.technicianId === a.id || o.assigneeIds.includes(a.id)) && isActive(o.status),
      ).length;
      const bBusy = demo.orders.filter(
        (o) => (o.technicianId === b.id || o.assigneeIds.includes(b.id)) && isActive(o.status),
      ).length;
      return aBusy - bBusy;
    });
  }, [branchTechs, demo.orders, demo.currentUser.isTechnician, demo.currentUser.name]);

  const matchingSearchVehicles = useMemo(() => {
    const q = normalizeSearch(searchPlateQuery);
    if (!q) return demo.vehicles.slice(0, 6);
    return demo.vehicles
      .filter((v) => {
        const owner = demo.customers.find((c) => c.id === v.customerId);
        return normalizeSearch(`${v.plate} ${v.model} ${owner?.name ?? ""}`).includes(q);
      })
      .slice(0, 6);
  }, [searchPlateQuery, demo.vehicles, demo.customers]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (typeof document !== "undefined") {
        if (document.body.style.pointerEvents === "none") {
          document.body.style.pointerEvents = "";
        }
        if (document.body.style.overflow === "hidden") {
          document.body.style.overflow = "";
        }
      }
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!drawerError) return;
    errorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    regErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [drawerError]);

  if (!open) return null;

  const toggleOperation = (label: string) => {
    setSelectedOperations((curr) =>
      curr.includes(label) ? curr.filter((item) => item !== label) : [...curr, label],
    );
  };

  const addCustomOperation = () => {
    const clean = customOperationInput.trim();
    if (!clean) return;
    if (!selectedOperations.includes(clean)) {
      setSelectedOperations((curr) => [...curr, clean]);
    }
    setCustomOperationInput("");
  };

  const handlePhotoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    setReadingPhoto(true);
    setDrawerError("");
    try {
      const next: IntakePhoto[] = [];
      for (const file of files.slice(0, 4)) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) continue;
        if (file.size > 8 * 1024 * 1024) continue;
        const dataUrl = await readPhoto(file);
        next.push({
          area: `Hızlı Kayıt #${photos.length + next.length + 1}`,
          name: file.name,
          dataUrl,
        });
      }
      if (!next.length) {
        setDrawerError("Yalnızca JPG, PNG veya WebP görseller (en fazla 8 MB) eklenebilir.");
      } else {
        setPhotos((curr) => [...curr, ...next].slice(0, 6));
      }
    } catch {
      setDrawerError("Fotoğraf yüklenirken hata oluştu.");
    } finally {
      setReadingPhoto(false);
    }
  };

  const handleQuickIntakeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!foundVehicle) {
      setDrawerError("Önce kayıtlı bir araç seçin veya yeni araç oluşturun.");
      return;
    }
    setDrawerError("");
    setMileageError("");

    const opsList = [...selectedOperations];
    if (customOperationInput.trim() && !opsList.includes(customOperationInput.trim())) {
      opsList.push(customOperationInput.trim());
    }
    const finalComplaint =
      complaintText.trim() ||
      (opsList.length ? `${opsList.join(", ")} işlemi talep edildi` : "");

    if (!finalComplaint) {
      setDrawerError("Lütfen en az bir yapılacak işlem seçin veya müşteri şikâyetini yazın.");
      return;
    }

    const minKm = foundVehicle.lastService?.mileage ?? 0;
    const parsedMileageResult = parseQuickMileageInput(mileageInput, minKm);
    if (!parsedMileageResult.ok) {
      setMileageError(parsedMileageResult.error);
      setDrawerError(parsedMileageResult.error);
      return;
    }
    const resolvedMileage = parsedMileageResult.value;

    let resolvedFuel: number | null = null;
    if (fuelInput.trim()) {
      const parsedFuel = Number(fuelInput.trim());
      if (!Number.isFinite(parsedFuel) || parsedFuel < 0 || parsedFuel > 100) {
        setDrawerError("Yakıt seviyesi %0 ile %100 arasında olmalıdır.");
        return;
      }
      resolvedFuel = Math.round(parsedFuel);
    }

    const cleanStartDate =
      startDate && Number.isFinite(Date.parse(`${startDate}T18:00:00+03:00`))
        ? startDate
        : todayDateInput();
    const techId = selectedTechId || sortedTechs[0]?.id || "unassigned";
    const dueIso = new Date(
      Math.max(
        Date.now() + 4 * 3600 * 1000,
        Date.parse(`${cleanStartDate}T18:00:00+03:00`) || 0,
      ),
    ).toISOString();

    const orderId = pendingOrderId || crypto.randomUUID();
    if (!pendingOrderId) {
      setPendingOrderId(orderId);
    }

    setIsSubmitting(true);
    try {
      const result = await demo.acceptVehicleAsync({
        id: orderId,
        vehicleId: foundVehicle.id,
        mileage: resolvedMileage,
        fuel: resolvedFuel,
        damage: "Hızlı servis kabulünde hasar kaydı girilmedi.",
        complaint: finalComplaint,
        technicianId: techId,
        dueAt: dueIso,
        startedAt: cleanStartDate ? `${cleanStartDate}T09:00:00+03:00` : undefined,
        technicianNote: technicianNote.trim() || undefined,
        plannedOperations: opsList,
        checklist: {
          registration: "na",
          key: "na",
          spare: "na",
          tools: "na",
          valuables: "na",
        },
        photos,
      });

      if (result.error) {
        setDrawerError(result.error);
        return;
      }
      if (!result.orderId) {
        setDrawerError("İş emri oluşturulamadı. Bilgileriniz korundu; lütfen tekrar deneyin.");
        return;
      }

      setPendingOrderId("");
      onOpenChange(false);
      router.push(`/app/work-orders/${result.orderId}`);
    } catch (err) {
      setDrawerError(
        err instanceof Error && err.message
          ? err.message
          : "İş emri sunucuya kaydedilemedi. Bilgileriniz korundu; tekrar deneyebilirsiniz.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAppointmentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!foundVehicle || isSubmitting) return;
    setDrawerError("");
    const apptId = pendingApptId || crypto.randomUUID();
    if (!pendingApptId) {
      setPendingApptId(apptId);
    }
    setIsSubmitting(true);
    try {
      const res = await demo.addAppointmentAsync(
        foundVehicle.id,
        appointmentAt,
        appointmentNote || "Servis ve bakım randevusu",
        selectedTechId || sortedTechs[0]?.id,
        "Planlandı",
        60,
        apptId,
      );
      if (!res.ok) {
        setDrawerError(
          res.error || "Randevu kaydedilemedi. Tarihi veya mevcut randevuları kontrol edin.",
        );
        return;
      }
      setPendingApptId("");
      onOpenChange(false);
    } catch {
      setDrawerError("Randevu sunucuya kaydedilemedi. Bilgileriniz korundu; tekrar deneyin.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePaymentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeOrder || demo.currentUser.isTechnician || isSubmitting) return;
    setDrawerError("");
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const rawAmount = String(fd.get("paymentAmount") ?? paymentAmount)
      .trim()
      .replace(/\s+/g, "")
      .replace(",", ".");
    const amt = Number(rawAmount);
    setIsSubmitting(true);
    try {
      const res = await demo.collectPaymentAsync(activeOrder.id, amt);
      if (!res.ok) {
        setDrawerError(res.error || "Tahsilat tutarını kontrol edin.");
        return;
      }
      setPaymentAmount("");
    } catch {
      setDrawerError("Tahsilat sunucuya kaydedilemedi. Tekrar deneyin.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNewVehicleSubmit = async (e: FormEvent, overrideCustomerId = "") => {
    e.preventDefault();
    if (isSubmitting) return;
    setDrawerError("");
    setMatchedExistingCustomerId("");
    const form = new FormData(e.currentTarget as HTMLFormElement);
    const plate = String(form.get("plate") || newVehiclePlate || searchPlateQuery);
    const name = String(form.get("name") || "").trim();
    const phone = String(form.get("phone") || "").trim();
    const brand = String(form.get("brand") || "").trim();
    const model = String(form.get("model") || "").trim();
    const yearStr = String(form.get("year") || "").trim();
    const yearNum = yearStr ? Number(yearStr) : null;

    if (yearNum !== null && (!Number.isInteger(yearNum) || yearNum < 1950 || yearNum > 2030)) {
      setDrawerError("Model yılı geçerli değil (ör. 2021). Boş bırakabilirsiniz.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await demo.createRecordAsync({
        customerId: overrideCustomerId,
        name,
        phone,
        plate,
        brand,
        model,
        year: yearNum,
        mileage: null,
        fuelType: undefined,
      });

      if (res.error) {
        if (res.field === "phone") {
          const cleanDigits = phone.replace(/\D/g, "");
          const matched = cleanDigits
            ? demo.customers.find((c) => c.phone.replace(/\D/g, "") === cleanDigits)
            : undefined;
          if (matched) setMatchedExistingCustomerId(matched.id);
        }
        setDrawerError(res.error);
        return;
      }

      if (res.vehicle) {
        setSelectedVehicleOverrideId(res.vehicle.id);
        setSearchPlateQuery(res.vehicle.plate);
        setForceCreateVehicle(false);
        setMatchedExistingCustomerId("");
        setActiveTab("intake");
        setMileageInput("");
        setMileageError("");
        demo.announce(`${res.vehicle.plate} kaydedildi. Şimdi iş emrini tamamlayabilirsiniz.`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const showRegistrationForm = forceCreateVehicle || (!foundVehicle && (Boolean(effectivePlateLookup) || forceCreateVehicle));

  const drawerContent = (
    <div className="ux-drawer-backdrop" onClick={() => onOpenChange(false)}>
      <aside
        className="ux-quick-flow-drawer"
        role="dialog"
        aria-label="Hızlı İş Emri ve Araç İşlemleri"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ux-drawer-head">
          <div>
            <span className="app-overline">HIZLI SERVİS MODU</span>
            <h2>
              {foundVehicle
                ? foundVehicle.plate
                : showRegistrationForm
                  ? "Yeni Araç Kaydı"
                  : "Plaka veya Araç Seçin"}
            </h2>
          </div>
          <button
            type="button"
            className="app-icon-button"
            onClick={() => onOpenChange(false)}
            aria-label="Çekmeceyi kapat"
          >
            <X size={20} />
          </button>
        </div>

        {/* Plaka arama çubuğu (plaka seçili değilken veya araç değiştirmek için) */}
        {!initialVehicleId && (
          <div className="ux-drawer-quick-search">
            <label className="ux-drawer-search-box">
              <Search size={16} />
              <input
                type="text"
                value={searchPlateQuery}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setSearchPlateQuery(val);
                  setNewVehiclePlate(val);
                  setSelectedVehicleOverrideId("");
                  setForceCreateVehicle(false);
                  setDrawerError("");
                }}
                placeholder="Plaka veya müşteri adı ara (ör. 31 ABC 123)..."
              />
              {searchPlateQuery && (
                <button
                  type="button"
                  className="ux-drawer-clear-search"
                  aria-label="Aramayı temizle"
                  onClick={() => {
                    setSearchPlateQuery("");
                    setNewVehiclePlate("");
                    setSelectedVehicleOverrideId("");
                    setForceCreateVehicle(false);
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </label>
          </div>
        )}

        {/* Kayıtlı Araç Listesi (henüz eşleşme yoksa ve yeni kayıt zorlanmadıysa) */}
        {!foundVehicle && !showRegistrationForm && (
          <div className="ux-drawer-vehicle-picker">
            <div className="ux-drawer-picker-head">
              <strong>Kayıtlı Araçlar</strong>
              <button
                type="button"
                className="ux-drawer-new-link"
                onClick={() => {
                  setForceCreateVehicle(true);
                  setDrawerError("");
                }}
              >
                <Plus size={14} /> Yeni Araç Ekle
              </button>
            </div>
            <ul className="ux-drawer-picker-list">
              {matchingSearchVehicles.map((v) => {
                const owner = demo.customers.find((c) => c.id === v.customerId);
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      className="ux-drawer-picker-item"
                      onClick={() => {
                        setSelectedVehicleOverrideId(v.id);
                        setSearchPlateQuery(v.plate);
                        setDrawerError("");
                      }}
                    >
                      <strong className="ux-plate-chip">{v.plate}</strong>
                      <span>
                        <b>{v.model}</b>
                        <small>{owner?.name ?? "Müşteri"}</small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Araç Bulunduysa: Araç & Müşteri & Geçmiş Özeti */}
        {foundVehicle && foundCustomer && !forceCreateVehicle ? (
          <div className="ux-drawer-vehicle-summary">
            <div className="ux-drawer-plate-row">
              <strong className="ux-plate-chip is-large">{foundVehicle.plate}</strong>
              <div>
                <strong>
                  {foundVehicle.model} {foundVehicle.year || ""}
                </strong>
                <small>
                  {foundVehicle.mileage ? `${number(foundVehicle.mileage)} km` : "Km belirtilmedi"}
                  {foundVehicle.fuelType ? ` · ${foundVehicle.fuelType}` : ""}
                </small>
              </div>
            </div>

            <div className="ux-drawer-customer-row">
              <div className="ux-drawer-cust-info">
                <span className="app-avatar">
                  {foundCustomer.name
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <div>
                  <strong>{foundCustomer.name}</strong>
                  <small>{foundCustomer.phone || "Telefon eklenmedi"}</small>
                </div>
              </div>
              {foundCustomer.phone && (
                <a
                  href={`tel:${foundCustomer.phone.replace(/\s+/g, "")}`}
                  className="ux-drawer-call-btn"
                  title="Müşteriyi Ara"
                >
                  <Phone size={14} /> Ara
                </a>
              )}
            </div>

            <div className="ux-drawer-status-strip">
              <div>
                <span>Açık İş Emri:</span>
                {activeOrder ? (
                  <Link href={`/app/work-orders/${activeOrder.id}`} className="ux-drawer-active-order-link">
                    <strong>{workOrderRef(activeOrder)}</strong> <StatusBadge status={activeOrder.status} short />
                  </Link>
                ) : (
                  <strong className="ux-text-success">Yok (Yeni iş emri açılabilir)</strong>
                )}
              </div>
              <div>
                <span>Önceki Servis:</span>
                <strong>
                  {vehicleOrders.length > 0
                    ? `${vehicleOrders.length} kayıt · ${vehicleOrders[0].complaint}`
                    : foundVehicle.lastService
                      ? `${foundVehicle.lastService.date} (${foundVehicle.lastService.title})`
                      : "İlk kayıt"}
                </strong>
              </div>
            </div>

            {allCustomerVehicles.length > 1 && (
              <div className="ux-drawer-other-vehicles">
                <span>Diğer araçlar:</span>
                {allCustomerVehicles
                  .filter((v) => v.id !== foundVehicle.id)
                  .map((otherV) => (
                    <button
                      key={otherV.id}
                      type="button"
                      onClick={() => {
                        setSelectedVehicleOverrideId(otherV.id);
                        setSearchPlateQuery(otherV.plate);
                      }}
                    >
                      {otherV.plate} · {otherV.model}
                    </button>
                  ))}
              </div>
            )}

            <div className="ux-drawer-tabs" role="tablist">
              <button
                type="button"
                className={activeTab === "intake" ? "is-active" : ""}
                onClick={() => {
                  setActiveTab("intake");
                  setDrawerError("");
                }}
              >
                <CarFront size={15} /> Hızlı İş Emri
              </button>
              <button
                type="button"
                className={activeTab === "history" ? "is-active" : ""}
                onClick={() => {
                  setActiveTab("history");
                  setDrawerError("");
                }}
              >
                <History size={15} /> Geçmiş ({vehicleOrders.length || (foundVehicle.lastService ? 1 : 0)})
              </button>
              <button
                type="button"
                className={activeTab === "appointment" ? "is-active" : ""}
                onClick={() => {
                  setActiveTab("appointment");
                  setDrawerError("");
                }}
              >
                <CalendarDays size={15} /> Randevu
              </button>
              {!demo.currentUser.isTechnician &&
                activeOrder &&
                collectibleOpenBalance(activeOrder) > 0 && (
                  <button
                    type="button"
                    className={activeTab === "payment" ? "is-active" : ""}
                    onClick={() => {
                      setActiveTab("payment");
                      setDrawerError("");
                    }}
                  >
                    <Wallet size={15} /> Tahsilat ({money(collectibleOpenBalance(activeOrder))})
                  </button>
                )}
            </div>
          </div>
        ) : showRegistrationForm ? (
          /* Araç Kayıtlı Değilse: Az Bilgi İsteyen Hızlı Araç + Müşteri Kaydı */
          <div className="ux-drawer-unregistered-box">
            <div className="ux-unregistered-alert">
              <AlertTriangle size={22} className="ux-warn-icon" />
              <div>
                <strong>Araç sistemde kayıtlı değil.</strong>
                <p>Temel araç ve müşteri bilgilerini girin, hemen iş emri ekranı açılsın.</p>
              </div>
            </div>

            <form onSubmit={handleNewVehicleSubmit} noValidate className="records-form ux-drawer-quick-reg">
              <label>
                Plaka *
                <input
                  name="plate"
                  defaultValue={formatPlate(effectivePlateLookup) || newVehiclePlate || effectivePlateLookup}
                  required
                  className="records-plate-input"
                  onChange={(e) => setNewVehiclePlate(e.target.value.toUpperCase())}
                />
              </label>
              <div className="ux-drawer-two-col">
                <label>
                  Marka *
                  <input name="brand" required placeholder="Örn. Fiat" />
                </label>
                <label>
                  Model *
                  <input name="model" required placeholder="Örn. Egea 1.4" />
                </label>
              </div>
              <label>
                Model Yılı (opsiyonel)
                <input
                  name="year"
                  type="number"
                  inputMode="numeric"
                  min={1960}
                  max={2030}
                  placeholder="Örn. 2021"
                />
              </label>
              <label>
                Müşteri Adı *
                <input name="name" required placeholder="Örn. Mehmet Demir" minLength={2} />
              </label>
              <label>
                Telefon Numarası *
                <input name="phone" type="tel" required inputMode="tel" placeholder="05xx xxx xx xx" />
              </label>

              {drawerError && (
                <div ref={regErrorRef} className="records-error" role="alert">
                  <p style={{ margin: 0 }}>{drawerError}</p>
                  {matchedExistingCustomerId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      style={{ marginTop: "8px" }}
                      onClick={async (ev) => {
                        if (isSubmitting) return;
                        const form = ev.currentTarget.closest("form");
                        if (!form) return;
                        const fd = new FormData(form);
                        setIsSubmitting(true);
                        try {
                          const retryRes = await demo.createRecordAsync({
                            customerId: matchedExistingCustomerId,
                            name: String(fd.get("name") || ""),
                            phone: String(fd.get("phone") || ""),
                            plate: String(fd.get("plate") || newVehiclePlate || searchPlateQuery),
                            brand: String(fd.get("brand") || ""),
                            model: String(fd.get("model") || ""),
                            year: fd.get("year") ? Number(fd.get("year")) : null,
                            mileage: null,
                          });
                          if (retryRes.error) {
                            setDrawerError(retryRes.error);
                          } else if (retryRes.vehicle) {
                            setSelectedVehicleOverrideId(retryRes.vehicle.id);
                            setSearchPlateQuery(retryRes.vehicle.plate);
                            setForceCreateVehicle(false);
                            setMatchedExistingCustomerId("");
                            setActiveTab("intake");
                            setMileageInput("");
                            setMileageError("");
                            demo.announce(`${retryRes.vehicle.plate} mevcut müşteriye eklendi.`);
                          }
                        } finally {
                          setIsSubmitting(false);
                        }
                      }}
                    >
                      Mevcut Müşteriyle Devam Et (
                      {demo.customers.find((c) => c.id === matchedExistingCustomerId)?.name})
                    </Button>
                  )}
                </div>
              )}

              <Button type="submit" size="lg" disabled={isSubmitting} className="ux-full-btn">
                <CheckCircle2 size={18} /> {isSubmitting ? "Kaydediliyor..." : "Kaydet ve İş Emrine Geç"}
              </Button>
            </form>
          </div>
        ) : null}

        {/* Tek Sayfa Hızlı İş Emri Oluşturma */}
        {foundVehicle && activeTab === "intake" && (
          <form onSubmit={handleQuickIntakeSubmit} noValidate className="ux-drawer-form-flow">
            <div className="ux-drawer-two-col">
              <div className="ux-drawer-field-group">
                <label className="ux-drawer-field-label" htmlFor="quick-wo-km">
                  Kilometre (opsiyonel)
                </label>
                <input
                  id="quick-wo-km"
                  type="text"
                  inputMode="numeric"
                  value={mileageInput}
                  aria-invalid={Boolean(mileageError)}
                  placeholder={
                    foundVehicle.lastService?.mileage || foundVehicle.mileage
                      ? `Örn. ${foundVehicle.lastService?.mileage ?? foundVehicle.mileage}`
                      : "Örn. 29200 (opsiyonel)"
                  }
                  onChange={(e) => {
                    setMileageInput(e.target.value);
                    if (mileageError) setMileageError("");
                    if (drawerError) setDrawerError("");
                  }}
                />
                {mileageError && (
                  <p className="records-error" role="alert" style={{ margin: "4px 0 0" }}>
                    {mileageError}
                  </p>
                )}
              </div>
              <div className="ux-drawer-field-group">
                <label className="ux-drawer-field-label" htmlFor="quick-wo-fuel">
                  Yakıt % (opsiyonel)
                </label>
                <input
                  id="quick-wo-fuel"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={fuelInput}
                  placeholder="Ölçülmedi"
                  onChange={(e) => setFuelInput(e.target.value)}
                />
              </div>
            </div>
            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label" htmlFor="quick-wo-date">
                İşe Başlama Tarihi
              </label>
              <input
                id="quick-wo-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label">
                <Sparkles size={14} /> Yapılacak İşlemler (Birden Fazla Seçilebilir)
              </label>
              <div className="ux-template-pills-grid">
                {activeTemplates.map((tmpl) => {
                  const active = selectedOperations.includes(tmpl.label);
                  return (
                    <button
                      key={tmpl.id}
                      type="button"
                      aria-pressed={active}
                      className={`ux-template-pill ${active ? "is-selected" : ""}`}
                      onClick={() => toggleOperation(tmpl.label)}
                    >
                      <strong>{tmpl.label}</strong>
                      <small>{tmpl.desc}</small>
                    </button>
                  );
                })}
              </div>
              <div className="ux-custom-op-row">
                <input
                  type="text"
                  value={customOperationInput}
                  onChange={(e) => setCustomOperationInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomOperation();
                    }
                  }}
                  placeholder="Ek işlem yazın (ör. Triger seti kontrolü)..."
                />
                <Button type="button" variant="outline" size="sm" onClick={addCustomOperation}>
                  <Plus size={15} /> Ekle
                </Button>
              </div>
              {selectedOperations.length > 0 && (
                <div className="ux-selected-ops-chips">
                  {selectedOperations.map((op) => (
                    <button
                      key={op}
                      type="button"
                      className="ux-selected-op-chip"
                      onClick={() => toggleOperation(op)}
                    >
                      {op} <X size={12} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label" htmlFor="quick-wo-complaint">
                Müşterinin Şikâyeti
              </label>
              <textarea
                id="quick-wo-complaint"
                rows={2}
                value={complaintText}
                onChange={(e) => setComplaintText(e.target.value)}
                placeholder="Örn. Ön takımdan ses geliyor, 10 bin bakımı yapılacak..."
              />
            </div>

            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label" htmlFor="quick-wo-note">
                Usta Notu (opsiyonel)
              </label>
              <textarea
                id="quick-wo-note"
                rows={2}
                value={technicianNote}
                onChange={(e) => setTechnicianNote(e.target.value)}
                placeholder="İlk inceleme, tespit veya dikkat edilecek parça notu..."
              />
            </div>

            <div className="ux-drawer-field-group">
              <span className="ux-drawer-field-label">Fotoğraf Ekle (opsiyonel)</span>
              <div className="ux-drawer-photo-row">
                <label className="ux-drawer-photo-upload-btn">
                  <Camera size={16} />
                  <span>{readingPhoto ? "Fotoğraf hazırlanıyor..." : "Fotoğraf Çek / Seç"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={(e) => void handlePhotoUpload(e)}
                  />
                </label>
                {photos.length > 0 && (
                  <div className="ux-drawer-photo-thumbs">
                    {photos.map((photo, idx) => (
                      <div key={`${photo.name}-${idx}`} className="ux-drawer-photo-thumb">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo.dataUrl} alt={photo.area} />
                        <button
                          type="button"
                          aria-label="Fotoğrafı kaldır"
                          onClick={() =>
                            setPhotos((curr) => curr.filter((_, i) => i !== idx))
                          }
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label">
                <UserCheck size={14} /> Sorumlu Usta
              </label>
              <div className="ux-tech-cards-grid">
                {sortedTechs.map((tech) => {
                  const busyOrders = demo.orders.filter(
                    (o) => (o.technicianId === tech.id || o.assigneeIds.includes(tech.id)) && isActive(o.status),
                  );
                  const isBusy = busyOrders.length > 0;
                  const isChosen = (selectedTechId || sortedTechs[0]?.id) === tech.id;

                  return (
                    <button
                      key={tech.id}
                      type="button"
                      aria-pressed={isChosen}
                      className={`ux-tech-selector-card ${isChosen ? "is-chosen" : ""} ${isBusy ? "is-busy" : "is-available"}`}
                      onClick={() => setSelectedTechId(tech.id)}
                    >
                      <div className="ux-tech-card-top">
                        <strong>{tech.name}</strong>
                        <span className={`ux-tech-pill ${isBusy ? "is-busy" : "is-free"}`}>
                          {isBusy ? `${busyOrders.length} aktif iş` : "Boşta"}
                        </span>
                      </div>
                      <small>{tech.specialty}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            {drawerError && (
              <p ref={errorRef} className="records-error" role="alert">
                {drawerError}
              </p>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={readingPhoto || isSubmitting}
              className="ux-full-btn ux-intake-submit-btn"
            >
              <CheckCircle2 size={18} />{" "}
              {isSubmitting ? "Kaydediliyor..." : "Hızlı İş Emrini Oluştur"}
            </Button>
          </form>
        )}

        {/* Önceki Servis Geçmişi */}
        {foundVehicle && activeTab === "history" && (
          <div className="ux-drawer-history-list">
            <h4>Önceki Servis Kayıtları</h4>
            {vehicleOrders.map((ord) => (
              <Link
                key={ord.id}
                href={`/app/work-orders/${ord.id}`}
                className="ux-drawer-history-item is-link"
                onClick={() => onOpenChange(false)}
              >
                <div className="ux-drawer-history-top">
                  <time>
                    {new Date(ord.createdAt).toLocaleDateString("tr-TR", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </time>
                  <StatusBadge status={ord.status} short />
                </div>
                <strong>{ord.complaint}</strong>
                <small>
                  {ord.labor.length > 0
                    ? ord.labor.map((l) => l.name).join(", ")
                    : ord.diagnosis}
                  {ord.intakeMileage ? ` · ${number(ord.intakeMileage)} km` : ""}
                </small>
              </Link>
            ))}
            {foundVehicle.lastService && (
              <div className="ux-drawer-history-item">
                <time>{foundVehicle.lastService.date}</time>
                <strong>{foundVehicle.lastService.title}</strong>
                <small>{number(foundVehicle.lastService.mileage)} km · Önceki bakım özeti</small>
              </div>
            )}
            {!vehicleOrders.length && !foundVehicle.lastService && (
              <p className="records-help">Bu araca ait geçmiş servis kaydı bulunmuyor.</p>
            )}
          </div>
        )}

        {/* Hızlı Randevu */}
        {foundVehicle && activeTab === "appointment" && (
          <form onSubmit={handleAppointmentSubmit} noValidate className="ux-drawer-form-flow">
            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label">Randevu Tarih ve Saati</label>
              <input
                type="datetime-local"
                required
                className="ux-drawer-large-input"
                defaultValue={appointmentAt}
                onChange={(e) => setAppointmentAt(e.target.value)}
              />
            </div>
            <div className="ux-drawer-field-group">
              <label className="ux-drawer-field-label">Yapılacak İşlem / Not</label>
              <input
                type="text"
                placeholder="Örn. 90.000 km periyodik bakım"
                value={appointmentNote}
                onChange={(e) => setAppointmentNote(e.target.value)}
              />
            </div>
            {drawerError && (
              <p ref={errorRef} className="records-error" role="alert">
                {drawerError}
              </p>
            )}
            <Button type="submit" size="lg" disabled={isSubmitting} className="ux-full-btn">
              <CalendarDays size={18} /> {isSubmitting ? "Kaydediliyor..." : "Randevuyu Kaydet"}
            </Button>
          </form>
        )}

        {/* Hızlı Tahsilat (Yalnızca İşletme Sahibi / Yönetici) */}
        {!demo.currentUser.isTechnician &&
          foundVehicle &&
          activeTab === "payment" &&
          activeOrder && (
            <form onSubmit={handlePaymentSubmit} noValidate className="ux-drawer-form-flow">
              <div className="ux-balance-callout">
                <span>İş Emri {workOrderRef(activeOrder)} Açık Bakiye</span>
                <strong>{money(collectibleOpenBalance(activeOrder))}</strong>
              </div>
              <div className="ux-drawer-field-group">
                <label className="ux-drawer-field-label">Tahsilat Tutarı (₺)</label>
                <input
                  name="paymentAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={collectibleOpenBalance(activeOrder)}
                  required
                  defaultValue={collectibleOpenBalance(activeOrder)}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="ux-drawer-large-input"
                />
              </div>
              {drawerError && (
                <p ref={errorRef} className="records-error" role="alert">
                  {drawerError}
                </p>
              )}
              <Button type="submit" size="lg" disabled={isSubmitting} className="ux-full-btn">
                <Wallet size={18} /> {isSubmitting ? "Kaydediliyor..." : "Tahsilatı Kaydet"}
              </Button>
            </form>
          )}

        {foundCustomer && !forceCreateVehicle && (
          <div className="ux-drawer-footer">
            <Link
              href={`/app/customers/${foundCustomer.id}?vehicle=${foundVehicle?.id || ""}`}
              onClick={() => onOpenChange(false)}
            >
              Müşteri &amp; Araç Detayına Git →
            </Link>
          </div>
        )}
      </aside>
    </div>
  );

  if (typeof document === "undefined") {
    return drawerContent;
  }

  return createPortal(drawerContent, document.body);
}
