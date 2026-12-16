"use client";

import { useActionState, useState, useMemo, type MouseEvent } from "react";
import Link from "next/link";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Loader2,
  Check,
  Search,
  Wrench,
  Cog,
  Gauge,
  Disc,
  Flame,
  Zap,
  Cpu,
  Snowflake,
  BatteryCharging,
  Hammer,
  Paintbrush,
  Sparkles,
  Layers,
  Shield,
  Scissors,
  KeyRound,
  Radio,
  Wind,
  Thermometer,
  CircleDot,
  Timer,
  Fuel,
  Activity,
  Armchair,
  Battery,
  Clock,
  Key,
  Navigation,
  Palette,
  Repeat,
  ShieldAlert,
  Square,
  Target,
  Volume2,
} from "lucide-react";
import {
  requestPasswordResetAction,
  signInAction,
  startDemoTrialAction,
  startSuperAdminAction,
  startServiceManagerAction,
  startTechnicianAction,
} from "@/app/auth/actions";
import {
  CRAFTSMAN_BRANCHES,
  type CraftsmanBranchId,
  type BranchCategory,
} from "@/lib/branch-profiles";

interface LoginFormProps {
  configured?: boolean;
  demoEnabled?: boolean;
  redirectTo?: string;
}

function renderBranchIcon(name: string | undefined, size: number) {
  switch (name) {
    case "Cog":
      return <Cog size={size} />;
    case "Gauge":
      return <Gauge size={size} />;
    case "Disc":
      return <Disc size={size} />;
    case "Flame":
      return <Flame size={size} />;
    case "Zap":
      return <Zap size={size} />;
    case "Cpu":
      return <Cpu size={size} />;
    case "Snowflake":
      return <Snowflake size={size} />;
    case "BatteryCharging":
      return <BatteryCharging size={size} />;
    case "Hammer":
      return <Hammer size={size} />;
    case "Paintbrush":
      return <Paintbrush size={size} />;
    case "Sparkles":
      return <Sparkles size={size} />;
    case "Layers":
      return <Layers size={size} />;
    case "Shield":
      return <Shield size={size} />;
    case "Scissors":
      return <Scissors size={size} />;
    case "KeyRound":
      return <KeyRound size={size} />;
    case "Radio":
      return <Radio size={size} />;
    case "Wind":
      return <Wind size={size} />;
    case "Thermometer":
      return <Thermometer size={size} />;
    case "CircleDot":
      return <CircleDot size={size} />;
    case "Timer":
      return <Timer size={size} />;
    case "Fuel":
      return <Fuel size={size} />;
    case "Activity":
      return <Activity size={size} />;
    case "Armchair":
      return <Armchair size={size} />;
    case "Battery":
      return <Battery size={size} />;
    case "Clock":
      return <Clock size={size} />;
    case "Key":
      return <Key size={size} />;
    case "Navigation":
      return <Navigation size={size} />;
    case "Palette":
      return <Palette size={size} />;
    case "Repeat":
      return <Repeat size={size} />;
    case "ShieldAlert":
      return <ShieldAlert size={size} />;
    case "Square":
      return <Square size={size} />;
    case "Target":
      return <Target size={size} />;
    case "Volume2":
      return <Volume2 size={size} />;
    default:
      return <Wrench size={size} />;
  }
}

const CATEGORY_DEFS: Array<{
  id: "ALL" | BranchCategory;
  shortName: string;
}> = [
  { id: "ALL", shortName: "Tümü" },
  { id: "Mekanik & Güç Aktarma", shortName: "Mekanik" },
  { id: "Elektrik & Elektronik", shortName: "Elektrik" },
  { id: "Gövde, Boya & Cam", shortName: "Gövde & Boya" },
  { id: "Donanım, Lastik & Bakım", shortName: "Donanım & Bakım" },
];

