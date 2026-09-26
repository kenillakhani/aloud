import { BookOpen, Loader2, Mic, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { EmptyState, ErrorBox, Spinner } from "../components/ui";

export default function Phrases() {
  const { data, error, loading, reload } = useLoad(() => api.phrases());
  const { start, pending, error: startError } = useStartSession();
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Failed"} />;
  return (
    <div className="space-y-6 fade-up">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-ink">Phrasebook</h1>
          <p className="mt-1 text-ink-2">Expressions you've collected from feedback. Vocabulary sticks when you use it out loud — not when you read it.</p>
        </div>
        {data.length > 0 && (
          <button className="btn btn-primary" disabled={!!pending} onClick={() => start({ kind: "drill", drillType: "phrases" }, "phrases")}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-4" />} Practise using them
          </button>
        )}
      </header>
      {startError && <ErrorBox message={startError} />}
      {!data.length ? (
        <EmptyState icon={BookOpen} title="Your phrasebook is empty" body="After each session, save the expressions your coach suggests. Then run the phrasebook drill to make them yours." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.map((p) => (
            <div key={p.id} className="card flex items-start gap-3 p-4">
              <div className="flex-1">
                <div className="font-medium text-ink">“{p.phrase}”</div>
                <div className="mt-1 text-sm text-ink-2">{p.useWhen}</div>
                <div className="mt-2 text-xs text-muted">{p.practiced ? `Practised ${p.practiced}×` : "Not practised yet"}</div>
              </div>
              <button className="btn btn-ghost !p-2" title="Remove" onClick={() => api.deletePhrase(p.id).then(reload)}>
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
