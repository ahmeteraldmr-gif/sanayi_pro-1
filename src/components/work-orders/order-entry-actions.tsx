"use client";
import { useRef, useState, type ReactNode } from "react";
import { Camera, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/components/app-shell/demo-provider";
import { useOperations } from "@/components/modules/operations-store";
import { EntryForm } from "@/components/modules/module-ui";
import { readPhoto } from "@/lib/photo-file";
import { money, nowTimeLabel, type WorkOrder } from "@/lib/demo-data";
import {
  persistAddWorkOrderPhotoAction,
  persistUseInventoryPartAction,
  persistWorkOrderLaborAction,
} from "@/app/app/actions";

export function LaborEntry({ order }: { order: WorkOrder }) {
  const demo = useDemo();
  if (order.status === "CANCELLED") {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled
        title="İptal edilmiş iş emrine işçilik eklenemez"
      >
        İşçilik Ekle
      </Button>
    );
  }
  return (
    <EntryForm
      title="İşçilik Ekle"
      fields={[
        { name: "name", label: "İşlem", required: true },
        {
          name: "amount",
          label: "Tutar (₺)",
          type: "number",
          min: 0,
          step: "0.01",
          required: true,
        },
      ]}
      onSave={async (v) => {
        const amount = Number(v.amount);
        if (!Number.isFinite(amount) || amount < 0 || !v.name.trim())
          return "İşlem ve tutarı kontrol edin.";
        const cleanName = v.name.trim();
        if (!demo.isDemo) {
          const res = await persistWorkOrderLaborAction({
            workOrderId: order.id,
            name: cleanName,
            hours: 1,
            hourlyRate: amount,
          });
          if (!res.ok) {
            demo.announce(res.error);
            return res.error;
          }
          demo.updateOrder(order.id, {
            labor: [
              ...order.labor,
              {
                id: res.data.laborId,
                name: cleanName,
                amount: res.data.totalPrice,
              },
            ],
            total: res.data.grandTotal,
            quoteRevision: order.quoteRevision + 1,
            quoteStatus:
              order.approval === "APPROVED"
                ? (order.quoteStatus ?? "APPROVED")
                : order.quoteStatus === "DRAFT"
                  ? "DRAFT"
                  : "PENDING_APPROVAL",
            timeline: [
              ...order.timeline,
              {
                id: crypto.randomUUID(),
                time: nowTimeLabel(),
                text: `İşçilik eklendi: ${cleanName}`,
              },
            ],
          });
          demo.announce("İşçilik eklendi. Teklif revizyonu güncellendi.");
          return;
        }
        demo.updateOrder(order.id, {
          labor: [
            ...order.labor,
            { id: crypto.randomUUID(), name: cleanName, amount },
          ],
          total: Math.round((order.total + amount) * 100) / 100,
          quoteRevision: order.quoteRevision + 1,
          quoteStatus:
            order.approval === "APPROVED"
              ? (order.quoteStatus ?? "APPROVED")
              : order.quoteStatus === "DRAFT"
                ? "DRAFT"
                : "PENDING_APPROVAL",
          approval: order.approval === "APPROVED" ? "APPROVED" : "PENDING",
          timeline: [
            ...order.timeline,
            {
              id: crypto.randomUUID(),
              time: nowTimeLabel(),
              text: `İşçilik eklendi: ${cleanName}`,
            },
          ],
        });
        demo.announce("İşçilik eklendi. Teklif revizyonu güncellendi.");
      }}
    />
  );
}

