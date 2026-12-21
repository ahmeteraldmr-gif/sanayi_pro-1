"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Pause,
  Play,
  PlusCircle,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useDemo } from "@/components/app-shell/demo-provider";
import { useOperations } from "@/components/modules/operations-store";
import { isActive, number } from "@/lib/demo-data";
import { DEFAULT_BRANCH_TIMEZONE, isSameDayInZone } from "@/lib/timezone";

interface TechnicianQuickHomeProps {
  onOpenScanner: () => void;
  onOpenQuickOrder: () => void;
}

export function TechnicianQuickHome({
  onOpenScanner,
  onOpenQuickOrder,
}: TechnicianQuickHomeProps) {
  const {
    orders,
    branchId,
    branchLabel,
    currentUser,
    activeBranchProfile,
    activeTenantInfo,
    isDemo,
    vehicleFor,
    customerFor,
    quickTechnicianAction,
  } = useDemo();
  const { data: operations } = useOperations();
  const listRef = useRef<HTMLElement | null>(null);
  const [listMode, setListMode] = useState<"in_progress" | "mine" | "all">("in_progress");

  const branchEmployees = useMemo(
    () => operations.employees.filter((e) => e.branchId === branchId && e.active),
    [operations.employees, branchId],
  );

  const matchedTechnician = useMemo(() => {
    const cleanName = currentUser.name.trim().toLowerCase();
    return (
      branchEmployees.find((e) => e.name.trim().toLowerCase() === cleanName) ??
      branchEmployees.find((e) => e.id === "mehmet") ??
      branchEmployees.find((e) => e.role.toLowerCase().includes("usta")) ??
      branchEmployees[0]
    );
  }, [branchEmployees, currentUser.name]);

  const branchOrders = useMemo(
    () => orders.filter((o) => o.branchId === branchId),
    [orders, branchId],
  );

  const todaysOrders = useMemo(
    () => {
      const now = new Date();
      return branchOrders.filter(
        (o) =>
          isSameDayInZone(o.createdAt, now, DEFAULT_BRANCH_TIMEZONE) ||
          isSameDayInZone(o.dueAt, now, DEFAULT_BRANCH_TIMEZONE) ||
          isActive(o.status),
      );
    },
    [branchOrders],
  );

  const ongoingOrders = useMemo(
    () => branchOrders.filter((o) => isActive(o.status)),
    [branchOrders],
  );

  const completedOrders = useMemo(
    () =>
      branchOrders.filter(
        (o) => o.status === "READY" || o.status === "DELIVERED",
      ),
    [branchOrders],
  );

  const myAssignedOrders = useMemo(
    () =>
      ongoingOrders.filter(
        (o) =>
          o.technicianId === matchedTechnician?.id ||
          (matchedTechnician?.id && o.assigneeIds.includes(matchedTechnician.id)),
      ),
    [ongoingOrders, matchedTechnician],
  );

  const displayedOrders = useMemo(() => {
    if (listMode === "mine") return myAssignedOrders;
    if (listMode === "in_progress") {
      const inProg = ongoingOrders.filter((o) => o.status === "IN_PROGRESS");
      return inProg.length > 0 ? inProg : ongoingOrders;
    }
    return ongoingOrders;
  }, [listMode, myAssignedOrders, ongoingOrders]);

  const scrollToList = (mode: "in_progress" | "mine" | "all") => {
    setListMode(mode);
    requestAnimationFrame(() => {
      listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <div className="ux-tech-quick-home">
      <header className="ux-tech-hero-card">
        <div className="ux-tech-hero-head">
          <div>
            <span className="ux-tech-hero-eyebrow">
              <Wrench size={13} /> USTA MODU · HIZLI SERVİS
            </span>
            <h1>Hoş geldin, {currentUser.name}</h1>
            <p>
              {(isDemo
                ? activeBranchProfile?.businessName
                : activeTenantInfo?.organizationName) ||
                operations.settings.business ||
                branchLabel(branchId)}{" "}
              · Tek dokunuşla plaka okut ve iş emri aç
            </p>
          </div>
          <span className="ux-tech-date-pill">
            {new Date().toLocaleDateString("tr-TR", {
              day: "numeric",
              month: "long",
            })}
          </span>
        </div>

        {/* Üst Özet Kartları (Finans ve yönetim kalabalığı olmadan) */}
        <div className="ux-tech-kpi-strip" aria-label="Günlük atölye özeti">
          <div className="ux-tech-kpi-box">
            <span>Bugünkü İş</span>
            <strong>{todaysOrders.length}</strong>
          </div>
          <div className="ux-tech-kpi-box is-accent">
            <span>Devam Eden</span>
            <strong>{ongoingOrders.length}</strong>
          </div>
          <div className="ux-tech-kpi-box is-success">
            <span>Tamamlanan</span>
            <strong>{completedOrders.length}</strong>
          </div>
        </div>
      </header>

      {/* 4 Büyük, Tek Elle Kullanıma Uygun Ana Buton */}
      <section className="ux-tech-action-grid" aria-label="Hızlı servis işlemleri">
        <button
          type="button"
          className="ux-tech-big-btn is-primary"
          onClick={onOpenScanner}
          data-tour="plate-scanner-btn"
          data-testid="tech-plate-scan-btn"
        >
          <span className="ux-tech-big-icon">
            <Camera size={26} />
          </span>
          <span className="ux-tech-big-copy">
            <strong>PLAKA OKUT</strong>
            <small>Kamera veya galeriden plakayı oku</small>
          </span>
          <ArrowRight size={20} className="ux-tech-big-arrow" />
        </button>

        <button
          type="button"
          className="ux-tech-big-btn is-secondary"
          onClick={onOpenQuickOrder}
          data-testid="tech-quick-order-btn"
        >
          <span className="ux-tech-big-icon">
            <PlusCircle size={26} />
          </span>
          <span className="ux-tech-big-copy">
            <strong>HIZLI İŞ EMRİ OLUŞTUR</strong>
            <small>Tek sayfada araç &amp; işlem kaydı</small>
          </span>
          <ArrowRight size={20} className="ux-tech-big-arrow" />
        </button>

        <Link
          href="/app/my-jobs"
          className="ux-tech-big-btn is-surface"
          data-testid="tech-my-jobs-btn"
        >
          <span className="ux-tech-big-icon">
            <ClipboardList size={24} />
          </span>
          <span className="ux-tech-big-copy">
            <strong>İŞLERİM ({myAssignedOrders.length})</strong>
            <small>Sana atanan aktif servis işleri</small>
          </span>
          <ArrowRight size={20} className="ux-tech-big-arrow" />
        </Link>

        <button
          type="button"
          className="ux-tech-big-btn is-surface"
          onClick={() => scrollToList("in_progress")}
          data-testid="tech-ongoing-jobs-btn"
        >
          <span className="ux-tech-big-icon">
            <Clock3 size={24} />
          </span>
          <span className="ux-tech-big-copy">
            <strong>DEVAM EDEN İŞLER ({ongoingOrders.length})</strong>
            <small>Atölyedeki açık araçları gör</small>
          </span>
          <ArrowRight size={20} className="ux-tech-big-arrow" />
        </button>
      </section>

      {/* Alt İş Listesi (Sadeleştirilmiş mobil kartlar) */}
      <section ref={listRef} className="app-panel ux-tech-jobs-panel" aria-label="Atölye iş listesi">
        <div className="ux-tech-jobs-head">
          <div>
            <h2>
              {listMode === "mine"
                ? "Bana Atanan İşler"
                : listMode === "in_progress"
                  ? "Devam Eden İşler"
                  : "Tüm Açık İş Emirleri"}
            </h2>
            <p>{displayedOrders.length} araç işlem bekliyor veya serviste</p>
          </div>
          <div className="ux-tech-filter-pills" role="tablist">
            <button
              type="button"
              className={listMode === "in_progress" ? "is-active" : ""}
              onClick={() => setListMode("in_progress")}
            >
              Devam Eden
            </button>
            <button
              type="button"
              className={listMode === "mine" ? "is-active" : ""}
              onClick={() => setListMode("mine")}
            >
              İşlerim ({myAssignedOrders.length})
            </button>
            <button
              type="button"
              className={listMode === "all" ? "is-active" : ""}
              onClick={() => setListMode("all")}
            >
              Tümü ({ongoingOrders.length})
            </button>
          </div>
        </div>

        {displayedOrders.length > 0 ? (
          <ul className="ux-tech-job-cards">
            {displayedOrders.map((order) => {
              const vehicle = vehicleFor(order);
              const customer = customerFor(order);
              const operationsText =
                order.labor.length > 0
                  ? order.labor.map((l) => l.name).join(", ")
                  : order.complaint;

              return (
                <li key={order.id} className="ux-tech-job-card">
                  <div className="ux-tech-job-top">
                    <div className="ux-tech-job-plate-wrap">
                      <strong className="ux-plate-chip">{vehicle.plate}</strong>
                      <div className="ux-tech-job-vehicle">
                        <strong>
                          {vehicle.model} {vehicle.year || ""}
                        </strong>
                        <span>
                          {customer.name}
                          {order.intakeMileage ? ` · ${number(order.intakeMileage)} km` : ""}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={order.status} short />
                  </div>

                  <p className="ux-tech-job-summary">{operationsText}</p>

                  <div className="ux-tech-job-actions">
                    {order.status !== "IN_PROGRESS" && order.status !== "READY" && (
                      <Button
                        type="button"
                        size="sm"
                        className="ux-tech-btn-start"
                        onClick={() =>
                          quickTechnicianAction(order.id, "IN_PROGRESS", currentUser.name)
                        }
                      >
                        <Play size={14} /> Başlat
                      </Button>
                    )}
                    {order.status === "IN_PROGRESS" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            quickTechnicianAction(order.id, "WAITING_PARTS", currentUser.name)
                          }
                        >
                          <Pause size={14} /> Parça Bekle
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="ux-tech-btn-qc"
                          onClick={() =>
                            quickTechnicianAction(order.id, "QUALITY_CONTROL", currentUser.name)
                          }
                        >
                          <CheckCircle2 size={14} /> Son Kontrol
                        </Button>
                      </>
                    )}
                    {order.status === "QUALITY_CONTROL" && (
                      <Button
                        type="button"
                        size="sm"
                        className="ux-tech-btn-qc"
                        onClick={() =>
                          quickTechnicianAction(order.id, "READY", currentUser.name)
                        }
                      >
                        <CheckCircle2 size={14} /> Hazır İşaretle
                      </Button>
                    )}
                    <Link href={`/app/work-orders/${order.id}`} className="ux-tech-job-open-link">
                      Detay <ArrowRight size={14} />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="ux-tech-jobs-empty">
            <CheckCircle2 size={26} />
            <strong>Bu görünümde bekleyen iş bulunmuyor.</strong>
            <p>Plaka okutarak veya hızlı iş emri oluşturarak yeni araç kabul edebilirsiniz.</p>
          </div>
        )}
      </section>
    </div>
  );
}
