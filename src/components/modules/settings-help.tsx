"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/components/app-shell/demo-provider";
import { persistBusinessSettingsAction } from "@/app/app/actions";
import { useOperations } from "./operations-store";
import { Filter, ModuleHeading, Tabs } from "./module-ui";
import { useLocalRepository } from "@/lib/local-repository";
import {
  INITIAL_BUSINESSES,
  resolveTenantSubscription,
  type PlatformBusiness,
} from "@/lib/super-admin-data";
import { DEFAULT_BRANCH_TIMEZONE, getTodayDateStrInZone } from "@/lib/timezone";
import { CRAFTSMAN_BRANCHES } from "@/lib/branch-profiles";

const subscriptionDateFormatter = new Intl.DateTimeFormat("tr-TR", {
  timeZone: DEFAULT_BRANCH_TIMEZONE,
  day: "2-digit",
  month: "long",
  year: "numeric",
});

function formatSubscriptionDate(isoDate?: string): string {
  if (!isoDate) return "Belirtilmedi";
  const parsed = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return subscriptionDateFormatter.format(parsed);
}

const groups:Record<string,{key:string;label:string;options?:string[];type?:string}[]>={
 "İşletme":[
   {key:"business",label:"İşletme adı"},
   {key:"trade",label:"İşletme Branşı / Uzmanlık Alanı",options:CRAFTSMAN_BRANCHES.map(b=>b.name)},
   {key:"phone",label:"Telefon",type:"tel"},
   {key:"address",label:"Adres"}
 ],
 "Abonelik":[],
 "Şubeler":[{key:"dortyol",label:"Merkez şube adı"},{key:"iskenderun",label:"İkinci şube adı"}],
 "Kullanıcılar & Yetkiler":[{key:"userRole",label:"Varsayılan yeni çalışan rolü",options:["Usta","Servis Danışmanı","Muhasebe","İşletme Sahibi"]}],
 "İş Akışı":[{key:"workflow",label:"İşlem öncesi müşteri onayı",options:["Onay gerekli","Danışman kontrolü"]}],
 "Araç Kabul":[{key:"checklist",label:"Kabul kontrol listesi",options:["Zorunlu","İsteğe bağlı"]},{key:"fuel",label:"Varsayılan yakıt seviyesi (%)",type:"number"}],
 "Stok":[{key:"minimum",label:"Yeni parça için minimum stok",type:"number"}],
 "Finans":[{key:"currency",label:"Para birimi",options:["TRY"]},{key:"vat",label:"KDV oranı (%)",type:"number"}],
 "Bildirimler":[{key:"notifications",label:"Uygulama içi hatırlatmalar",options:["Açık","Kapalı"]}],
};
export function SettingsPage(){
  const router = useRouter();
  const {data,update}=useOperations(),demo=useDemo();
  const [tab,setTab]=useState("İşletme");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [businesses] = useLocalRepository<PlatformBusiness[]>(
    "super-admin:businesses",
    INITIAL_BUSINESSES,
  );
  const subscription = resolveTenantSubscription({
    activeTenantInfo: demo.activeTenantInfo,
    localBusinesses: businesses,
    serverBackendReady: demo.serverBackendReady,
    referenceDateStr: getTodayDateStrInZone(DEFAULT_BRANCH_TIMEZONE),
  });

  if (demo.currentUser.isTechnician) {
    return (
      <div className="module-page">
        <div className="app-empty-state" style={{ maxWidth: 540, margin: "40px auto", textAlign: "center" }}>
          <h2>Yönetici Yetkisi Gereklidir</h2>
          <p>İşletme ayarları ve şube yetkileri yalnızca İşletme Sahibi / Admin tarafından değiştirilebilir.</p>
          <Button asChild style={{ marginTop: 16 }}>
            <Link href="/app/work-orders">İş Emirlerine Git</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="module-page">
      <ModuleHeading title="Ayarlar" subtitle="İşletme ve operasyon tercihlerinizi yönetin."/>
      <Tabs items={Object.keys(groups)} value={tab} onChange={setTab}/>
      <section className="app-panel module-section">
        {tab === "Abonelik" ? (
          subscription.status === "NONE" ? (
            <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e2e8f0", paddingBottom: 16 }}>
                <div>
                  <p className="app-overline">SANAYİPRO LİSANS DURUMU</p>
                  <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                    Aktif abonelik bulunamadı
                  </h2>
                  <p style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
                    {subscription.organizationName
                      ? `${subscription.organizationName} için tanımlanmış aktif bir abonelik veya lisans süresi bulunmuyor.`
                      : "Bu işletme için tanımlanmış aktif bir abonelik veya lisans süresi bulunmuyor."}
                  </p>
                </div>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    padding: "4px 12px",
                    borderRadius: 9999,
                    background: "#f1f5f9",
                    color: "#475569",
                    border: "1px solid #cbd5e1",
                  }}
                >
                  Abonelik Yok
                </span>
              </div>

              {(subscription.organizationName || subscription.ownerName) && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
                  {subscription.organizationName && (
                    <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>İŞLETME</span>
                      <strong style={{ fontSize: 14, color: "#0f172a", display: "block", marginTop: 4 }}>{subscription.organizationName}</strong>
                    </div>
                  )}
                  {subscription.ownerName && (
                    <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>LİSANS / HESAP SAHİBİ</span>
                      <strong style={{ fontSize: 14, color: "#0f172a", display: "block", marginTop: 4 }}>{subscription.ownerName}</strong>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid #e2e8f0" }}>
                <p style={{ fontSize: 12.5, color: "#64748b" }}>
                  İşletmenize lisans tanımlamak veya paket açmak için platform yöneticisi ile görüşebilirsiniz.
                </p>
                <Button asChild style={{ background: "#7c3aed", color: "#fff", fontWeight: 700 }}>
                  <a href="https://wa.me/905324112233" target="_blank" rel="noopener noreferrer">
                    Destek / Paket Talebi
                  </a>
                </Button>
              </div>
            </div>
          ) : (
            (() => {
              const isExpired = subscription.status === "EXPIRED";
              const isSuspended = subscription.status === "SUSPENDED";
              const isExpiringSoon = subscription.status === "EXPIRING_SOON";
              const badgeLabel = isSuspended
                ? "Askıya Alındı"
                : isExpired
                  ? "Süresi Doldu"
                  : `${subscription.remainingDays ?? 0} Gün Kaldı`;
              const badgeBg = isExpired || isSuspended ? "#fee2e2" : isExpiringSoon ? "#fef3c7" : "#dcfce7";
              const badgeColor = isExpired || isSuspended ? "#b91c1c" : isExpiringSoon ? "#b45309" : "#15803d";
              const badgeBorder = isExpired || isSuspended ? "#fecaca" : isExpiringSoon ? "#fde68a" : "#bbf7d0";
              return (
                <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e2e8f0", paddingBottom: 16 }}>
                    <div>
                      <p className="app-overline">SANAYİPRO LİSANS DURUMU</p>
                      <h2 style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>
                        {subscription.packageName}
                      </h2>
                      <p style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>
                        {isSuspended
                          ? "Bu işletmenin lisansı şu anda askıya alınmış durumda."
                          : isExpired
                            ? `${formatSubscriptionDate(subscription.endDate)} tarihinde lisans süreniz sona erdi.`
                            : "İşletmeniz için aktif lisans süresi ve yetkili özellikler."}
                      </p>
                    </div>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        padding: "4px 12px",
                        borderRadius: 9999,
                        background: badgeBg,
                        color: badgeColor,
                        border: "1px solid",
                        borderColor: badgeBorder,
                      }}
                    >
                      {badgeLabel}
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
                    <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>BAŞLANGIÇ TARİHİ</span>
                      <strong style={{ fontSize: 14, color: "#0f172a", display: "block", marginTop: 4 }}>
                        {formatSubscriptionDate(subscription.startDate)}
                      </strong>
                    </div>

                    <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>BİTİŞ TARİHİ</span>
                      <strong style={{ fontSize: 14, color: "#0f172a", display: "block", marginTop: 4 }}>
                        {formatSubscriptionDate(subscription.endDate)}
                      </strong>
                    </div>

                    <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600, display: "block" }}>LİSANS SAHİBİ</span>
                      <strong style={{ fontSize: 14, color: "#0f172a", display: "block", marginTop: 4 }}>
                        {subscription.ownerName || "Belirtilmedi"}
                      </strong>
                    </div>
                  </div>

                  {subscription.features.length > 0 && (
                    <div style={{ background: "#faf5ff", border: "1px solid #e9d5ff", borderRadius: 8, padding: 16, color: "#581c87" }}>
                      <strong style={{ fontSize: 13, display: "block", marginBottom: 6 }}>
                        Dahil Olan Özellikler ({subscription.packageName})
                      </strong>
                      <ul style={{ fontSize: 12.5, lineHeight: 1.8, paddingLeft: 18, listStyleType: "disc" }}>
                        {subscription.features.map((feat) => (
                          <li key={feat}>{feat}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid #e2e8f0" }}>
                    <p style={{ fontSize: 12.5, color: "#64748b" }}>
                      Paket sürenizi uzatmak veya plan değişikliği yapmak için platform yöneticisi ile görüşebilirsiniz.
                    </p>
                    <Button asChild style={{ background: "#7c3aed", color: "#fff", fontWeight: 700 }}>
                      <a href="https://wa.me/905324112233" target="_blank" rel="noopener noreferrer">
                        Destek / Yenileme İletişimi
                      </a>
                    </Button>
                  </div>
                </div>
              );
            })()
          )
        ) : (
          <form
            key={`${tab}-${data.settings.trade ?? ""}-${data.settings.business ?? ""}`}
            className="module-settings"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              if (isSaving) return;
              setSaveError("");
              const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
              if (demo.isDemo) {
                update((s) => ({ ...s, settings: { ...s.settings, ...values } }));
                demo.announce("Ayarlar kaydedildi.");
                return;
              }
              setIsSaving(true);
              try {
                const res = await persistBusinessSettingsAction(values);
                if (!res.ok) {
                  setSaveError(res.error || "Ayarlar sunucuya kaydedilemedi.");
                  return;
                }
                const saved = res.data?.settings ?? values;
                update((s) => ({ ...s, settings: { ...s.settings, ...saved } }));
                demo.announce("Ayarlar kaydedildi.");
                router.refresh();
              } catch {
                setSaveError("Ayarlar kaydedilirken bağlantı hatası oluştu.");
              } finally {
                setIsSaving(false);
              }
            }}
          >
            {(tab === "Şubeler" && !demo.isDemo
              ? [{ key: "dortyol", label: "Aktif şube adı" }]
              : groups[tab]
            ).map(f=><label key={f.key}>{f.label}{f.options?<select name={f.key} defaultValue={data.settings[f.key]}>{f.options.map(o=><option key={o}>{o}</option>)}</select>:<input name={f.key} type={f.type??"text"} min={f.type==="number"?0:undefined} max={f.key==="fuel"||f.key==="vat"?100:undefined} required={f.key==="business"||tab==="Şubeler"||f.type==="number"} maxLength={250} defaultValue={data.settings[f.key]}/>}</label>)}
            {tab==="Kullanıcılar & Yetkiler"&&<p className="app-tab-footnote">Çalışanların rol ve durumlarını <Link href="/app/team">Ekip</Link> ekranından düzenleyin. Bu tercih, sunucu erişim yetkilerini değiştirmez.</p>}
            {saveError && <p className="records-error" role="alert">{saveError}</p>}
            <Button type="submit" disabled={isSaving}>{isSaving ? "Kaydediliyor..." : "Değişiklikleri Kaydet"}</Button>
          </form>
        )}
      </section>
    </div>
  );
}
const guides=[
 {title:"Araç nasıl kabul edilir?",body:"Hızlı İşlem → Araç Kabul ile başlayın. Plaka veya müşteri seçin; kilometre, yakıt, şikâyet ve hasarı girin. Kontrol listesini tamamlayıp fotoğrafları ekleyin. Usta ve teslim hedefini belirleyerek kabulü kaydedin.",href:"/app/intake",action:"Araç Kabul"},
 {title:"İş emri nasıl açılır?",body:"Araç kabulünü tamamladığınızda iş emri otomatik açılır. Kayıtlı bir araç için araç detayındaki Araç Kabul butonunu da kullanabilirsiniz. Aynı araçta açık bir iş varsa mevcut işe devam edin.",href:"/app/work-orders",action:"İş Emirleri"},
 {title:"Parça nasıl kullanılır?",body:"İş emri → Parçalar → Parça Ekle. Stoktaki parçayı ve miktarı seçip ayırın veya kullanın. Ayrılan miktar kullanılabilir stoğu azaltır. Kullan işlemi fiziksel stoğu düşürür ve hareket geçmişine eklenir.",href:"/app/stock",action:"Stok"},
 {title:"Tahsilat nasıl eklenir?",body:"Hızlı İşlem → Tahsilat Ekle veya Finans → Açık Hesaplar yolunu izleyin. İş emrini seçin, bakiyeyi aşmayan tutarı girin ve kaydedin. Tahsilat listesi ve açık bakiye birlikte güncellenir.",href:"/app/finance",action:"Finans"},
 {title:"Araç nasıl teslim edilir?",body:"İş emrindeki Sıradaki İşlem ile son kontrolü tamamlayın ve Teslime Hazır durumuna geçin. Aracı Teslim Et işleminde hesap ve teslim bilgisini kontrol edip onaylayın.",href:"/app/work-orders",action:"İş Emirleri"},
 {title:"Servis geçmişi nasıl bulunur?",body:"Üst bardaki aramaya plaka yazın veya Araçlar listesinden aracı açın. Servis geçmişi zaman çizelgesindeki kayıtlar ilgili iş emrine götürür. Müşteri detayından tüm araçlarına da ulaşabilirsiniz.",href:"/app/vehicles",action:"Araçlar"},
];
export function HelpPage(){const [query,setQuery]=useState("");const list=guides.filter(g=>`${g.title} ${g.body}`.toLocaleLowerCase("tr").includes(query.toLocaleLowerCase("tr")));return <div className="module-page"><ModuleHeading title="Yardım" subtitle="SanayiPro kullanım rehberi. İşinizi birkaç adımda tamamlayın."/><Filter value={query} onChange={setQuery} placeholder="Rehberde ara"/><section className="app-panel module-help">{list.map(g=><details key={g.title}><summary>{g.title}</summary><p>{g.body}</p><p><Link href={g.href}>{g.action} →</Link></p></details>)}{!list.length&&<p className="module-empty">Aramanızla eşleşen konu yok.</p>}</section></div>;}
