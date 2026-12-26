"use client";

import { DEFAULT_PRIVACY_NOTICE } from "@/modules/landing/schema";
import { Check, CheckCircle2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { publicAssetUrl } from "@/lib/env";
import { formatMoney } from "@/lib/format";
import { sessionId, trackEvent } from "@/modules/analytics/track";
import { readAttribution } from "@/modules/attribution/capture";
import { trackPixel } from "@/modules/meta/pixel";
import { trackTikTok } from "@/modules/tiktok/pixel";
import { zoneOf } from "@/modules/orders/contact";
import { ORDER_FIELD_LIMITS, splitFullName } from "@/modules/orders/order-input";
import { cleanPhoneInput } from "@/modules/orders/phone-input";
import type { FormBlock } from "../schema";
import { type LandingRenderData, shippingFor } from "../types";
import { UbigeoPicker, type UbigeoValue } from "./ubigeo-picker";

const TEXT_ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;

const inputClass =
  "h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-zinc-900";

function Field({ label, required, group, children }: { label: string; required?: boolean; group?: boolean; children: React.ReactNode }) {
  const labelId = useId();
  const title = (
    <span id={labelId} className="text-sm font-semibold text-zinc-800">
      {label}
      {required ? <span className="text-red-500"> *</span> : null}
    </span>
  );
  // Varios campos juntos (ubicación) no van en un <label>: tocar una opción activaría su primer campo
  // (se reabría la lista de Departamento y parecía que no se había elegido nada)
  if (group) {
    return (
      <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5">
        {title}
        {children}
      </div>
    );
  }
  return (
    <label className="flex flex-col gap-1.5">
      {title}
      {children}
    </label>
  );
}

function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}


