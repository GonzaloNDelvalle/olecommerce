import type { EnviaLabelInput } from "@/lib/envia";
import { parsePostalCode } from "@/modules/orders/shipping-rates";
import { enviaStateCode } from "@/modules/shipping/provinces";

/** Lo que guarda la orden en `shippingAddress` (ver checkout.actions). */
export interface OrderAddressSnapshot {
  recipient?: string;
  phone?: string;
  street?: string | null;
  number?: string | null;
  apartment?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string;
  branch?: {
    code: string;
    name: string;
    address: string;
    street?: string;
    number?: string;
    city?: string;
    state?: string;
    postalCode?: string;
  } | null;
}

type Destination = EnviaLabelInput["destination"];

/** Destino de la etiqueta de Envia a partir de la orden, o el motivo por el que no se puede armar. */
export function buildLabelDestination(
  deliveryType: string | null,
  address: OrderAddressSnapshot,
  contact: { email: string; document: string },
): { ok: true; destination: Destination } | { ok: false; error: string } {
  if (deliveryType !== "HOME_DELIVERY" && deliveryType !== "CARRIER_BRANCH") {
    return { ok: false, error: "Esta orden es de retiro en el local: no lleva envío." };
  }
  if (!address.recipient) return { ok: false, error: "La orden no tiene destinatario." };

  const person = {
    name: address.recipient,
    email: contact.email,
    phone: address.phone ?? "",
    identificationNumber: contact.document || null,
  };

  if (deliveryType === "CARRIER_BRANCH") {
    const branch = address.branch;
    if (!branch?.code) return { ok: false, error: "La orden no tiene sucursal de Andreani elegida." };
    const postalCode = parsePostalCode(branch.postalCode ?? address.postalCode);
    if (!branch.street || !branch.city || !branch.state || postalCode === null) {
      return { ok: false, error: "Faltan datos de la sucursal elegida (calle, localidad o CP)." };
    }
    return {
      ok: true,
      destination: {
        ...person,
        street: branch.street,
        number: branch.number || "S/N",
        reference: null,
        city: branch.city,
        state: branch.state,
        postalCode: String(postalCode),
        branchCode: branch.code,
      },
    };
  }

  const postalCode = parsePostalCode(address.postalCode);
  const state = address.state ? enviaStateCode(address.state) : null;
  if (!address.street || !address.number || !address.city || postalCode === null || !state) {
    return { ok: false, error: "La dirección de la orden está incompleta (calle, número, localidad, provincia o CP)." };
  }
  return {
    ok: true,
    destination: {
      ...person,
      street: address.street,
      number: address.number,
      reference: address.apartment || null,
      city: address.city,
      state,
      postalCode: String(postalCode),
      branchCode: null,
    },
  };
}
