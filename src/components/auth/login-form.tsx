"use client";

import { useActionState, useState, type MouseEvent } from "react";
import Link from "next/link";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import {
  requestPasswordResetAction,
  signInAction,
  startSuperAdminAction,
} from "@/app/auth/actions";

interface LoginFormProps {
  configured?: boolean;
  demoEnabled?: boolean;
  redirectTo?: string;
}

export function LoginForm({
  configured = false,
  demoEnabled = false,
  redirectTo,
}: LoginFormProps) {
  const [state, action, pending] = useActionState(signInAction, null);
  const signInAvailable = configured || demoEnabled;
  const formDisabled = pending || !signInAvailable;
  const [showPassword, setShowPassword] = useState(false);

  // Standard account credentials
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetPending, setResetPending] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");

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

  const [directRolePending, setDirectRolePending] = useState<"superadmin" | null>(null);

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

  return (
    <form action={action} className="login-form" noValidate={false} suppressHydrationWarning>
      <input type="hidden" name="redirectTo" value={redirectTo || ""} />
      {!signInAvailable && (
        <div
          role="alert"
          aria-live="polite"
          className="login-error-alert"
        >
          <AlertCircle className="login-error-icon" size={18} aria-hidden="true" />
          <span>
            Sunucu kimlik doğrulama ve veritabanı yapılandırılmamış. Canlı ortamda
            giriş devre dışıdır; sunucu .env ayarlarını kontrol edin.
          </span>
        </div>
      )}
      {!configured && demoEnabled && (
        <div
          role="status"
          style={{
            background: "#fffbeb",
            border: "1px solid #fde68a",
            borderRadius: 10,
            padding: "9px 12px",
            fontSize: "12px",
            color: "#92400e",
            lineHeight: 1.45,
          }}
        >
          <strong>Yerel Demo Modu:</strong> Yalnızca bu tarayıcıda oluşturulan demo
          hesapları ve oturumları geçerlidir.
        </div>
      )}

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
            disabled={formDisabled}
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
            disabled={formDisabled}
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
        disabled={formDisabled}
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
          2. YEREL PLATFORM YÖNETİMİ (Yalnızca Yerel / Backend Yokken)
          ================================================================== */}
      {demoEnabled && (
        <>
          <div className="login-divider" aria-hidden="true">
            <span>Platform Yönetimi</span>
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
          </div>
        </>
      )}
    </form>
  );
}