const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function CodForm({
  data,
  preview,
  preferredOfferId,
  priceToken,
  onSubmittingChange,
}: {
  data: LandingRenderData;
  preview: boolean;
  preferredOfferId?: string | null;
  /** Ficha de la prueba de precio ("A" o la B firmada por el servidor) */
  priceToken?: string | null;
  /** Avisa si hay un pedido enviándose (la ventana no se cierra tocando afuera) */
  onSubmittingChange?: (submitting: boolean) => void;
}) {
  const router = useRouter();
  const { content, offers } = data;
  const fieldsBlock = content.form_blocks.find((b) => b.type === "form_fields") as
    | Extract<FormBlock, { type: "form_fields" }>
    | undefined;

  const bumpsBlock = content.form_blocks.find((b) => b.type === "form_bumps") as Extract<FormBlock, { type: "form_bumps" }> | undefined;
  const [offerId, setOfferId] = useState(() => (offers.find((o) => o.id === preferredOfferId) ?? offers.find((o) => o.is_default) ?? offers[0])?.id ?? "");
  const variants = data.product.variants ?? [];
  const [variantPicks, setVariantPicks] = useState<string[]>([]);
  const [bumpIds, setBumpIds] = useState<string[]>(() => (bumpsBlock?.items ?? []).filter((i) => i.preChecked).map((i) => i.id));
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [dni, setDni] = useState("");
  const [ubigeo, setUbigeo] = useState<UbigeoValue>({ department: "", province: "", district: "" });
  const [address, setAddress] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(newIdempotencyKey);
  const setBusy = (busy: boolean) => {
    setSubmitting(busy);
    onSubmittingChange?.(busy);
  };

  // Si eligen otra oferta en el bloque «Producto», se marca aquí sin borrar lo ya escrito
  const [lastPreferred, setLastPreferred] = useState(preferredOfferId);
  if (preferredOfferId !== lastPreferred) {
    setLastPreferred(preferredOfferId);
    if (preferredOfferId && offers.some((o) => o.id === preferredOfferId)) setOfferId(preferredOfferId);
  }

  const offer = offers.find((o) => o.id === offerId);
  const shipping = shippingFor(ubigeo.province || null, data.shipping);
  // Una variante por unidad de la oferta elegida (ej. 2 fajas → 2 tallas)
  const units = offer?.quantity ?? 1;
  const picks = Array.from({ length: units }, (_, i) => variantPicks[i] ?? "");
  const pickVariant = (i: number, id: string) =>
    setVariantPicks((prev) => {
      const next = Array.from({ length: Math.max(units, prev.length) }, (_, j) => prev[j] ?? "");
      next[i] = id;
      return next;
    });
  const bumpItems = (bumpsBlock?.items ?? []).filter((i) => bumpIds.includes(i.id));
  const bumpTotal = bumpItems.reduce((s, i) => s + i.price, 0);
  const subtotal = (offer?.price ?? 0) + bumpTotal;
  const total = subtotal + (shipping ?? 0);
  // Provincia: adelanto y DNI (para recoger en la agencia). Lima: contraentrega pura.
  const provincia = ubigeo.province ? zoneOf(ubigeo.province) === "provincia" : false;
  const advance = provincia ? Math.min(data.advanceAmount, total) : 0;
  const showDni = Boolean(fieldsBlock?.askDni) || provincia;

  const validationError = (() => {
    if (!offer) return "Selecciona una oferta";
    if (variants.length && picks.some((p) => !p)) return `Elige ${(data.product.variantLabel ?? "la variante").toLowerCase()}${units > 1 ? " de cada unidad" : ""}`;
    const name = fieldsBlock?.singleNameField ? fullName : firstName;
    if (name.trim().length < 2) return "Ingresa tu nombre";
    if (phone.replace(/\D/g, "").length < 9) return "Ingresa tu celular de 9 dígitos";
    if (!ubigeo.district) return "Selecciona tu departamento, provincia y distrito";
    if (address.trim().length < 5) return "Ingresa tu dirección completa";
    if (fieldsBlock?.requireReference && fieldsBlock.askReference !== false && reference.trim().length < 3) return "Ingresa una referencia de tu dirección";
    if (provincia && !/^\d{8}$/.test(dni)) return "Ingresa tu DNI (8 dígitos): lo pide la agencia para entregarte";
    if (dni && !/^\d{8}$/.test(dni)) return "El DNI debe tener 8 dígitos";
    if (email.trim() && !EMAIL_RE.test(email.trim())) return "Revisa tu correo";
    return null;
  })();

  // Formulario abandonado: si deja su celular y no termina, el vendedor puede escribirle.
  const submitted = useRef(false);
  const lastSent = useRef("");
  const phoneDigits = phone.replace(/\D/g, "");
  const typedName = fieldsBlock?.singleNameField ? fullName : `${firstName} ${lastName}`;
  const abandonPayload = JSON.stringify({
    landing_page_id: data.landingId,
    name: typedName.trim().slice(0, 160),
    phone: phoneDigits,
    email: email.trim() || undefined,
    district_code: ubigeo.district || undefined,
    offer_id: offerId || undefined,
  });
  useEffect(() => {
    if (preview || !data.landingId || phoneDigits.length !== 9) return;
    const send = () => {
      if (submitted.current || lastSent.current === abandonPayload) return;
      lastSent.current = abandonPayload;
      try {
        const body = JSON.stringify({
          ...JSON.parse(abandonPayload),
          session_id: sessionId(),
          hp: honeypot || undefined, // campo trampa «website» (más abajo): una persona no lo ve
        });
        navigator.sendBeacon?.("/api/abandoned", new Blob([body], { type: "application/json" }));
      } catch {
        // si falla no pasa nada: es solo un respaldo
      }
    };
    const timer = setTimeout(send, 20_000);
    const onHide = () => {
      if (document.visibilityState === "hidden") send();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [abandonPayload, data.landingId, honeypot, phoneDigits.length, preview]);

  // Embudo del formulario: hasta qué campo llega cada cliente (una vez por paso y sesión; no en la vista previa)
  const stepName = (fieldsBlock?.singleNameField ? fullName : firstName).trim().length >= 3;
  const stepPhone = phone.replace(/\D/g, "").length >= 9;
  const stepLocation = Boolean(ubigeo.district);
  const stepAddress = address.trim().length >= 5;
  useEffect(() => {
    if (preview || !data.landingId) return;
    const extra = { angle: data.angle, priceVariant: data.priceVariant };
    if (stepName) trackEvent(data.landingId, "form_name", extra);
    if (stepPhone) trackEvent(data.landingId, "form_phone", extra);
    if (stepLocation) trackEvent(data.landingId, "form_location", extra);
    if (stepAddress) trackEvent(data.landingId, "form_address", extra);
  }, [stepName, stepPhone, stepLocation, stepAddress, preview, data.landingId, data.angle, data.priceVariant]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // «Tocó comprar» cuenta aunque al formulario le falte algo (así se ve quién lo intentó)
    if (!preview && data.landingId) trackEvent(data.landingId, "form_submit", { angle: data.angle, priceVariant: data.priceVariant });
    if (validationError) {
      setError(validationError);
      return;
    }
    if (preview || !data.landingId) {
      setError("Vista previa: el pedido no se envía. Publica la landing para recibir pedidos.");
      return;
    }
    setError(null);
    setBusy(true);
    submitted.current = true;
    const names = fieldsBlock?.singleNameField ? splitFullName(fullName) : { first_name: firstName, last_name: lastName };
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          landing_page_id: data.landingId,
          offer_id: offerId,
          idempotency_key: idempotencyKey,
          ...names,
          phone,
          whatsapp: whatsapp || undefined,
          dni: dni || undefined,
          email: email.trim() || undefined,
          bumps: bumpIds,
          variants: variants.length ? picks : undefined,
          district_code: ubigeo.district,
          address,
          reference: reference || undefined,
          notes: notes || undefined,
          website: honeypot,
          attribution: readAttribution(),
          angle: data.angle ?? undefined,
          // Ficha firmada de la prueba de precio (el servidor la verifica)
          price_variant: priceToken ?? undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "No pudimos registrar tu pedido. Inténtalo de nuevo.");
        setBusy(false);
        submitted.current = false;
        return;
      }
      // Lead con el MISMO eventID que el servidor envía por Conversions API → Meta deduplica
      trackPixel("Lead", { value: json.total, currency: "PEN", content_ids: data.productId ? [data.productId] : [] }, json.leadEventId);
      // TikTok: SubmitForm con el mismo event_id que Events API → TikTok deduplica
      trackTikTok("SubmitForm", { value: json.total, currency: "PEN", content_id: data.productId, content_type: "product" }, json.leadEventId);
      router.push(`/p/${data.storeSlug}/${data.landingSlug}/gracias?pedido=${json.orderNumber}&o=${json.orderId}`);
    } catch {
      setError("Revisa tu conexión a internet e inténtalo de nuevo.");
      setBusy(false);
      submitted.current = false;
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {/* Campo trampa anti-bots (oculto para personas) */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="absolute -left-[9999px] h-0 w-0 opacity-0"
        aria-hidden="true"
      />

      {content.form_blocks.map((block) => {
        switch (block.type) {
          case "form_image": {
            const src = publicAssetUrl(block.src);
            return src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={block.id} src={src} alt={block.alt} className="block h-auto w-full rounded-lg" />
            ) : null;
          }
          case "form_text":
            return (
              <p key={block.id} className={`whitespace-pre-line text-lg font-bold text-zinc-900 ${TEXT_ALIGN[block.align]}`}>
                {block.text}
              </p>
            );
          case "form_offers":
            return (
              <div key={block.id} className="flex flex-col gap-2">
                {block.title ? <p className="text-base font-bold text-zinc-900">{block.title}</p> : null}
                {offers.length === 0 ? <p className="text-sm text-red-600">Este producto no tiene ofertas activas.</p> : null}
                {offers.map((o) => {
                  const selected = o.id === offerId;
                  const img = publicAssetUrl(o.image_path);
                  return (
                    <button
                      type="button"
                      key={o.id}
                      onClick={() => setOfferId(o.id)}
                      className={`relative flex items-center gap-3 rounded-xl border-2 p-2.5 text-left transition-colors ${
                        selected ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 bg-white"
                      }`}
                    >
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt={o.name} className="size-14 shrink-0 rounded-lg object-cover" />
                      ) : null}
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-bold text-zinc-900">{o.name}</span>
                        {o.badge ? (
                          <span className="w-fit rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white">{o.badge}</span>
                        ) : null}
                      </div>
                      <div className="flex flex-col items-end">
                        {o.compare_at_price && o.compare_at_price > o.price ? (
                          <span className="text-xs text-zinc-400 line-through">{formatMoney(o.compare_at_price)}</span>
                        ) : null}
                        <span className="text-lg font-extrabold text-zinc-900">{formatMoney(o.price)}</span>
                      </div>
                      {selected ? <CheckCircle2 className="absolute -top-2 -right-2 size-5 rounded-full bg-white text-zinc-900" /> : null}
                    </button>
                  );
                })}
                {variants.length ? (
                  <div className="flex flex-col gap-2 rounded-xl bg-zinc-50 p-3">
                    {picks.map((pick, i) => (
                      <div key={i} className="flex flex-col gap-1.5">
                        <span className="text-sm font-semibold text-zinc-800">
                          {data.product.variantLabel ?? "Variante"}
                          {units > 1 ? ` · unidad ${i + 1}` : ""}
                          <span className="text-red-500"> *</span>
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {variants.map((v) => (
                            <button
                              type="button"
                              key={v.id}
                              disabled={!v.available}
                              onClick={() => pickVariant(i, v.id)}
                              aria-pressed={pick === v.id}
                              className={`min-w-12 rounded-lg border-2 px-3 py-2 text-sm font-bold ${
                                pick === v.id ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"
                              } disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through`}
                            >
                              {v.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          case "form_fields":
            return (
              <div key={block.id} className="flex flex-col gap-3">
                {block.singleNameField ? (
                  <Field label="Nombre completo" required>
                    <input className={inputClass} autoComplete="name" maxLength={ORDER_FIELD_LIMITS.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nombre y apellido" />
                  </Field>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Nombre" required>
                      <input className={inputClass} autoComplete="given-name" maxLength={ORDER_FIELD_LIMITS.name} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                    </Field>
                    <Field label="Apellido">
                      <input className={inputClass} autoComplete="family-name" maxLength={ORDER_FIELD_LIMITS.name} value={lastName} onChange={(e) => setLastName(e.target.value)} />
                    </Field>
                  </div>
                )}
                <Field label="Celular" required>
                  <input
                    className={inputClass}
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => setPhone(cleanPhoneInput(e.target.value))}
                    placeholder="987 654 321"
                  />
                </Field>
                {block.askWhatsapp ? (
                  <Field label="WhatsApp (si es otro número)">
                    <input className={inputClass} type="tel" inputMode="numeric" maxLength={ORDER_FIELD_LIMITS.whatsapp} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
                  </Field>
                ) : null}
                {showDni ? (
                  <Field label={provincia ? "DNI (para recoger en la agencia)" : "DNI"} required={provincia}>
                    <input className={inputClass} inputMode="numeric" maxLength={8} value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, ""))} />
                  </Field>
                ) : null}
                <Field label="Ubicación" required group>
                  <UbigeoPicker value={ubigeo} onChange={setUbigeo} search={fieldsBlock?.districtSearch ?? true} />
                </Field>
                <Field label="Dirección completa" required>
                  <input className={inputClass} autoComplete="street-address" maxLength={ORDER_FIELD_LIMITS.address} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Av. Los Héroes 123, Dpto 402" />
                </Field>
                {block.askReference !== false ? (
                  <Field label="Referencia" required={block.requireReference}>
                    <input className={inputClass} maxLength={ORDER_FIELD_LIMITS.reference} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Frente al parque, casa verde" />
                  </Field>
                ) : null}
                {block.askEmail ? (
                  <Field label="Correo (opcional)">
                    <input
                      className={inputClass}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      maxLength={ORDER_FIELD_LIMITS.email}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tucorreo@gmail.com"
                    />
                  </Field>
                ) : null}
                {block.askNotes ? (
                  <Field label="Observaciones">
                    <textarea className={`${inputClass} h-20 py-2`} maxLength={ORDER_FIELD_LIMITS.notes} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </Field>
                ) : null}
                {(block.privacyNotice ?? DEFAULT_PRIVACY_NOTICE).trim() ? (
                  <p className="text-[11px] leading-snug whitespace-pre-line text-zinc-500">{block.privacyNotice ?? DEFAULT_PRIVACY_NOTICE}</p>
                ) : null}
              </div>
            );
          case "form_bumps":
            return (
              <div key={block.id} className="flex flex-col gap-2">
                {block.title ? <p className="text-base font-bold text-zinc-900">{block.title}</p> : null}
                {block.items.map((item) => {
                  const checked = bumpIds.includes(item.id);
                  const img = publicAssetUrl(item.image);
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => setBumpIds((ids) => (checked ? ids.filter((x) => x !== item.id) : [...ids, item.id]))}
                      aria-pressed={checked}
                      style={{ backgroundColor: block.bg, borderColor: checked ? block.accent : undefined }}
                      className="flex items-center gap-3 rounded-xl border-2 border-dashed border-zinc-300 p-2.5 text-left"
                    >
                      <span
                        className="flex size-6 shrink-0 items-center justify-center rounded-md border-2"
                        style={{ borderColor: block.accent, backgroundColor: checked ? block.accent : "#ffffff" }}
                      >
                        {checked ? <Check className="size-4 text-white" strokeWidth={3} /> : null}
                      </span>
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt="" className="size-12 shrink-0 rounded-lg object-cover" />
                      ) : null}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-bold text-zinc-900">{item.name}</span>
                        {item.text ? (
                          <span className="text-xs font-semibold" style={{ color: block.accent }}>
                            {item.text}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex flex-col items-end">
                        {item.compareAt && item.compareAt > item.price ? <span className="text-xs text-zinc-400 line-through">{formatMoney(item.compareAt)}</span> : null}
                        <span className="font-extrabold text-zinc-900">+{formatMoney(item.price)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          case "form_summary":
            return (
              <div key={block.id} className="flex flex-col gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700">
                <div className="flex justify-between">
                  <span>{offer?.name ?? "Producto"}</span>
                  <span className="font-semibold text-zinc-900">{formatMoney(offer?.price ?? 0)}</span>
                </div>
                {bumpItems.map((i) => (
                  <div key={i.id} className="flex justify-between">
                    <span>+ {i.name}</span>
                    <span className="font-semibold text-zinc-900">{formatMoney(i.price)}</span>
                  </div>
                ))}
                <div className="flex justify-between">
                  <span>Envío</span>
                  <span className="font-semibold text-zinc-900">
                    {shipping === null ? "Elige tu distrito" : shipping === 0 ? "Gratis" : formatMoney(shipping)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-base">
                  <span className="font-bold text-zinc-900">Total</span>
                  <span className="text-lg font-extrabold text-zinc-900">{formatMoney(total)}</span>
                </div>
                {advance > 0 ? (
                  <>
                    <div className="flex justify-between">
                      <span>Adelanto</span>
                      <span className="font-semibold text-zinc-900">{formatMoney(advance)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Pagas al recibir</span>
                      <span className="font-semibold text-zinc-900">{formatMoney(total - advance)}</span>
                    </div>
                  </>
                ) : null}
              </div>
            );
          case "form_submit":
            return (
              <div key={block.id} className="flex flex-col gap-2">
                {error ? (
                  <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-sm font-medium text-red-700">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: block.bg, color: block.color }}
                  className="flex w-full flex-col items-center justify-center gap-0.5 rounded-xl px-4 py-3.5 shadow-lg transition-transform active:scale-[0.98] disabled:opacity-70"
                >
                  <span className="flex items-center gap-2 text-lg font-extrabold">
                    {submitting ? <Loader2 className="size-5 animate-spin" /> : null}
                    {submitting ? "Enviando…" : block.text}
                    {!submitting && bumpTotal > 0 ? ` · ${formatMoney(total)}` : ""}
                  </span>
                  {block.subtext && !submitting ? <span className="text-xs font-medium opacity-90">{block.subtext}</span> : null}
                </button>
              </div>
            );
        }
      })}
    </form>
  );
}
