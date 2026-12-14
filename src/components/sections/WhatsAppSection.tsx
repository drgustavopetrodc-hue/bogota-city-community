"use client";

import { signIn } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "next-auth";
import type { ChatMessage, ChatSummary, Citizen, Tab } from "@/lib/types";
import { WhatsAppIcon } from "../icons";
import VoiceCallPanel from "./VoiceCallPanel";
import GroupVoiceCallPanel from "./GroupVoiceCallPanel";

type Props = {
  session: Session | null;
  citizen: Citizen | null;
  onTab: (tab: Tab) => void;
};

function displayPhone(phone: string | null | undefined) {
  if (!phone) return "Número no disponible";
  return `+57 ${phone.slice(0, 3)} ${phone.slice(3, 6)} ${phone.slice(6)}`;
}

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

function decodeApplicationServerKey(value: string) {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = window.atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

export default function WhatsAppSection({ session, citizen, onTab }: Props) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [conversations, setConversations] = useState<ChatSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [myCitizenId, setMyCitizenId] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupNumbers, setGroupNumbers] = useState("");
  const [pushStatus, setPushStatus] = useState<"loading" | "enabled" | "disabled" | "unavailable">("loading");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState("");
  const [showComposeTools, setShowComposeTools] = useState(false);
  const messagesListRef = useRef<HTMLOListElement>(null);
  const messageInputRef = useRef<HTMLInputElement>(null);
  const shouldScrollToBottom = useRef(true);

  const loadConversations = useCallback(async () => {
    const data = await readJson<{
      citizenId: string;
      conversations: ChatSummary[];
    }>(await fetch("/api/chat", { cache: "no-store" }));
    setMyCitizenId(data.citizenId);
    setConversations(data.conversations);
    setSelectedId((current) =>
      current && data.conversations.some((item) => item.id === current)
        ? current
        : data.conversations[0]?.id ?? null,
    );
  }, []);

  const loadMessages = useCallback(async (conversationId: string, kind: ChatSummary["kind"]) => {
    const data = await readJson<{ messages: ChatMessage[] }>(
      await fetch(`/api/chat/messages?conversationId=${encodeURIComponent(conversationId)}&kind=${kind}`, {
        cache: "no-store",
      }),
    );
    const list = messagesListRef.current;
    const nearBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 100;
    const scroll = shouldScrollToBottom.current || nearBottom;
    setMessages(data.messages);
    shouldScrollToBottom.current = false;
    if (scroll) {
      window.requestAnimationFrame(() => {
        const currentList = messagesListRef.current;
        if (currentList) currentList.scrollTop = currentList.scrollHeight;
      });
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    let active = true;
    const refresh = async () => {
      try {
        await loadConversations();
        if (active) setError("");
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudieron cargar los chats.");
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 8_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [session, loadConversations]);

  useEffect(() => {
    shouldScrollToBottom.current = true;
    setShowComposeTools(false);
    setMessages([]);
    setDraft("");
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    const frame = window.requestAnimationFrame(() => {
      messageInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    let active = true;
    const selected = conversations.find((item) => item.id === selectedId);
    const refresh = async () => {
      try {
        await loadMessages(selectedId, selected?.kind ?? "direct");
        if (active) setError("");
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudieron cargar los mensajes.");
      }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 3_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [selectedId, conversations, loadMessages]);

  useEffect(() => {
    if (!session) return;
    if (
      !window.isSecureContext ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setPushStatus("unavailable");
      return;
    }

    let active = true;
    const initializePush = async () => {
      try {
        const config = await readJson<{ publicKey: string | null }>(
          await fetch("/api/chat/push", { cache: "no-store" }),
        );
        if (!config.publicKey) {
          if (active) setPushStatus("unavailable");
          return;
        }
        const registration = await navigator.serviceWorker.register("/sw.js");
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await readJson(await fetch("/api/chat/push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ subscription: subscription.toJSON() }),
          }));
        }
        if (active) setPushStatus(subscription ? "enabled" : "disabled");
      } catch (reason) {
        if (active) {
          setPushStatus("unavailable");
          setPushError(reason instanceof Error ? reason.message : "No se pudieron preparar las notificaciones.");
        }
      }
    };
    void initializePush();
    return () => {
      active = false;
    };
  }, [session]);

  const startConversation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await readJson<{ conversation: ChatSummary }>(
        await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phoneNumber }),
        }),
      );
      await loadConversations();
      setSelectedId(data.conversation.id);
      setPhoneNumber("");
      setShowComposeTools(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo iniciar el chat.");
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId || !draft.trim()) return;
    const selectedKind = conversations.find((item) => item.id === selectedId)?.kind ?? "direct";
    setBusy(true);
    setError("");
    try {
      await readJson<{ message: ChatMessage }>(
        await fetch("/api/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId: selectedId, kind: selectedKind, body: draft }),
        }),
      );
      setDraft("");
      await Promise.all([loadMessages(selectedId, selectedKind), loadConversations()]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo enviar el mensaje.");
    } finally {
      setBusy(false);
    }
  };

  const createGroup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const phoneNumbers = groupNumbers.split(/[\n,;]+/).map((value) => value.trim()).filter(Boolean);
      const data = await readJson<{ conversation: ChatSummary }>(
        await fetch("/api/chat/groups", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: groupName, phoneNumbers }),
        }),
      );
      await loadConversations();
      setSelectedId(data.conversation.id);
      setGroupName("");
      setGroupNumbers("");
      setShowComposeTools(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear el grupo.");
    } finally {
      setBusy(false);
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    setPushError("");
    try {
      const config = await readJson<{ publicKey: string | null }>(
        await fetch("/api/chat/push", { cache: "no-store" }),
      );
      if (!config.publicKey) throw new Error("Las notificaciones no están configuradas en el servidor.");
      const registration = await navigator.serviceWorker.register("/sw.js");
      const current = await registration.pushManager.getSubscription();
      if (current) {
        await readJson(await fetch("/api/chat/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: current.endpoint }),
        }));
        await current.unsubscribe();
        setPushStatus("disabled");
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Activa el permiso de notificaciones en tu navegador.");
        const applicationServerKey = decodeApplicationServerKey(config.publicKey);
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        await readJson(await fetch("/api/chat/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        }));
        setPushStatus("enabled");
      }
    } catch (reason) {
      setPushError(reason instanceof Error ? reason.message : "No se pudo cambiar la configuración de notificaciones.");
    } finally {
      setPushBusy(false);
    }
  };

  if (!session) {
    return (
      <section className="glass mx-auto max-w-xl space-y-4 p-8 text-center">
        <WhatsAppIcon className="mx-auto h-12 w-12 text-emerald-400" />
        <h1 className="font-display text-2xl font-semibold text-white">WhatsApp</h1>
        <p className="text-sm text-slate-400">Inicia sesión con Discord para conversar con otros ciudadanos del servidor.</p>
        <button type="button" onClick={() => signIn("discord")} className="btn-primary">Conectar Discord</button>
      </section>
    );
  }

  if (!citizen) {
    return (
      <section className="glass mx-auto max-w-xl space-y-4 p-8 text-center">
        <WhatsAppIcon className="mx-auto h-12 w-12 text-emerald-400" />
        <h1 className="font-display text-2xl font-semibold text-white">Activa tu línea ciudadana</h1>
        <p className="text-sm text-slate-400">Registra la cédula de tu personaje para recibir un número y usar WhatsApp.</p>
        <button type="button" onClick={() => onTab("cedula")} className="btn-primary">Abrir Registraduría</button>
      </section>
    );
  }

  const selected = conversations.find((item) => item.id === selectedId);

  return (
    <section className="stagger space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-[#075e54] p-4">
        <div className="flex items-center gap-3">
          <WhatsAppIcon className="h-9 w-9 text-white" />
          <div>
            <h1 className="font-display text-xl font-semibold text-white">WhatsApp</h1>
            <p className="text-xs text-emerald-100">Mensajes privados de Bogota City</p>
          </div>
        </div>
        <p className="rounded-full bg-black/15 px-3 py-2 font-mono text-sm text-white">
          Tu número: {displayPhone(citizen.phoneNumber)}
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-white">Notificaciones en este dispositivo</p>
          <p className="mt-1 text-xs text-slate-400">
            {pushStatus === "enabled"
              ? "Recibirás avisos privados sin mostrar el contenido del mensaje."
              : pushStatus === "disabled"
                ? "Activa los avisos para mensajes, grupos y llamadas."
                : "Las notificaciones requieren HTTPS, permiso y configuración VAPID."}
          </p>
        </div>
        {pushStatus !== "unavailable" && (
          <button type="button" disabled={pushBusy || pushStatus === "loading"} onClick={() => void togglePush()} className="btn-ghost !px-3 !py-2">
            {pushBusy ? "Guardando…" : pushStatus === "enabled" ? "Desactivar" : "Activar"}
          </button>
        )}
        {pushError && <p role="alert" className="w-full text-xs text-red-200">{pushError}</p>}
      </div>

      <VoiceCallPanel conversation={selected ?? null} citizenId={myCitizenId} />
      <GroupVoiceCallPanel conversation={selected ?? null} citizenId={myCitizenId} />

      <div className="whatsapp-chat-layout grid overflow-hidden rounded-2xl border border-white/10 bg-[#0b141a] lg:grid-cols-[minmax(230px,0.38fr)_minmax(0,1fr)]">
        <aside className="whatsapp-contacts-pane flex min-h-0 flex-col border-b border-white/10 lg:border-b-0 lg:border-r">
          <div className="whatsapp-contacts-heading flex items-center justify-between border-b border-white/10 px-3 py-3">
            <span className="text-sm font-semibold text-white">Contactos</span>
            <button
              type="button"
              onClick={() => setShowComposeTools((open) => !open)}
              className="whatsapp-compose-toggle rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-100"
              aria-expanded={showComposeTools}
            >
              {showComposeTools ? "Cerrar" : "Nuevo"}
            </button>
          </div>
          <div className={`whatsapp-compose-tools ${showComposeTools ? "is-open" : ""}`}>
            <form onSubmit={(event) => void startConversation(event)} className="space-y-2 border-b border-white/10 p-4">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="whatsapp-number">Nuevo chat · número</label>
              <div className="flex gap-2">
                <input
                  id="whatsapp-number"
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(event) => setPhoneNumber(event.target.value)}
                  placeholder="300 000 0000"
                  className="input min-w-0 flex-1 !bg-black/20"
                />
                <button type="submit" disabled={busy} className="btn-primary !px-3" aria-label="Iniciar chat">+</button>
              </div>
            </form>
            <form onSubmit={(event) => void createGroup(event)} className="space-y-2 border-b border-white/10 p-4">
              <label className="block text-xs font-semibold text-slate-300" htmlFor="whatsapp-group-name">Crear grupo</label>
              <input
                id="whatsapp-group-name"
                required
                maxLength={50}
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="Nombre del grupo"
                className="input !mt-0 !bg-black/20"
              />
              <textarea
                required
                value={groupNumbers}
                onChange={(event) => setGroupNumbers(event.target.value)}
                placeholder="Números de 2 participantes, separados por coma o salto de línea"
                aria-label="Números de los participantes del grupo"
                className="input min-h-16 resize-y !bg-black/20"
              />
              <button type="submit" disabled={busy} className="btn-ghost w-full !py-2">Crear grupo</button>
            </form>
          </div>
          <div className="whatsapp-contact-list min-h-0 flex-1 overflow-y-auto">
            {conversations.length ? conversations.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left hover:bg-white/5 ${selectedId === item.id ? "bg-white/10" : ""}`}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#075e54] font-semibold text-white">
                  {item.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-white">{item.name}</span>
                  <span className="block truncate text-[11px] text-slate-400">
                    {item.lastMessage?.body ?? (item.kind === "group" ? `${item.members?.length ?? 0} participantes` : displayPhone(item.phoneNumber))}
                  </span>
                </span>
              </button>
            )) : (
              <p className="px-4 py-8 text-center text-xs text-slate-500">Aún no tienes conversaciones. Inicia un chat con el número de otro ciudadano.</p>
            )}
          </div>
        </aside>

        <div className="whatsapp-conversation-pane flex min-h-[360px] min-w-0 flex-col">
          {selected ? (
            <>
              <div className="flex items-center gap-3 border-b border-white/10 bg-[#202c33] px-4 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#075e54] font-semibold text-white">
                  {selected.name.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">{selected.name}</p>
                  <p className="text-[11px] text-slate-400">
                    {selected.kind === "group"
                      ? `${selected.members?.length ?? 0} participantes`
                      : displayPhone(selected.phoneNumber)}
                  </p>
                </div>
              </div>
              <ol ref={messagesListRef} className="flex-1 space-y-2 overflow-y-auto bg-[radial-gradient(circle_at_top,#17252b,#0b141a_60%)] p-4">
                {messages.map((message) => {
                  const mine = message.senderId === myCitizenId;
                  return (
                    <li key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <article className={`max-w-[85%] rounded-xl px-3 py-2 ${mine ? "bg-[#005c4b]" : "bg-[#202c33]"}`}>
                        {!mine && <p className="mb-1 text-[10px] font-semibold text-emerald-300">{message.senderName}</p>}
                        <p className="whitespace-pre-wrap break-words text-sm text-white">{message.body}</p>
                        <time className="mt-1 block text-right text-[9px] text-slate-300">
                          {new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit" }).format(new Date(message.createdAt))}
                        </time>
                      </article>
                    </li>
                  );
                })}
                {!messages.length && <li className="py-8 text-center text-xs text-slate-500">Envía el primer mensaje.</li>}
              </ol>
              <form onSubmit={(event) => void sendMessage(event)} className="flex gap-2 border-t border-white/10 bg-[#202c33] p-3">
                <input
                  ref={messageInputRef}
                  required
                  maxLength={2000}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Escribe un mensaje"
                  aria-label="Escribe un mensaje"
                  className="input min-w-0 flex-1 !rounded-full !bg-[#2a3942]"
                />
                <button type="submit" disabled={busy || !draft.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#00a884] text-xl font-bold text-white disabled:opacity-50" aria-label="Enviar mensaje">➤</button>
              </form>
            </>
          ) : (
            <div className="m-auto max-w-sm p-8 text-center">
              <WhatsAppIcon className="mx-auto h-14 w-14 text-emerald-500/80" />
              <p className="mt-4 font-display text-xl text-white">WhatsApp de Bogota City</p>
              <p className="mt-2 text-sm text-slate-400">Elige una conversación o escribe el número de un ciudadano para empezar.</p>
            </div>
          )}
        </div>
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      <p className="text-center text-[11px] text-slate-500">Los mensajes solo son visibles para los participantes de cada conversación.</p>
    </section>
  );
}