export function PartEntry({
  order,
  trigger,
}: {
  order: WorkOrder;
  trigger?: ReactNode;
}) {
  const demo = useDemo();
  const { data, update } = useOperations();
  if (order.status === "CANCELLED") {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled
        title="İptal edilmiş iş emrine parça eklenemez"
      >
        Parça Ekle
      </Button>
    );
  }
  const parts = data.parts.filter(
    (p) =>
      p.branchId === order.branchId && !order.parts.some((x) => x.id === p.id),
  );
  return (
    <EntryForm
      title="Parça Ekle"
      trigger={trigger}
      fields={[
        {
          name: "part",
          label: "Parça / Kullanılabilir",
          required: true,
          options: parts.map((p) => ({
            value: p.id,
            label: `${p.name} · ${p.physical - p.reserved} adet · ${money(p.price)}`,
          })),
        },
        {
          name: "quantity",
          label: "Miktar",
          type: "number",
          min: 1,
          step: "1",
          value: "1",
          required: true,
        },
        {
          name: "state",
          label: "İşlem",
          required: true,
          value: demo.isDemo ? "RESERVED" : "CONSUMED",
          options: demo.isDemo
            ? [
                { value: "RESERVED", label: "İş için ayır" },
                { value: "CONSUMED", label: "Kullan" },
              ]
            : [{ value: "CONSUMED", label: "Stoktan kullan" }],
        },
      ]}
      onSave={async (v) => {
        const part = parts.find((p) => p.id === v.part);
        const quantity = Number(v.quantity);
        const consumed = v.state === "CONSUMED" || !demo.isDemo;
        if (
          !part ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > part.physical - part.reserved
        )
          return "Kullanılabilir stok miktarını kontrol edin.";

        if (!demo.isDemo) {
          const res = await persistUseInventoryPartAction({
            workOrderId: order.id,
            inventoryItemId: part.id,
            quantity,
            note: `${quantity} adet kullanıldı`,
          });
          if (!res.ok) {
            demo.announce(res.error);
            return res.error;
          }
          update((s) => ({
            ...s,
            parts: s.parts.map((p) =>
              p.id === part.id
                ? { ...p, physical: res.data.remainingStock }
                : p,
            ),
            movements: [
              {
                id: crypto.randomUUID(),
                partId: part.id,
                amount: -quantity,
                at: new Date().toISOString(),
                note: `${quantity} adet kullanıldı`,
                orderId: order.id,
              },
              ...s.movements,
            ],
          }));
          demo.updateOrder(order.id, {
            parts: [
              ...order.parts,
              {
                id: part.id,
                name: part.name,
                quantity,
                price: part.price,
                historicCost: part.cost,
                state: "CONSUMED",
              },
            ],
            total: res.data.grandTotal,
            quoteRevision: order.quoteRevision + 1,
            quoteStatus:
              order.approval === "APPROVED"
                ? (order.quoteStatus ?? "APPROVED")
                : order.quoteStatus === "DRAFT"
                  ? "DRAFT"
                  : "PENDING_APPROVAL",
            timeline: [
              ...order.timeline,
              {
                id: crypto.randomUUID(),
                time: nowTimeLabel(),
                text: `Stoktan ${part.name} (${quantity} adet) kullanıldı`,
              },
            ],
          });
          demo.announce("Parça kullanıldı.");
          return;
        }

        update((s) => ({
          ...s,
          parts: s.parts.map((p) =>
            p.id === part.id
              ? {
                  ...p,
                  physical: p.physical - (consumed ? quantity : 0),
                  reserved: p.reserved + (consumed ? 0 : quantity),
                }
              : p,
          ),
          movements: [
            {
              id: crypto.randomUUID(),
              partId: part.id,
              amount: consumed ? -quantity : 0,
              at: new Date().toISOString(),
              note: consumed
                ? `${quantity} adet kullanıldı`
                : `${quantity} adet ayrıldı`,
              orderId: order.id,
            },
            ...s.movements,
          ],
        }));
        demo.updateOrder(order.id, {
          parts: [
            ...order.parts,
            {
              id: part.id,
              name: part.name,
              quantity,
              price: part.price,
              historicCost: part.cost,
              state: consumed ? "CONSUMED" : "RESERVED",
            },
          ],
          total: Math.round((order.total + part.price * quantity) * 100) / 100,
          quoteRevision: order.quoteRevision + 1,
          quoteStatus:
            order.approval === "APPROVED"
              ? (order.quoteStatus ?? "APPROVED")
              : order.quoteStatus === "DRAFT"
                ? "DRAFT"
                : "PENDING_APPROVAL",
          approval: order.approval === "APPROVED" ? "APPROVED" : "PENDING",
          timeline: [
            ...order.timeline,
            {
              id: crypto.randomUUID(),
              time: nowTimeLabel(),
              text: consumed
                ? `Stoktan ${part.name} (${quantity} adet) kullanıldı`
                : `${part.name} (${quantity} adet) iş için ayrıldı`,
            },
          ],
        });
        demo.announce(consumed ? "Parça kullanıldı." : "Parça ayrıldı.");
      }}
    />
  );
}

