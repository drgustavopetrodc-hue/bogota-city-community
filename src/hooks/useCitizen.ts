"use client";

import { useSession } from "next-auth/react";
import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import { createNuip, getExpeditionDate, initialForm, readResponse } from "@/lib/format";
import {
  VEHICLE_PERMIT_PRICE,
  VEHICLE_PERMIT_VALIDITY_DAYS,
  VEHICLE_REGISTRATION_FEE,
  getCatalogVehicle,
} from "@/lib/vehicle-catalog";
import type { BankAction, Citizen, CitizenForm, Message, SanctionEntry, VehicleInvoice } from "@/lib/types";

/**
 * Toda la lógica de datos del portal: sesión, registro de cédula,
 * operaciones bancarias y avisos (toast). Los componentes solo pintan.
 */
export function useCitizen() {
  const { data: session, status } = useSession();
  const [citizen, setCitizen] = useState<Citizen | null>(null);
  const [invoices, setInvoices] = useState<VehicleInvoice[]>([]);
  const [sanciones, setSanciones] = useState<SanctionEntry[]>([]);
  const [activeCharacter, setActiveCharacter] = useState<1 | 2>(1);
  const [hasSecondCharacter, setHasSecondCharacter] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [form, setForm] = useState<CitizenForm>(initialForm);

  const notify = useCallback((type: Message["type"], text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 4500);
  }, []);

  useEffect(() => {
    setForm((current) => ({
      ...current,
      nuip: current.nuip || createNuip(),
      expedicion: getExpeditionDate(),
    }));
  }, []);

  const refreshCitizen = useCallback(async (showError = false) => {
    try {
      const response = await fetch("/api/citizen", { cache: "no-store" });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "No se pudo cargar tu registro.");
      setCitizen(data.citizen ?? null);
      setSanciones(data.sanciones ?? []);
      setActiveCharacter(data.activeCharacter === 2 ? 2 : 1);
      setHasSecondCharacter(data.hasSecondCharacter === true);
    } catch (error) {
      if (showError) {
        notify("error", error instanceof Error ? error.message : "No se pudo cargar tu registro.");
      } else {
        console.warn("No se pudo actualizar el personaje activo:", error);
      }
    }
  }, [notify]);

  const refreshInvoices = useCallback(async (showError = false) => {
    try {
      const response = await fetch("/api/economy/invoices", { cache: "no-store" });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "No se pudieron cargar las facturas.");
      setInvoices(data.invoices ?? []);
    } catch (error) {
      if (showError) {
        notify("error", error instanceof Error ? error.message : "No se pudieron cargar las facturas.");
      } else {
        console.warn("No se pudieron actualizar las facturas:", error);
      }
    }
  }, [notify]);

  useEffect(() => {
    if (status !== "authenticated") {
      setCitizen(null);
      setInvoices([]);
      setSanciones([]);
      setActiveCharacter(1);
      setHasSecondCharacter(false);
      return;
    }

    void refreshCitizen(true);
    void refreshInvoices(true);
    const interval = window.setInterval(() => {
      void refreshCitizen();
      void refreshInvoices();
    }, 15_000);
    const onFocus = () => {
      void refreshCitizen();
      void refreshInvoices();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [status, refreshCitizen, refreshInvoices]);

  const updateForm = (field: keyof CitizenForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const generateNuip = () => {
    setForm((current) => ({ ...current, nuip: createNuip() }));
  };

  const createCharacter = async (
    event: FormEvent<HTMLFormElement>,
    characterSlot: 1 | 2,
    code?: string,
  ) => {
    event.preventDefault();
    setLoading(true);
    const registration = {
      ...form,
      nuip: form.nuip || createNuip(),
      expedicion: getExpeditionDate(),
    };
    setForm((current) => ({
      ...current,
      nuip: registration.nuip,
      expedicion: registration.expedicion,
    }));
    try {
      const response = await fetch("/api/citizen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...registration, characterSlot, code }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo registrar la cedula.");
      }
      await refreshCitizen();
      notify(
        "success",
        characterSlot === 2
          ? "Personaje 2 creado con el código del bot. Ya puedes activarlo desde la página o desde Discord."
          : "Cedula emitida y vinculada a tu cuenta de Discord.",
      );
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error al registrar la cedula.");
    } finally {
      setLoading(false);
    }
  };

  const registerCitizen = (event: FormEvent<HTMLFormElement>) =>
    createCharacter(event, 1);

  const registerSecondCharacter = (event: FormEvent<HTMLFormElement>, code: string) =>
    createCharacter(event, 2, code);

  const switchCharacter = async (characterSlot: 1 | 2) => {
    setLoading(true);
    try {
      const response = await fetch("/api/citizen", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ characterSlot }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo cambiar el personaje.");
      }
      setCitizen(data.citizen);
      setActiveCharacter(data.activeCharacter === 2 ? 2 : 1);
      setHasSecondCharacter(data.hasSecondCharacter === true);
      notify("success", `Ahora está activo el Personaje ${characterSlot}.`);
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo cambiar el personaje.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  /** Devuelve true si la operación salió bien (para limpiar el formulario). */
  const operateBank = async (
    action: BankAction,
    payload: { destinoNuip: string; monto: number; concepto: string },
  ) => {
    setLoading(true);
    try {
      const response = await fetch("/api/economy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: action, ...payload }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo completar la operacion.");
      }
      await refreshCitizen();
      notify("success", "Operacion bancaria registrada correctamente.");
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error en la operacion bancaria.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const payFine = async (recordId: string) => {
    setLoading(true);
    try {
      const response = await fetch("/api/citizen/fines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: recordId }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo pagar la multa.");
      }
      await refreshCitizen();
      notify("success", "Multa pagada. Tu saldo y expediente se actualizaron.");
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error al pagar la multa.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const payInvoice = async (invoiceId: string) => {
    setLoading(true);
    try {
      const response = await fetch("/api/economy/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "No se pudo pagar la factura.");
      await Promise.all([refreshCitizen(), refreshInvoices()]);
      notify("success", "Factura pagada. El permiso vehicular fue renovado por 15 días.");
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error al pagar la factura.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const purchaseVehicle = async (catalogId: string, color: string) => {
    const vehicle = getCatalogVehicle(catalogId);
    if (!vehicle) {
      notify("error", "El vehículo seleccionado ya no está disponible.");
      return false;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/citizen/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalogId, color }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "No se pudo comprar el vehículo.");
      await refreshCitizen();
      notify(
        "success",
        `${vehicle.name} comprado y registrado. Total: $${(vehicle.price + VEHICLE_REGISTRATION_FEE).toLocaleString("es-CO")} COP.`,
      );
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo comprar el vehículo.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const purchaseVehiclePermit = async (
    vehicleId: string,
    type: "SOAT" | "TECNOMECANICA",
  ) => {
    setLoading(true);
    try {
      const response = await fetch("/api/citizen/vehicles/permits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleId, tipo: type }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error ?? "No se pudo completar el trámite vehicular.");
      await refreshCitizen();
      notify(
        "success",
        `${type === "SOAT" ? "SOAT" : "Tecnomecánica"} comprada por $${VEHICLE_PERMIT_PRICE.toLocaleString("es-CO")} COP. Vigencia de ${VEHICLE_PERMIT_VALIDITY_DAYS} días.`,
      );
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "No se pudo completar el trámite vehicular.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  return {
    session,
    status,
    citizen,
    invoices,
    sanciones,
    activeCharacter,
    hasSecondCharacter,
    loading,
    message,
    refreshCitizen,
    form,
    notify,
    updateForm,
    generateNuip,
    registerCitizen,
    registerSecondCharacter,
    switchCharacter,
    operateBank,
    payFine,
    payInvoice,
    purchaseVehicle,
    purchaseVehiclePermit,
  };
}
