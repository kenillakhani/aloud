import { useState } from "react";
import { Link } from "react-router";
import { Check, Headphones, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { relativeDate } from "../lib/format";
import { AudioClip } from "./AudioClip";
import { Section } from "./ui";

/**
 * "Listen back": recordings from a session finished on an earlier day. A day
 * later you hear yourself the way other people do: the pace, the energy, the
 * hesitations, not what you meant to say.
 */
export function ListenBackCard() {
  const { data, reload } = useLoad(() => api.listenBack());
  const [played, setPlayed] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  if (!data) return null;

  const done = async () => {
    setSaving(true);
    try {
      await api.markListened(data.sessionId);
      setPlayed(new Set());
      await reload();
    } finally {
      setSaving(false);
    }
  };
  const allPlayed = data.clips.every((c) => played.has(c.idx));

  return (
    <Section
      eyebrow="Listen back"
      title="Hear yourself with fresh ears"
      action={<p className="max-w-[402px] text-ink-2">A day later you hear what others hear: pace, energy, hesitation. Listen once before you practise.</p>}
    >
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-start gap-4 border-b border-line px-5 py-5 md:px-6">
          <span className="icon-btn shrink-0">
            <Headphones className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{data.title}</div>
            <div className="mt-0.5 text-[12px] text-muted">
              {data.mode === "drill" ? "Drill" : "Conversation"} · {relativeDate(data.completedAt)}
              {data.score !== null && ` · scored ${data.score.toFixed(1)}`}
            </div>
          </div>
          <Link to={`/review/${data.sessionId}`} className="btn btn-ghost btn-sm">
            Full review
          </Link>
        </div>

        {data.listenFor && (
          <div className="border-b border-line bg-bg px-5 py-4 md:px-6">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Listen for
            </div>
            <p className="mt-1 font-medium text-ink">{data.listenFor.title}</p>
            <p className="mt-0.5 text-ink-2">The fix: {data.listenFor.fix}</p>
          </div>
        )}

        <div className="divide-y divide-line">
          {data.clips.map((clip) => (
            <div key={clip.idx} className="px-5 py-4 md:px-6">
              {clip.prompt && (
                <p className="text-[12px] text-muted">
                  <span className="font-semibold">They said:</span> “{clip.prompt.length > 160 ? `${clip.prompt.slice(0, 157)}…` : clip.prompt}”
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <AudioClip
                  className="w-full !bg-bg sm:w-auto sm:min-w-[320px] sm:flex-1"
                  src={api.audioUrl(data.sessionId, clip.idx)}
                  fallbackSeconds={clip.seconds}
                  onEnded={() => setPlayed((p) => new Set(p).add(clip.idx))}
                />
                {clip.flagged && <span className="rounded-[6px] bg-bad-soft px-2.5 py-1 text-[12px] text-bad">Coach flagged this one</span>}
                {played.has(clip.idx) && <Check className="size-4 text-good" aria-label="Played" />}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 md:px-6">
          <span className="text-[12px] text-muted">
            {data.remaining > 0 ? `${data.remaining} more session${data.remaining === 1 ? "" : "s"} waiting after this one.` : "This is the last one waiting."}
          </span>
          <button className={`btn btn-sm ${allPlayed ? "" : "btn-ghost"}`} onClick={done} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {data.remaining > 0 ? "Heard it, next" : "Heard it"}
          </button>
        </div>
      </div>
    </Section>
  );
}