export function ConsumePart({
  order,
  partId,
}: {
  order: WorkOrder;
  partId: string;
}) {
  const demo = useDemo();
  const { data, update } = useOperations();
  const [busy, setBusy] = useState(false);
  const line = order.parts.find((p) => p.id === partId)!;
  const part = data.parts.find((p) => p.id === partId);
  if (!part || line.state !== "RESERVED" || order.status === "CANCELLED") return null;
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={async () => {
        if (part.physical < line.quantity || part.reserved < line.quantity) {
          demo.announce("Stok miktarını kontrol edin.");
          return;
        }
        if (!demo.isDemo) {
          setBusy(true);
          try {
            const res = await persistUseInventoryPartAction({
              workOrderId: order.id,
              inventoryItemId: partId,
              quantity: line.quantity,
              note: "Ayrılan parça kullanıldı",
            });
            if (!res.ok) {
              demo.announce(res.error);
              return;
            }
            update((s) => ({
              ...s,
              parts: s.parts.map((p) =>
                p.id === partId
                  ? {
                      ...p,
                      physical: res.data.remainingStock,
                      reserved: Math.max(0, p.reserved - line.quantity),
                    }
                  : p,
              ),
              movements: [
                {
                  id: crypto.randomUUID(),
                  partId,
                  amount: -line.quantity,
                  at: new Date().toISOString(),
                  note: "Ayrılan parça kullanıldı",
                  orderId: order.id,
                },
                ...s.movements,
              ],
            }));
            demo.updateOrder(order.id, {
              parts: order.parts.map((p) =>
                p.id === partId
                  ? { ...p, state: "CONSUMED", historicCost: part.cost }
                  : p,
              ),
              total: res.data.grandTotal,
              timeline: [
                ...order.timeline,
                {
                  id: crypto.randomUUID(),
                  time: nowTimeLabel(),
                  text: `Stoktan ${line.name} kullanıldı`,
                },
              ],
            });
            demo.announce("Parça kullanıldı.");
          } catch {
            demo.announce("Sunucu bağlantısı kesildi. Parça kullanımı kaydedilemedi.");
          } finally {
            setBusy(false);
          }
          return;
        }
        update((s) => ({
          ...s,
          parts: s.parts.map((p) =>
            p.id === partId
              ? {
                  ...p,
                  physical: p.physical - line.quantity,
                  reserved: p.reserved - line.quantity,
                }
              : p,
          ),
          movements: [
            {
              id: crypto.randomUUID(),
              partId,
              amount: -line.quantity,
              at: new Date().toISOString(),
              note: "Ayrılan parça kullanıldı",
              orderId: order.id,
            },
            ...s.movements,
          ],
        }));
        demo.updateOrder(order.id, {
          parts: order.parts.map((p) =>
            p.id === partId
              ? { ...p, state: "CONSUMED", historicCost: part.cost }
              : p,
          ),
          timeline: [
            ...order.timeline,
            {
              id: crypto.randomUUID(),
              time: nowTimeLabel(),
              text: `Stoktan ${line.name} kullanıldı`,
            },
          ],
        });
        demo.announce("Parça kullanıldı.");
      }}
    >
      {busy ? "Kaydediliyor…" : "Kullan"}
    </Button>
  );
}

