"use client";

import { useSession } from "next-auth/react";
import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import { createNuip, getExpeditionDate, initialForm, readResponse } from "@/lib/format";
import type { BankAction, Citizen, CitizenForm, Message, SanctionEntry } from "@/lib/types";

/**
 * Toda la lógica de datos del portal: sesión, registro de cédula,
 * operaciones bancarias y avisos (toast). Los componentes solo pintan.
 */
export function useCitizen() {
  const { data: session, status } = useSession();
  const [citizen, setCitizen] = useState<Citizen | null>(null);
  const [sanciones, setSanciones] = useState<SanctionEntry[]>([]);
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

  useEffect(() => {
    if (status !== "authenticated") {
      setCitizen(null);
      setSanciones([]);
      return;
    }

    let active = true;
    fetch("/api/citizen")
      .then(async (response) => {
        const data = await readResponse(response);
        if (!response.ok) throw new Error(data.error ?? "No se pudo cargar tu registro.");
        if (active) setCitizen(data.citizen ?? null);
        if (active) setSanciones(data.sanciones ?? []);
      })
      .catch((error: unknown) => {
        if (active) {
          notify(
            "error",
            error instanceof Error ? error.message : "No se pudo cargar tu registro.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [status, notify]);

  const updateForm = (field: keyof CitizenForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const generateNuip = () => {
    setForm((current) => ({ ...current, nuip: createNuip() }));
  };

  const registerCitizen = async (event: FormEvent<HTMLFormElement>) => {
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
        body: JSON.stringify(registration),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo registrar la cedula.");
      }
      setCitizen(data.citizen);
      notify("success", "Cedula emitida y vinculada a tu cuenta de Discord.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error al registrar la cedula.");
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
      setCitizen(data.citizen);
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
      setCitizen(data.citizen);
      notify("success", "Multa pagada. Tu saldo y expediente se actualizaron.");
      return true;
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error al pagar la multa.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  return {
    session,
    status,
    citizen,
    sanciones,
    loading,
    message,
    form,
    notify,
    updateForm,
    generateNuip,
    registerCitizen,
    operateBank,
    payFine,
  };
}
