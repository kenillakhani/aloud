import type {
  AppConfig,
  CreateSessionRequest,
  Dashboard,
  ListenBack,
  Phrase,
  PlanView,
  Profile,
  ProgressData,
  Session,
  SessionSummary,
  Turn,
} from "../../../shared/types";
import type { ClientVoiceActivity } from "../../../shared/metrics";
import type { VoiceFrames } from "../../../shared/voice";
import type { BuildPrompt, LineItem, RepResult } from "../../../shared/plan";
import type { Workshop, WorkshopMode, WorkshopResult } from "../../../shared/sentences";
import type { AttemptSummary, LiveCoaching } from "../../../shared/conversation";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

const post = <T>(path: string, body?: unknown) => req<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  config: () => req<AppConfig>("/config"),
  profile: () => req<Profile>("/profile"),
  saveProfile: (p: Partial<Profile>) => req<Profile>("/profile", { method: "PUT", body: JSON.stringify(p) }),
  dashboard: () => req<Dashboard>("/dashboard"),
  progress: () => req<ProgressData>("/progress"),
  sessions: () => req<SessionSummary[]>("/sessions"),
  session: (id: string) => req<Session>(`/sessions/${id}`),
  createSession: (r: CreateSessionRequest) => post<Session>("/sessions", r),
  abandon: (id: string) => req<{ ok: true }>(`/sessions/${id}`, { method: "DELETE" }),
  complete: (id: string) => post<Session>(`/sessions/${id}/complete`),
  prewarm: (id: string) => post<{ ok: true }>(`/sessions/${id}/prewarm`).catch(() => undefined),
  retry: (id: string, turnIndex?: number) => post<Session>(`/sessions/${id}/retry`, { turnIndex }),
  rematch: (id: string, liveCoach?: boolean) => post<Session>(`/sessions/${id}/rematch`, { liveCoach }),
  setLiveCoach: (id: string, on: boolean) => post<Session>(`/sessions/${id}/live-coach`, { on }),
  coachTurn: (id: string, idx: number) => post<LiveCoaching>(`/sessions/${id}/turns/${idx}/coach`),
  retake: (id: string, idx: number, data: { audio?: Blob; keep?: boolean; text: string; vad?: ClientVoiceActivity; frames?: VoiceFrames }) => {
    const form = new FormData();
    if (data.audio && data.audio.size) form.append("audio", new File([data.audio], "retake.webm", { type: data.audio.type || "audio/webm" }));
    if (data.keep === false) form.append("keep", "0");
    form.append("text", data.text);
    if (data.vad) form.append("vad", JSON.stringify(data.vad));
    if (data.frames) form.append("frames", JSON.stringify(data.frames));
    return req<Turn>(`/sessions/${id}/turns/${idx}/retake`, { method: "POST", body: form });
  },
  gameTape: (id: string) => post<Session>(`/sessions/${id}/game-tape`),
  attempts: (id: string) => req<AttemptSummary[]>(`/sessions/${id}/attempts`),
  phrases: () => req<Phrase[]>("/phrases"),
  savePhrase: (phrase: string, useWhen: string, sessionId?: string) => post<{ ok: true }>("/phrases", { phrase, useWhen, sessionId }),
  deletePhrase: (id: number) => req<{ ok: true }>(`/phrases/${id}`, { method: "DELETE" }),
  reset: () => post<{ ok: true }>("/reset", { confirm: "RESET" }),

  audioUrl: (sessionId: string, idx: number) => `/api/sessions/${sessionId}/turns/${idx}/audio`,
  listenBack: () => req<ListenBack | null>("/listen-back"),
  markListened: (sessionId: string) => post<{ ok: true }>(`/sessions/${sessionId}/listened`),
  recordings: () => req<{ clips: number; bytes: number }>("/recordings"),

  workshops: () => req<Pick<Workshop, "id" | "question" | "takeaway" | "createdAt" | "completedAt">[]>("/workshops"),
  createWorkshop: (sessionId?: string, turnIdx?: number) => post<Workshop>("/workshops", { sessionId, turnIdx }),
  workshop: (id: string) => req<Workshop>(`/workshops/${id}`),
  workshopAttempt: (id: string, data: { mode: WorkshopMode; step: number; audio?: Blob; text: string }) => {
    const form = new FormData();
    form.append("mode", data.mode);
    form.append("step", String(data.step));
    if (data.audio && data.audio.size) form.append("audio", new File([data.audio], "attempt.webm", { type: data.audio.type || "audio/webm" }));
    form.append("text", data.text);
    return req<WorkshopResult>(`/workshops/${id}/attempt`, { method: "POST", body: form });
  },

  plan: () => req<PlanView>("/plan"),
  buildPlan: () => post<PlanView>("/plan"),
  selectTarget: (id: string) => post<PlanView>(`/plan/targets/${id}/select`),
  masterTarget: (id: string) => post<PlanView>(`/plan/targets/${id}/master`),
  planSession: (kind: "benchmark" | "retest" | "drill" | "conversation", targetId?: string) => post<Session>("/plan/session", { kind, targetId }),
  targetLines: (id: string, n: number) => req<LineItem[]>(`/plan/targets/${id}/lines?n=${n}`),
  targetPrompts: (id: string, n: number) => req<BuildPrompt[]>(`/plan/targets/${id}/prompts?n=${n}`),
  sessionLines: (sessionId: string) => req<LineItem[]>(`/sessions/${sessionId}/lines`),
  rep: (data: { targetId: string | null; kind: "shadow" | "fix" | "build"; item: LineItem | BuildPrompt; audio?: Blob; text: string; vad?: ClientVoiceActivity; frames?: VoiceFrames }) => {
    const form = new FormData();
    form.append("kind", data.kind);
    form.append("targetId", data.targetId ?? "");
    form.append("item", JSON.stringify(data.item));
    if (data.audio && data.audio.size) form.append("audio", new File([data.audio], "rep.webm", { type: data.audio.type || "audio/webm" }));
    form.append("text", data.text);
    if (data.vad) form.append("vad", JSON.stringify(data.vad));
    if (data.frames) form.append("frames", JSON.stringify(data.frames));
    return req<RepResult>("/reps", { method: "POST", body: form });
  },
  deleteRecordings: () => req<{ ok: true }>("/recordings", { method: "DELETE" }),

  submitTurn: (id: string, data: { audio?: Blob; keep?: boolean; text: string; vad?: ClientVoiceActivity; frames?: VoiceFrames; typed?: boolean; prepSeconds?: number }) => {
    const form = new FormData();
    if (data.audio && data.audio.size) form.append("audio", new File([data.audio], "turn.webm", { type: data.audio.type || "audio/webm" }));
    if (data.keep === false) form.append("keep", "0");
    form.append("text", data.text);
    if (data.vad) form.append("vad", JSON.stringify(data.vad));
    if (data.frames) form.append("frames", JSON.stringify(data.frames));
    if (data.typed) form.append("typed", "1");
    if (data.prepSeconds !== undefined) form.append("prepSeconds", String(data.prepSeconds));
    return req<Turn>(`/sessions/${id}/turns`, { method: "POST", body: form });
  },

  /** Streams the counterpart's reply. Calls onDelta for each text chunk. */
  async reply(id: string, onDelta: (text: string) => void): Promise<{ ended: boolean; turn: Turn | null }> {
    const res = await fetch(`/api/sessions/${id}/reply`, { method: "POST" });
    if (!res.ok || !res.body) throw new Error(`Reply failed (${res.status})`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let sep: number;
      while ((sep = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, sep);
        buf = buf.slice(sep + 2);
        const event = /^event: (.*)$/m.exec(chunk)?.[1];
        const data = chunk
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trimStart())
          .join("\n");
        if (!data) continue;
        const payload = JSON.parse(data);
        if (event === "delta") onDelta(payload.text);
        else if (event === "done") return payload;
        else if (event === "error") throw new Error(payload.error);
      }
    }
    throw new Error("Reply stream ended unexpectedly");
  },
};