export function PartRequestEntry({
  order,
  trigger,
}: {
  order: WorkOrder;
  trigger?: ReactNode;
}) {
  const demo = useDemo();
  const { data } = useOperations();
  if (order.status === "CANCELLED") {
    return (
      <Button
        variant="outline"
        disabled
        title="İptal edilmiş iş emri için yeni parça talebi oluşturulamaz"
      >
        <PackagePlus size={16} /> Parça Talebi
      </Button>
    );
  }
  const vehicle = demo.vehicleFor(order);
  const technician = demo.technicianFor(order.technicianId);
  const branchParts = data.parts.filter((p) => p.branchId === order.branchId);
  return (
    <EntryForm
      title="Parça Talebi Oluştur"
      description={`${vehicle.plate} · #${order.id} iş emri için depodan veya tedarikçiden parça talep edin.`}
      trigger={
        trigger ?? (
          <Button variant="outline">
            <PackagePlus size={16} /> Parça Talebi
          </Button>
        )
      }
      fields={[
        {
          name: "stockPartId",
          label: "Kayıtlı Stok Parçası (İsteğe bağlı)",
          value: branchParts[0]?.id ?? "",
          options: branchParts.map((p) => ({
            value: p.id,
            label: `${p.name} · Stok: ${p.physical - p.reserved} adet`,
          })),
        },
        {
          name: "partName",
          label: "Parça Adı (Stokta yoksa yazın)",
          placeholder: "Örn. Ön Fren Balatası",
        },
        {
          name: "quantity",
          label: "Adet",
          type: "number",
          min: 1,
          step: "1",
          value: "1",
          required: true,
        },
        {
          name: "note",
          label: "Not",
          placeholder: "Örn. Sağ ve sol takım olarak",
        },
      ]}
      onSave={(v) => {
        const selectedPart = branchParts.find((p) => p.id === v.stockPartId);
        const partName = v.partName.trim() || selectedPart?.name || "";
        const quantity = Number(v.quantity);
        if (!partName) return "Stoktan bir parça seçin veya parça adını yazın.";
        if (!Number.isInteger(quantity) || quantity < 1)
          return "Geçerli bir adet girin.";
        demo.createPartRequest(order.id, {
          partId: selectedPart?.id,
          partName,
          quantity,
          requestedBy: technician.name,
          note: v.note,
        });
      }}
    />
  );
}

export function PhotoEntry({ order }: { order: WorkOrder }) {
  const demo = useDemo(),
    ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (order.status === "CANCELLED") return null;
  return (
    <div>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => ref.current?.click()}
      >
        <Camera size={17} />
        {busy ? "Kaydediliyor…" : "Fotoğraf Ekle"}
      </Button>
      <input
        hidden
        ref={ref}
        aria-label="İş emri fotoğrafı seçin"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          e.target.value = "";
          setError("");
          if (
            file.size > 5 * 1024 * 1024 ||
            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
          ) {
            setError("JPG, PNG veya WebP seçin. En fazla 5 MB.");
            return;
          }
          if ((order.intake?.photos.length ?? 0) >= 12) {
            setError("Bir iş emrine en fazla 12 fotoğraf ekleyebilirsiniz.");
            return;
          }
          setBusy(true);
          try {
            const dataUrl = await readPhoto(file);
            const area = `İşlem ${(order.intake?.photos.length ?? 0) + 1}`;
            if (!demo.isDemo) {
              const res = await persistAddWorkOrderPhotoAction({
                workOrderId: order.id,
                area,
                name: file.name,
                dataUrl,
              });
              if (!res.ok) {
                setError(res.error);
                demo.announce(res.error);
                return;
              }
              demo.updateOrder(order.id, {
                intake: {
                  damage: order.intake?.damage ?? "",
                  keyCount: order.intake?.keyCount,
                  leftItems: order.intake?.leftItems,
                  inspection: order.intake?.inspection,
                  checklist: order.intake?.checklist ?? {},
                  photos: [...(order.intake?.photos ?? []), res.data.photo],
                },
                timeline: [
                  ...order.timeline,
                  {
                    id: res.data.timelineId || crypto.randomUUID(),
                    time: nowTimeLabel(),
                    text: res.data.description || "İş emri fotoğrafı eklendi",
                  },
                ],
              });
              demo.announce("Fotoğraf veritabanına kaydedildi.");
              return;
            }
            demo.updateOrder(order.id, {
              intake: {
                damage: order.intake?.damage ?? "",
                keyCount: order.intake?.keyCount,
                leftItems: order.intake?.leftItems,
                inspection: order.intake?.inspection,
                checklist: order.intake?.checklist ?? {},
                photos: [
                  ...(order.intake?.photos ?? []),
                  {
                    area,
                    name: file.name,
                    dataUrl,
                  },
                ],
              },
              timeline: [
                ...order.timeline,
                {
                  id: crypto.randomUUID(),
                  time: nowTimeLabel(),
                  text: "İş emri fotoğrafı eklendi",
                },
              ],
            });
            demo.announce("Fotoğraf eklendi.");
          } catch {
            setError("Fotoğraf okunamadı veya kaydedilemedi. Başka bir dosya seçin.");
          } finally {
            setBusy(false);
          }
        }}
      />
      {error && (
        <p className="records-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
