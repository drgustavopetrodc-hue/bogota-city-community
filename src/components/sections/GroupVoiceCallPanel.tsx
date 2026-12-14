"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatSummary } from "@/lib/types";

type ParticipantStatus = "RINGING" | "JOINED" | "DECLINED" | "LEFT";

type GroupCallParticipant = {
  citizenId: string;
  name: string;
  status: ParticipantStatus;
};

type GroupCall = {
  id: string;
  groupId: string;
  groupName: string;
  creatorId: string;
  creatorName: string;
  participantStatus: ParticipantStatus;
  participants: GroupCallParticipant[];
};

type GroupSignal = {
  id: string;
  senderId: string;
  type: "OFFER" | "ANSWER" | "ICE";
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
};

const MAX_PARTICIPANTS = 6;

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la solicitud.");
  return data;
}

function sameCall(current: GroupCall | null, next: GroupCall | null) {
  if (!current || !next) return current === next;
  return current.id === next.id &&
    current.participantStatus === next.participantStatus &&
    current.participants.length === next.participants.length &&
    current.participants.every((participant, index) => {
      const nextParticipant = next.participants[index];
      return participant.citizenId === nextParticipant.citizenId &&
        participant.status === nextParticipant.status;
    });
}

export default function GroupVoiceCallPanel({
  conversation,
  citizenId,
}: {
  conversation: ChatSummary | null;
  citizenId: string;
}) {
  const [call, setCall] = useState<GroupCall | null>(null);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [mediaReady, setMediaReady] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [showParticipantPicker, setShowParticipantPicker] = useState(false);
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const peerConnections = useRef(new Map<string, RTCPeerConnection>());
  const pendingCandidates = useRef(new Map<string, RTCIceCandidateInit[]>());
  const seenSignalIds = useRef(new Set<string>());
  const offeredPeers = useRef(new Set<string>());
  const localStream = useRef<MediaStream | null>(null);
  const audioElements = useRef(new Map<string, HTMLAudioElement>());
  const lastHeartbeat = useRef(0);

  const closeMedia = useCallback(() => {
    peerConnections.current.forEach((connection) => connection.close());
    peerConnections.current.clear();
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    pendingCandidates.current.clear();
    seenSignalIds.current.clear();
    offeredPeers.current.clear();
    audioElements.current.clear();
    setRemoteStreams({});
    setMediaReady(false);
    setAudioPlaybackBlocked(false);
    setMuted(false);
  }, []);

  const sendSignal = useCallback(async (
    callId: string,
    recipientId: string,
    type: GroupSignal["type"],
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
  ) => {
    await readJson(await fetch(`/api/chat/group-calls/${encodeURIComponent(callId)}/signals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipientId, type, payload }),
    }));
  }, []);

  useEffect(() => {
    if (!citizenId) return;
    let active = true;
    const refreshCalls = async () => {
      try {
        const data = await readJson<{ calls: GroupCall[] }>(
          await fetch("/api/chat/group-calls", { cache: "no-store" }),
        );
        if (!active) return;
        const nextCall = data.calls[0] ?? null;
        setCall((current) => sameCall(current, nextCall) ? current : nextCall);
        if (
          nextCall?.creatorId === citizenId &&
          Date.now() - lastHeartbeat.current > 20_000
        ) {
          lastHeartbeat.current = Date.now();
          void fetch("/api/chat/group-calls", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ callId: nextCall.id, action: "heartbeat" }),
          }).then(readJson).catch((reason) => {
            if (active) setError(reason instanceof Error ? reason.message : "Se perdió la llamada grupal.");
          });
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudieron consultar las llamadas grupales.");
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
    if (call) return;
    closeMedia();
  }, [call?.id, closeMedia]);

  useEffect(() => () => closeMedia(), [closeMedia]);

  const joinedPeerIds = call?.participants
    .filter((participant) => participant.status === "JOINED" && participant.citizenId !== citizenId)
    .map((participant) => participant.citizenId)
    .sort() ?? [];
  const joinedPeerKey = joinedPeerIds.join("|");

  useEffect(() => {
    const stream = localStream.current;
    if (!call || call.participantStatus !== "JOINED" || !mediaReady || !stream) return;
    const activePeerIds = new Set(joinedPeerIds);

    peerConnections.current.forEach((connection, peerId) => {
      if (!activePeerIds.has(peerId)) {
        connection.close();
        peerConnections.current.delete(peerId);
        pendingCandidates.current.delete(peerId);
        offeredPeers.current.delete(peerId);
        setRemoteStreams((current) => {
          const next = { ...current };
          delete next[peerId];
          return next;
        });
      }
    });

    for (const peerId of joinedPeerIds) {
      if (peerConnections.current.has(peerId)) continue;
      const connection = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      peerConnections.current.set(peerId, connection);
      stream.getTracks().forEach((track) => connection.addTrack(track, stream));
      connection.ontrack = (event) => {
        setRemoteStreams((current) => ({
          ...current,
          [peerId]: event.streams[0] ?? new MediaStream([event.track]),
        }));
      };
      connection.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal(call.id, peerId, "ICE", event.candidate.toJSON()).catch((reason) => {
            setError(reason instanceof Error ? reason.message : "No se pudo enviar audio al grupo.");
          });
        }
      };
      connection.onconnectionstatechange = () => {
        if (connection.connectionState === "failed") {
          setError("No se pudo conectar con un integrante. Algunas redes requieren un servidor TURN.");
        }
      };

      if (citizenId.localeCompare(peerId) < 0 && !offeredPeers.current.has(peerId)) {
        offeredPeers.current.add(peerId);
        void connection.createOffer()
          .then((offer) => connection.setLocalDescription(offer))
          .then(() => {
            if (connection.localDescription) {
              return sendSignal(call.id, peerId, "OFFER", connection.localDescription.toJSON());
            }
          })
          .catch((reason) => setError(reason instanceof Error ? reason.message : "No se pudo iniciar el audio grupal."));
      }
    }
  }, [call?.id, call?.participantStatus, citizenId, joinedPeerKey, mediaReady, sendSignal]);

  useEffect(() => {
    if (!call || call.participantStatus !== "JOINED" || !mediaReady) return;
    let active = true;
    const pollSignals = async () => {
      try {
        const data = await readJson<{ signals: GroupSignal[] }>(
          await fetch(`/api/chat/group-calls/${encodeURIComponent(call.id)}/signals`, { cache: "no-store" }),
        );
        for (const signal of data.signals) {
          if (!active || seenSignalIds.current.has(signal.id)) continue;
          const connection = peerConnections.current.get(signal.senderId);
          if (!connection) continue;
          seenSignalIds.current.add(signal.id);
          if (signal.type === "OFFER") {
            await connection.setRemoteDescription(signal.payload as RTCSessionDescriptionInit);
            for (const candidate of pendingCandidates.current.get(signal.senderId) ?? []) {
              await connection.addIceCandidate(candidate);
            }
            pendingCandidates.current.delete(signal.senderId);
            const answer = await connection.createAnswer();
            await connection.setLocalDescription(answer);
            if (connection.localDescription) {
              await sendSignal(call.id, signal.senderId, "ANSWER", connection.localDescription.toJSON());
            }
          } else if (signal.type === "ANSWER") {
            await connection.setRemoteDescription(signal.payload as RTCSessionDescriptionInit);
            for (const candidate of pendingCandidates.current.get(signal.senderId) ?? []) {
              await connection.addIceCandidate(candidate);
            }
            pendingCandidates.current.delete(signal.senderId);
          } else {
            const candidate = signal.payload as RTCIceCandidateInit;
            if (connection.remoteDescription) await connection.addIceCandidate(candidate);
            else {
              const candidates = pendingCandidates.current.get(signal.senderId) ?? [];
              candidates.push(candidate);
              pendingCandidates.current.set(signal.senderId, candidates);
            }
          }
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "No se pudo intercambiar el audio grupal.");
      }
    };
    void pollSignals();
    const interval = window.setInterval(() => void pollSignals(), 1_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [call?.id, call?.participantStatus, mediaReady, sendSignal]);

  useEffect(() => {
    setSelectedParticipants([]);
    setShowParticipantPicker(false);
  }, [conversation?.id]);

  const groupConversation = conversation?.kind === "group" ? conversation : null;
  const groupMembers = groupConversation?.memberDetails ?? [];
  const inviteableMembers = groupMembers.filter((member) => member.id !== citizenId);
  const needsParticipantSelection = groupMembers.length > MAX_PARTICIPANTS;

  const captureMicrophone = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Este navegador no permite llamadas. Usa HTTPS y concede acceso al micrófono.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("El navegador no entregó una pista de micrófono.");
    }
    return stream;
  };

  const startCall = async () => {
    if (!groupConversation) return;
    const participantIds = needsParticipantSelection
      ? [citizenId, ...selectedParticipants]
      : groupMembers.map((member) => member.id);
    if (participantIds.length < 2) {
      setError("Selecciona al menos a una persona para llamar.");
      return;
    }
    setBusy(true);
    setError("");
    let stream: MediaStream | null = null;
    try {
      stream = await captureMicrophone();
      const data = await readJson<{ call: GroupCall }>(
        await fetch("/api/chat/group-calls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ groupId: groupConversation.id, participantIds }),
        }),
      );
      localStream.current = stream;
      setMediaReady(true);
      setCall(data.call);
      lastHeartbeat.current = Date.now();
      setShowParticipantPicker(false);
    } catch (reason) {
      stream?.getTracks().forEach((track) => track.stop());
      setError(reason instanceof Error ? reason.message : "No se pudo iniciar la llamada grupal.");
    } finally {
      setBusy(false);
    }
  };

  const updateCall = async (action: "answer" | "reject" | "leave" | "end") => {
    if (!call) return;
    setBusy(true);
    setError("");
    let stream: MediaStream | null = null;
    try {
      if (action === "answer") stream = await captureMicrophone();
      await readJson(await fetch("/api/chat/group-calls", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: call.id, action }),
      }));
      if (action === "answer" && stream) {
        localStream.current = stream;
        setMediaReady(true);
        setCall({
          ...call,
          participantStatus: "JOINED",
          participants: call.participants.map((participant) =>
            participant.citizenId === citizenId ? { ...participant, status: "JOINED" } : participant,
          ),
        });
      } else {
        closeMedia();
        setCall(null);
      }
    } catch (reason) {
      stream?.getTracks().forEach((track) => track.stop());
      setError(reason instanceof Error ? reason.message : "No se pudo actualizar la llamada grupal.");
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
    const results = await Promise.all(
      Array.from(audioElements.current.values()).map((audio) =>
        audio.play().then(() => true).catch(() => false),
      ),
    );
    if (results.every(Boolean)) {
      setAudioPlaybackBlocked(false);
      setError("");
    } else {
      setError("No se pudo activar el audio recibido. Revisa el volumen y la salida de sonido.");
    }
  };

  const toggleParticipant = (participantId: string) => {
    if (selectedParticipants.includes(participantId)) {
      setSelectedParticipants((current) => current.filter((id) => id !== participantId));
      return;
    }
    if (selectedParticipants.length >= MAX_PARTICIPANTS - 1) {
      setError(`Puedes invitar hasta ${MAX_PARTICIPANTS - 1} personas además de ti.`);
      return;
    }
    setError("");
    setSelectedParticipants((current) => [...current, participantId]);
  };

  const joinedCount = call?.participants.filter((participant) => participant.status === "JOINED").length ?? 0;
  const activeInAnotherGroup = call && groupConversation?.id !== call.groupId;

  return (
    <div className="space-y-2">
      {!call && groupConversation && (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (needsParticipantSelection) setShowParticipantPicker((open) => !open);
              else void startCall();
            }}
            className="rounded-full bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            Llamar al grupo
          </button>
          {showParticipantPicker && needsParticipantSelection && (
            <section className="max-w-xl space-y-3 rounded-xl border border-emerald-300/20 bg-emerald-950/30 p-3 text-white">
              <p className="text-xs text-emerald-100">
                Elige hasta {MAX_PARTICIPANTS - 1} personas además de ti (máximo {MAX_PARTICIPANTS} en la llamada).
              </p>
              <ul className="grid gap-1 sm:grid-cols-2">
                {inviteableMembers.map((member) => (
                  <li key={member.id}>
                    <label className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
                      <input
                        type="checkbox"
                        checked={selectedParticipants.includes(member.id)}
                        onChange={() => toggleParticipant(member.id)}
                        disabled={!selectedParticipants.includes(member.id) && selectedParticipants.length >= MAX_PARTICIPANTS - 1}
                      />
                      {member.name}
                    </label>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={busy || selectedParticipants.length === 0}
                onClick={() => void startCall()}
                className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Llamando…" : `Iniciar llamada (${selectedParticipants.length + 1})`}
              </button>
            </section>
          )}
        </div>
      )}
      {call && (
        <section className="rounded-xl border border-emerald-300/20 bg-emerald-950/50 p-3 text-white" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {call.participantStatus === "RINGING"
                  ? `Llamada entrante de ${call.creatorName} · ${call.groupName}`
                  : activeInAnotherGroup
                    ? `Llamada activa · ${call.groupName}`
                    : `Llamada grupal · ${call.groupName}`}
              </p>
              <p className="mt-1 text-[11px] text-emerald-100/70">
                {call.participantStatus === "RINGING"
                  ? "Llamada de voz · requiere conexión segura HTTPS"
                  : `${joinedCount} participante${joinedCount === 1 ? "" : "s"} en llamada · ${Object.keys(remoteStreams).length} audio conectado${Object.keys(remoteStreams).length === 1 ? "" : "s"}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {call.participantStatus === "RINGING" ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void updateCall("answer")} className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold disabled:opacity-50">
                    Unirse
                  </button>
                  <button type="button" disabled={busy} onClick={() => void updateCall("reject")} className="rounded-lg bg-red-500/80 px-3 py-2 text-xs font-semibold disabled:opacity-50">
                    Rechazar
                  </button>
                </>
              ) : (
                <>
                  {audioPlaybackBlocked && (
                    <button type="button" onClick={() => void enableRemoteAudio()} className="rounded-lg bg-blue-500/80 px-3 py-2 text-xs font-semibold">
                      Activar audio
                    </button>
                  )}
                  {call.participantStatus === "JOINED" && (
                    <button type="button" onClick={toggleMute} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold">
                      {muted ? "Activar micrófono" : "Silenciar"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void updateCall(call.creatorId === citizenId ? "end" : "leave")}
                    className="rounded-lg bg-red-500/80 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {call.creatorId === citizenId ? "Finalizar para todos" : "Salir"}
                  </button>
                </>
              )}
            </div>
          </div>
          {Object.entries(remoteStreams).map(([peerId, stream]) => (
            <RemoteAudio
              key={peerId}
              stream={stream}
              onBlocked={() => setAudioPlaybackBlocked(true)}
              attach={(audio) => {
                if (audio) audioElements.current.set(peerId, audio);
                else audioElements.current.delete(peerId);
              }}
            />
          ))}
        </section>
      )}
      {error && <p role="alert" className="text-xs text-red-200">{error}</p>}
    </div>
  );
}

function RemoteAudio({
  stream,
  onBlocked,
  attach,
}: {
  stream: MediaStream;
  onBlocked: () => void;
  attach: (audio: HTMLAudioElement | null) => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    audio.srcObject = stream;
    void audio.play().catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === "NotAllowedError") onBlocked();
    });
  }, [onBlocked, stream]);

  return <audio ref={(audio) => { ref.current = audio; attach(audio); }} autoPlay playsInline className="hidden" />;
}
