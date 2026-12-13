"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatSummary } from "@/lib/types";

type VoiceCall = {
  id: string;
  role: "caller" | "callee";
  peerName: string;
  status: "RINGING" | "ACTIVE";
};

type Signal = {
  id: string;
  senderId: string;
  type: "OFFER" | "ANSWER" | "ICE";
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
};

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

export default function VoiceCallPanel({
  conversation,
  citizenId,
}: {
  conversation: ChatSummary | null;
  citizenId: string;
}) {
  const [call, setCall] = useState<VoiceCall | null>(null);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState>("new");
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [peerReady, setPeerReady] = useState(false);
  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const lastHeartbeat = useRef(0);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const seenSignalIds = useRef(new Set<string>());
  const audioRef = useRef<HTMLAudioElement>(null);

  const closeMedia = useCallback(() => {
    peerConnection.current?.close();
    peerConnection.current = null;
    setPeerReady(false);
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    pendingCandidates.current = [];
    seenSignalIds.current.clear();
    setRemoteStream(null);
    setConnectionState("new");
    setAudioPlaybackBlocked(false);
    setMuted(false);
  }, []);

  const sendSignal = useCallback(async (
    callId: string,
    type: Signal["type"],
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
  ) => {
    await readJson(await fetch(`/api/chat/calls/${encodeURIComponent(callId)}/signals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, payload }),
    }));
  }, []);

  const createPeerConnection = useCallback(async (callId: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Este navegador no permite llamadas de voz. Usa HTTPS y concede acceso al micrófono.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("El navegador no entregó una pista de micrófono.");
    }
    localStream.current = stream;
    const connection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    peerConnection.current = connection;
    setPeerReady(true);
    setConnectionState(connection.connectionState);
    stream.getTracks().forEach((track) => connection.addTrack(track, stream));
    connection.ontrack = (event) => {
      setRemoteStream(event.streams[0] ?? new MediaStream([event.track]));
    };
    connection.onicecandidate = (event) => {
      if (event.candidate) {
        void sendSignal(callId, "ICE", event.candidate.toJSON()).catch((reason) => {
          setError(reason instanceof Error ? reason.message : "No se pudo conectar la llamada.");
        });
      }
    };
    connection.onconnectionstatechange = () => {
      setConnectionState(connection.connectionState);
      if (connection.connectionState === "failed") {
        setError("No se pudo conectar el audio. Algunas redes requieren un servidor TURN.");
      }
    };
    return connection;
  }, [sendSignal]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.srcObject = remoteStream;
    if (!remoteStream) {
      setAudioPlaybackBlocked(false);
      return;
    }
    void audio.play().then(() => {
      setAudioPlaybackBlocked(false);
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === "NotAllowedError") {
        setAudioPlaybackBlocked(true);
      } else if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError("No se pudo reproducir el audio recibido en este dispositivo.");
      }
    });
  }, [remoteStream]);

  useEffect(() => {
    if (!citizenId) return;
    let active = true;
    const refreshCalls = async () => {
      try {
        const data = await readJson<{ calls: (VoiceCall & { id: string })[] }>(
          await fetch("/api/chat/calls", { cache: "no-store" }),
        );
        if (active) {
          const activeCall = data.calls.find((item) => item.status === "ACTIVE");
          if (activeCall && Date.now() - lastHeartbeat.current > 20_000) {
            lastHeartbeat.current = Date.now();
            void fetch("/api/chat/calls", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ callId: activeCall.id, action: "heartbeat" }),
            }).then(readJson).catch((reason) => {
              if (active) setError(reason instanceof Error ? reason.message : "Se perdió la conexión de llamada.");
            });
          }
          setCall((current) => {
            const existing = current ? data.calls.find((item) => item.id === current.id) : null;
            const next = existing ?? data.calls[0] ?? null;
            if (
              current &&
              next &&
              current.id === next.id &&
              current.role === next.role &&
              current.peerName === next.peerName &&
              current.status === next.status
            ) return current;
            return next;
          });
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudieron consultar las llamadas.");
      }
    };
    void refreshCalls();
    const interval = window.setInterval(() => void refreshCalls(), 2_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [citizenId]);

  useEffect(() => {
    if (call || !peerConnection.current) return;
    closeMedia();
  }, [call, closeMedia]);

  useEffect(() => {
    const callId = call?.id;
    const role = call?.role;
    if (!callId || !peerReady || !peerConnection.current) return;
    let active = true;
    const pollSignals = async () => {
      try {
        const data = await readJson<{ signals: Signal[] }>(
          await fetch(`/api/chat/calls/${encodeURIComponent(callId)}/signals`, { cache: "no-store" }),
        );
        for (const signal of data.signals) {
          if (!active || signal.senderId === citizenId || seenSignalIds.current.has(signal.id)) continue;
          seenSignalIds.current.add(signal.id);
          const connection = peerConnection.current;
          if (!connection) return;
          if (signal.type === "OFFER" && role === "callee") {
            await connection.setRemoteDescription(signal.payload as RTCSessionDescriptionInit);
            for (const candidate of pendingCandidates.current.splice(0)) {
              await connection.addIceCandidate(candidate);
            }
            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            if (connection.localDescription) {
              await sendSignal(callId, "ANSWER", connection.localDescription.toJSON());
            }
          } else if (signal.type === "ANSWER" && role === "caller") {
            await connection.setRemoteDescription(signal.payload as RTCSessionDescriptionInit);
            for (const candidate of pendingCandidates.current.splice(0)) {
              await connection.addIceCandidate(candidate);
            }
          } else if (signal.type === "ICE") {
            const candidate = signal.payload as RTCIceCandidateInit;
            if (connection.remoteDescription) await connection.addIceCandidate(candidate);
            else pendingCandidates.current.push(candidate);
          }
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudo intercambiar la señal de voz.");
      }
    };
    void pollSignals();
    const interval = window.setInterval(() => void pollSignals(), 1_200);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [call?.id, call?.role, citizenId, peerReady, sendSignal]);

  useEffect(() => () => closeMedia(), [closeMedia]);

  const startCall = async () => {
    if (!conversation || conversation.kind !== "direct") return;
    setBusy(true);
    setError("");
    let createdCallId: string | null = null;
    try {
      const data = await readJson<{ call: { id: string; status: "RINGING" } }>(
        await fetch("/api/chat/calls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId: conversation.id }),
        }),
      );
      createdCallId = data.call.id;
      setCall({
        id: data.call.id,
        role: "caller",
        peerName: conversation.name,
        status: "RINGING",
      });
      const connection = await createPeerConnection(data.call.id);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      if (connection.localDescription) {
        await sendSignal(data.call.id, "OFFER", connection.localDescription.toJSON());
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo iniciar la llamada.";
      setError(message);
      if (createdCallId) {
        await fetch("/api/chat/calls", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callId: createdCallId, action: "end" }),
        }).then((response) => readJson(response)).catch((cleanupError) => {
          console.error("No se pudo cerrar la llamada fallida:", cleanupError);
        });
      }
      closeMedia();
      setCall(null);
    } finally {
      setBusy(false);
    }
  };

  const updateCall = async (action: "answer" | "reject" | "end") => {
    if (!call) return;
    setBusy(true);
    setError("");
    try {
      if (action === "answer") {
        await createPeerConnection(call.id);
      }
      await readJson(await fetch("/api/chat/calls", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: call.id, action }),
      }));
      if (action === "answer") {
        setCall({ ...call, status: "ACTIVE" });
      } else {
        closeMedia();
        setCall(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo actualizar la llamada.");
      if (action === "answer") {
        await fetch("/api/chat/calls", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callId: call.id, action: "end" }),
        }).then((response) => readJson(response)).catch((cleanupError) => {
          console.error("No se pudo cerrar la llamada sin micrófono:", cleanupError);
        });
        closeMedia();
        setCall(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    localStream.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
  };

  const enableRemoteAudio = async () => {
    try {
      await audioRef.current?.play();
      setAudioPlaybackBlocked(false);
    } catch {
      setError("Chrome no pudo activar el audio. Revisa el volumen y la salida de sonido del teléfono.");
    }
  };

  const hasRemoteAudioTrack = Boolean(
    remoteStream?.getAudioTracks().some((track) => track.readyState === "live"),
  );

  return (
    <div className="space-y-2">
      {!call && conversation?.kind === "direct" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void startCall()}
          className="rounded-full bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          Llamar
        </button>
      )}
      {call && (
        <section className="rounded-xl border border-emerald-300/20 bg-emerald-950/50 p-3 text-white" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">
                {call.role === "callee" && call.status === "RINGING"
                  ? `Llamada entrante de ${call.peerName}`
                  : call.status !== "ACTIVE"
                    ? `Llamando a ${call.peerName}…`
                    : connectionState === "connected"
                      ? `Audio conectado con ${call.peerName}`
                      : connectionState === "failed" || connectionState === "disconnected"
                        ? `Sin conexión de audio con ${call.peerName}`
                        : `Conectando audio con ${call.peerName}…`}
              </p>
              <p className="mt-1 text-[11px] text-emerald-100/70">
                {call.status === "ACTIVE"
                  ? `Micrófono ${muted ? "silenciado" : localStream.current?.getAudioTracks().some((track) => track.enabled) ? "activo" : "inactivo"}${hasRemoteAudioTrack ? " · pista remota recibida" : ""}`
                  : "Llamada de voz · requiere conexión segura HTTPS"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {call.role === "callee" && call.status === "RINGING" ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void updateCall("answer")} className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold disabled:opacity-50">Contestar</button>
                  <button type="button" disabled={busy} onClick={() => void updateCall("reject")} className="rounded-lg bg-red-500/80 px-3 py-2 text-xs font-semibold disabled:opacity-50">Rechazar</button>
                </>
              ) : (
                <>
                  {audioPlaybackBlocked && (
                    <button type="button" onClick={() => void enableRemoteAudio()} className="rounded-lg bg-blue-500/80 px-3 py-2 text-xs font-semibold">
                      Activar audio
                    </button>
                  )}
                  {call.status === "ACTIVE" && (
                    <button type="button" onClick={toggleMute} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold">
                      {muted ? "Activar micrófono" : "Silenciar"}
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void updateCall("end")} className="rounded-lg bg-red-500/80 px-3 py-2 text-xs font-semibold disabled:opacity-50">
                    {call.role === "caller" && call.status === "RINGING" ? "Cancelar" : "Finalizar"}
                  </button>
                </>
              )}
            </div>
          </div>
          <audio ref={audioRef} autoPlay playsInline className="hidden" />
        </section>
      )}
      {error && <p role="alert" className="text-xs text-red-200">{error}</p>}
    </div>
  );
}