export function LoginForm({
  configured = false,
  demoEnabled = !configured,
  redirectTo,
}: LoginFormProps) {
  const [state, action, pending] = useActionState(signInAction, null);
  const [showPassword, setShowPassword] = useState(false);
  const [demoPending, setDemoPending] = useState(false);

  // Branch demo selection
  const [selectedBranchId, setSelectedBranchId] = useState<CraftsmanBranchId>("motor-mekanik");
  const [branchSearch, setBranchSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | BranchCategory>("ALL");

  // Standard account credentials
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetPending, setResetPending] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");

  const categories = useMemo(
    () =>
      CATEGORY_DEFS.map((cat) => {
        const count =
          cat.id === "ALL"
            ? CRAFTSMAN_BRANCHES.length
            : CRAFTSMAN_BRANCHES.filter((b) => b.category === cat.id).length;
        return {
          ...cat,
          count,
          label: `${cat.shortName} (${count})`,
        };
      }),
    [],
  );

  const handlePasswordReset = async () => {
    const cleaned = resetEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes("@")) {
      setResetError("Lütfen kayıtlı e-posta adresinizi doğru biçimde girin.");
      setResetMessage("");
      return;
    }
    setResetPending(true);
    setResetError("");
    setResetMessage("");
    try {
      const res = await requestPasswordResetAction(cleaned);
      if (res.ok) {
        setResetMessage(
          res.message ||
            "Eğer bu e-posta adresine kayıtlı bir hesabınız varsa, şifre sıfırlama bağlantısı gönderildi.",
        );
      } else {
        setResetError(res.error || "Şifre sıfırlama isteği gönderilemedi.");
      }
    } catch {
      setResetError("Şifre sıfırlama isteği şu anda tamamlanamıyor.");
    } finally {
      setResetPending(false);
    }
  };

  const filteredBranches = useMemo(() => {
    return CRAFTSMAN_BRANCHES.filter((b) => {
      const matchesCategory =
        selectedCategory === "ALL" || b.category === selectedCategory;
      const q = branchSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.craftsmanTitle.toLowerCase().includes(q) ||
        b.shortDesc.toLowerCase().includes(q) ||
        b.businessName.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [branchSearch, selectedCategory]);

  const selectedBranch = useMemo(() => {
    return (
      CRAFTSMAN_BRANCHES.find((b) => b.id === selectedBranchId) ??
      CRAFTSMAN_BRANCHES[0]
    );
  }, [selectedBranchId]);

  const handleStartBranchDemo = async (e?: MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    setDemoPending(true);
    try {
      await startDemoTrialAction(selectedBranch.id, redirectTo);
    } catch (err) {
      if (String(err).includes("NEXT_REDIRECT")) throw err;
    } finally {
      setDemoPending(false);
    }
  };

  const handleFillDemoCreds = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
  };

  const [directRolePending, setDirectRolePending] = useState<
    "superadmin" | "manager" | "technician" | null
  >(null);

  const handleDirectSuperAdmin = async (e?: MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    setDirectRolePending("superadmin");
    try {
      await startSuperAdminAction(redirectTo);
    } catch (err) {
      if (String(err).includes("NEXT_REDIRECT")) throw err;
    } finally {
      setDirectRolePending(null);
    }
  };

  const handleDirectManager = async (e?: MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    setDirectRolePending("manager");
    try {
      await startServiceManagerAction(redirectTo);
    } catch (err) {
      if (String(err).includes("NEXT_REDIRECT")) throw err;
    } finally {
      setDirectRolePending(null);
    }
  };

  const handleDirectTechnician = async (e?: MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    setDirectRolePending("technician");
    try {
      await startTechnicianAction(redirectTo);
    } catch (err) {
      if (String(err).includes("NEXT_REDIRECT")) throw err;
    } finally {
      setDirectRolePending(null);
    }
  };

  return (
    <form action={action} className="login-form" noValidate={false} suppressHydrationWarning>
      <input type="hidden" name="redirectTo" value={redirectTo || ""} />
      <input type="hidden" name="branchId" value={selectedBranch.id} />

      {/* ==================================================================
          1. STANDART HESAP GİRİŞİ (İLK EKRANDA ÖNCELİKLİ)
          ================================================================== */}
      <div className="login-field">
        <label htmlFor="login-email" className="login-label">
          E-posta
        </label>
        <div className="login-input-wrap">
          <Mail className="login-input-icon" size={18} aria-hidden="true" />
          <input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ornek@sanayipro.com"
            autoComplete="username"
            required
            maxLength={254}
            disabled={pending}
            aria-invalid={!!state?.error}
            aria-describedby={state?.error ? "login-error-msg" : undefined}
            suppressHydrationWarning
            className="login-input"
          />
        </div>
      </div>

      <div className="login-field">
        <div className="login-label-row">
          <label htmlFor="login-password" className="login-label">
            Şifre
          </label>
          <button
            type="button"
            className="login-forgot-btn"
            onClick={() => {
              setResetEmail(email);
              setResetError("");
              setResetMessage("");
              setResetOpen((prev) => !prev);
            }}
          >
            Şifremi Unuttum
          </button>
        </div>
        <div className="login-input-wrap">
          <Lock className="login-input-icon" size={18} aria-hidden="true" />
          <input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Şifrenizi girin"
            autoComplete="current-password"
            required
            maxLength={1024}
            disabled={pending}
            aria-invalid={!!state?.error}
            aria-describedby={state?.error ? "login-error-msg" : undefined}
            suppressHydrationWarning
            className="login-input"
          />
          <button
            type="button"
            className="login-toggle-password"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Şifreyi gizle" : "Şifreyi göster"}
            tabIndex={0}
          >
            {showPassword ? (
              <EyeOff size={18} aria-hidden="true" />
            ) : (
              <Eye size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="login-aux-row">
        <label htmlFor="login-remember" className="login-remember">
          <input
            id="login-remember"
            name="remember"
            type="checkbox"
            defaultChecked
            className="login-checkbox"
          />
          <span>Beni hatırla</span>
        </label>
        <Link href="/register" className="login-register-link">
          Hesabınız yok mu? Kayıt Ol →
        </Link>
      </div>

      {resetOpen && (
        <div className="login-reset-panel" role="region" aria-label="Şifre Sıfırlama">
          <div className="login-reset-head">
            <strong>Şifre Sıfırlama</strong>
            <button
              type="button"
              className="login-reset-close"
              onClick={() => setResetOpen(false)}
              aria-label="Şifre sıfırlamayı kapat"
            >
              Kapat
            </button>
          </div>
          <p className="login-reset-desc">
            Kayıtlı e-posta adresinizi girin, şifre sıfırlama bağlantısı gönderelim.
          </p>
          <div className="login-input-wrap">
            <Mail className="login-input-icon" size={18} aria-hidden="true" />
            <input
              type="email"
              inputMode="email"
              value={resetEmail}
              onChange={(e) => {
                setResetEmail(e.target.value);
                if (resetError) setResetError("");
              }}
              placeholder="ornek@sanayipro.com"
              className="login-input"
              aria-label="Şifre sıfırlama e-posta adresi"
            />
          </div>
          {resetError && (
            <p className="login-reset-error" role="alert">
              {resetError}
            </p>
          )}
          {resetMessage && (
            <p className="login-reset-success" role="status">
              {resetMessage}
            </p>
          )}
          <button
            type="button"
            onClick={() => void handlePasswordReset()}
            disabled={resetPending}
            className="login-reset-submit-btn"
          >
            {resetPending ? "Gönderiliyor..." : "Sıfırlama Bağlantısı Gönder"}
          </button>
        </div>
      )}

      {state?.error && (
        <div
          id="login-error-msg"
          role="alert"
          aria-live="polite"
          className="login-error-alert"
        >
          <AlertCircle className="login-error-icon" size={18} aria-hidden="true" />
          <span>{state.error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        className="login-submit-btn"
        aria-busy={pending}
      >
        {pending ? (
          <>
            <Loader2 className="login-spinner" size={18} aria-hidden="true" />
            <span>Giriş yapılıyor…</span>
          </>
        ) : (
          <>
            <span>Giriş Yap</span>
            <ArrowRight size={18} aria-hidden="true" />
          </>
        )}
      </button>

      <Link href="/#iletisim" className="login-demo-btn">
        Özel Demo ve Tanıtım Talep Et
      </Link>

      {/* ==================================================================
          2. İSTEĞE BAĞLI DEMO SEÇENEKLERİ (Yalnızca Demo Aktifse)
          ================================================================== */}
      {demoEnabled && (
        <>
          <div className="login-divider" aria-hidden="true">
            <span>İzole Demo Ortamı (İsteğe Bağlı)</span>
          </div>

          <div className="login-direct-group">
            <button
              type="submit"
              formAction={startSuperAdminAction}
              formNoValidate
              onClick={handleDirectSuperAdmin}
              disabled={directRolePending !== null || pending}
              className="login-direct-btn login-direct-btn-superadmin"
              title="SaaS Platform Yöneticisi: Abonelikler, İşletmeler, Paketler, Ödemeler"
            >
              <div className="login-direct-content">
                <div className="login-direct-icon-box login-direct-icon-purple">
                  <Sparkles size={17} />
                </div>
                <div className="login-direct-text-col">
                  <div className="login-direct-title-row">
                    <span>👑 Süper Admin Paneline Gir</span>
                    <span className="login-direct-badge login-direct-badge-purple">ASIL ADMİN</span>
                  </div>
                  <div className="login-direct-subtitle">
                    Abonelikler, Kayıtlı İşletmeler, Paketler ve Ödeme Yönetimi
                  </div>
                </div>
              </div>
              {directRolePending === "superadmin" ? (
                <Loader2 className="login-spinner text-purple-700" size={16} />
              ) : (
                <ArrowRight size={16} className="text-purple-700" />
              )}
            </button>

            <button
              type="submit"
              formAction={startServiceManagerAction}
              formNoValidate
              onClick={handleDirectManager}
              disabled={directRolePending !== null || pending}
              className="login-direct-btn login-direct-btn-manager"
              title="Oto Servis Paneli: İş Emirleri, Araç Kabul, Yedek Parça & Kasa"
            >
              <div className="login-direct-content">
                <div className="login-direct-icon-box login-direct-icon-blue">
                  <Wrench size={17} />
                </div>
                <div className="login-direct-text-col">
                  <div className="login-direct-title-row">
                    <span>🏢 Servis Yöneticisi Paneline Gir</span>
                    <span className="login-direct-badge login-direct-badge-blue">DEMO ATÖLYE</span>
                  </div>
                  <div className="login-direct-subtitle">
                    İş Emirleri, Araç Kabul, Müşteriler, Kasa ve Stok Yönetimi
                  </div>
                </div>
              </div>
              {directRolePending === "manager" ? (
                <Loader2 className="login-spinner text-blue-700" size={16} />
              ) : (
                <ArrowRight size={16} className="text-blue-700" />
              )}
            </button>

            <button
              type="submit"
              formAction={startTechnicianAction}
              formNoValidate
              onClick={handleDirectTechnician}
              disabled={directRolePending !== null || pending}
              className="login-direct-btn login-direct-btn-technician"
              title="Atölye Masası: Tamir, Usta İş Listesi, Arıza Bildirimi & Parça Talebi"
            >
              <div className="login-direct-content">
                <div className="login-direct-icon-box login-direct-icon-emerald">
                  <Cog size={17} />
                </div>
                <div className="login-direct-text-col">
                  <div className="login-direct-title-row">
                    <span>🔧 Atölye Ustası (Mehmet Usta) ile Gir</span>
                    <span className="login-direct-badge login-direct-badge-emerald">DEMO USTA</span>
                  </div>
                  <div className="login-direct-subtitle">
                    Atölye İş Listesi, Arıza Tespiti ve Parça İsteme Ekranı
                  </div>
                </div>
              </div>
              {directRolePending === "technician" ? (
                <Loader2 className="login-spinner text-emerald-700" size={16} />
              ) : (
                <ArrowRight size={16} className="text-emerald-700" />
              )}
            </button>
          </div>

          <details className="login-demo-disclosure">
            <summary className="login-demo-disclosure-summary">
              <span>23 Usta Branşına Göre İzole Demo Deneyin</span>
              <ArrowRight size={15} aria-hidden="true" />
            </summary>

            <div className="login-branch-demo-card" style={{ marginTop: 10 }}>
              <div className="login-branch-demo-top">
                <div className="login-branch-demo-tag">
                  <Sparkles size={14} className="text-amber-500" aria-hidden="true" />
                  <span>{CRAFTSMAN_BRANCHES.length} USTA BRANŞINA ÖZEL DENEYİM</span>
                </div>
                <span className="login-branch-demo-pill">İzole Atölye Demosu</span>
              </div>

              <div className="login-branch-demo-heading">
                <strong>SanayiPro&apos;yu Mesleğinize Göre Deneyin</strong>
                <p>
                  Uzmanlık alanınızı seçin, SanayiPro&apos;nun sizin işinizde nasıl çalıştığını görün.
                </p>
              </div>

              <div className="login-branch-search-bar">
                <Search size={15} className="login-branch-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  value={branchSearch}
                  onChange={(e) => setBranchSearch(e.target.value)}
                  placeholder="Branş veya meslek ara (Motor, Şanzıman, Elektrik...)"
                  className="login-branch-search-input"
                  aria-label="Usta branşı ara"
                />
              </div>

              <div className="login-branch-category-tabs" role="tablist" aria-label="Branş Kategorileri">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`login-branch-category-btn ${
                      selectedCategory === cat.id ? "is-active" : ""
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div
                className="login-branch-grid"
                role="radiogroup"
                aria-label="SanayiPro Usta Branşları"
              >
                {filteredBranches.map((branch) => {
                  const isSelected = selectedBranchId === branch.id;

                  return (
                    <button
                      key={branch.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedBranchId(branch.id)}
                      className={`login-branch-item ${isSelected ? "is-selected" : ""}`}
                      title={`${branch.name} — ${branch.craftsmanTitle}`}
                    >
                      <span className="login-branch-item-icon">
                        {renderBranchIcon(branch?.icon, 15)}
                      </span>
                      <span className="login-branch-item-name">{branch.name}</span>
                      {isSelected && (
                        <span className="login-branch-item-check" aria-hidden="true">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
                {filteredBranches.length === 0 && (
                  <div className="login-branch-empty">
                    <span>Aradığınız kriterde branş bulunamadı.</span>
                  </div>
                )}
              </div>

              <div className="login-branch-preview">
                <div className="login-branch-preview-header">
                  <div className="login-branch-preview-icon">
                    {renderBranchIcon(selectedBranch?.icon, 20)}
                  </div>
                  <div className="login-branch-preview-titles">
                    <span className="login-branch-preview-title">
                      {selectedBranch.name} · {selectedBranch.craftsmanTitle}
                    </span>
                    <span className="login-branch-preview-biz">
                      Örnek Atölye: <strong>{selectedBranch.businessName}</strong>
                    </span>
                  </div>
                </div>
                <p className="login-branch-preview-desc">
                  {selectedBranch.shortDesc}
                </p>
              </div>

              <button
                type="submit"
                formAction={startDemoTrialAction}
                formNoValidate
                onClick={handleStartBranchDemo}
                disabled={demoPending || pending}
                className="login-branch-demo-action-btn"
              >
                {demoPending ? (
                  <>
                    <Loader2 className="login-spinner" size={17} aria-hidden="true" />
                    <span>{selectedBranch.craftsmanTitle} Demosu Hazırlanıyor…</span>
                  </>
                ) : (
                  <>
                    <span className="truncate">
                      {selectedBranch.craftsmanTitle} Demosuna Gir
                    </span>
                    <ArrowRight size={17} aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="login-creds-quick-links" style={{ marginTop: 10 }}>
                <span className="login-creds-hint">Formu demo bilgisiyle doldur:</span>
                <button
                  type="button"
                  className="login-creds-pill"
                  onClick={() => handleFillDemoCreds("superadmin@sanayipro.com", "sanayipro_admin")}
                >
                  👑 Süper Admin
                </button>
                <button
                  type="button"
                  className="login-creds-pill"
                  onClick={() => handleFillDemoCreds("admin@sanayipro.com", "sanayipro_admin")}
                >
                  🏢 Servis Yöneticisi
                </button>
                <button
                  type="button"
                  className="login-creds-pill"
                  onClick={() => handleFillDemoCreds("mehmet.usta@sanayipro.com", "sanayipro_usta")}
                >
                  🔧 Usta Girişi
                </button>
              </div>
            </div>
          </details>
        </>
      )}
    </form>
  );
}
