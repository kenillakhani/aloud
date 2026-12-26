import type { ReactNode } from "react";
import type { Turn } from "../../../shared/types";
import { api } from "../lib/api";
import { AudioClip } from "./AudioClip";

const FILLER_RE = /\b(u+m+|u+h+|uhm|erm|er|ah+|hmm+|you know|i mean|basically|literally)\b|(?<=,\s?)like(?=,)/gi;
const HEDGE_RE = /\b(i think|i guess|i feel like|i'm not sure|maybe|probably|kind of|sort of|a little bit|hopefully|i suppose|sorry)\b/gi;

function markPattern(text: string, re: RegExp, cls: string, keyPrefix: string, inner?: (s: string, k: string) => ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index!;
    if (start > last) out.push(inner ? inner(text.slice(last, start), `${keyPrefix}-t${i}`) : text.slice(last, start));
    out.push(
      <span key={`${keyPrefix}-m${i}`} className={cls}>
        {m[0]}
      </span>,
    );
    last = start + m[0].length;
    i++;
  }
  if (last < text.length) out.push(inner ? inner(text.slice(last), `${keyPrefix}-end`) : text.slice(last));
  return out;
}

function markDelivery(text: string, key: string): ReactNode {
  return <span key={key}>{markPattern(text, FILLER_RE, "mark-filler", `${key}f`, (s, k) => <span key={k}>{markPattern(s, HEDGE_RE, "mark-hedge", `${k}h`)}</span>)}</span>;
}

/** Highlights fillers, hedges and (numbered) evidence quotes cited by the coach. */
export function HighlightedText({ text, evidence = [] }: { text: string; evidence?: { quote: string; n: number }[] }) {
  const lower = text.toLowerCase();
  const ranges = evidence
    .map((e) => {
      const q = e.quote.replace(/^["“]|["”]$/g, "").trim().toLowerCase();
      const at = q.length > 3 ? lower.indexOf(q) : -1;
      return at >= 0 ? { start: at, end: at + q.length, n: e.n } : null;
    })
    .filter((r): r is { start: number; end: number; n: number } => !!r)
    .sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start < pos) continue;
    if (r.start > pos) parts.push(markDelivery(text.slice(pos, r.start), `p${pos}`));
    parts.push(
      <span key={`e${r.start}`} className="mark-evidence">
        <sup className="mr-0.5 font-semibold text-bad">{r.n}</sup>
        {markDelivery(text.slice(r.start, r.end), `ei${r.start}`)}
      </span>,
    );
    pos = r.end;
  }
  if (pos < text.length) parts.push(markDelivery(text.slice(pos), `p${pos}`));
  return <>{parts}</>;
}

export function TranscriptView({
  turns,
  counterpartName,
  sessionId,
  evidence = [],
  highlight = true,
}: {
  turns: Turn[];
  counterpartName: string;
  /** Pass it to show playback for the turns that have a recording. */
  sessionId?: string;
  evidence?: { quote: string; n: number; turn: number }[];
  highlight?: boolean;
}) {
  return (
    <div className="space-y-3">
      {turns.map((t) => (
        <div key={t.idx} className={`flex ${t.role === "user" ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[85%] rounded-[20px] px-5 py-3 text-[15px] leading-[1.55] ${t.role === "user" ? "bg-panel text-ink rounded-br-[6px]" : "bg-bg text-ink rounded-bl-[6px]"}`}>
            <div className="mb-1 text-[12px] font-semibold text-ink">
              {t.role === "user" ? "You" : counterpartName}
              {t.role === "user" && t.metrics && (
                <span className="ml-2 font-normal text-muted tabular-nums">
                  {t.metrics.speakingSeconds}s{t.metrics.wpm ? ` · ${t.metrics.wpm} wpm` : ""}
                  {t.metrics.fillerCount ? ` · ${t.metrics.fillerCount} fillers` : ""}
                  {t.metrics.latencySeconds !== null ? ` · started after ${t.metrics.latencySeconds}s` : ""}
                  {t.metrics.prepSeconds != null ? ` · prepared ${t.metrics.prepSeconds}s` : ""}
                </span>
              )}
            </div>
            {t.role === "user" && t.coaching?.original && (
              <p className="mb-2 text-[12px] text-muted">
                <span className="font-semibold">First try, before the coach:</span> <span className="line-through decoration-bad/50">{t.coaching.original}</span>
              </p>
            )}
            {t.role === "user" && highlight ? <HighlightedText text={t.text} evidence={evidence.filter((e) => e.turn === t.idx)} /> : t.text}
            {sessionId && t.role === "user" && t.audio && (
              <AudioClip className="mt-3 max-w-[340px]" src={api.audioUrl(sessionId, t.idx)} fallbackSeconds={t.metrics?.speakingSeconds} />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
