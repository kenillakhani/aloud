import { Link } from "react-router";
import { History as HistoryIcon } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { relativeDate, scoreTone } from "../lib/format";
import { EmptyState, ErrorBox, LevelBadge, Spinner } from "../components/ui";

export default function HistoryPage() {
  const { data, error, loading } = useLoad(() => api.sessions());
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Failed"} />;
  return (
    <div className="space-y-6 fade-up">
      <h1 className="font-display text-3xl text-ink">History</h1>
      {!data.length ? (
        <EmptyState icon={HistoryIcon} title="No sessions yet" body="Every conversation, drill and retry you do will be listed here." />
      ) : (
        <div className="card divide-y divide-line">
          {data.map((s) => (
            <Link key={s.id} to={s.status === "active" ? `/session/${s.id}` : `/review/${s.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-surface-2">
              <span className={`w-10 text-right text-lg font-semibold tabular-nums ${{ good: "text-good", warn: "text-warn", bad: "text-bad", none: "text-muted" }[scoreTone(s.overallScore)]}`}>
                {s.overallScore?.toFixed(1) ?? "–"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-ink">
                    {s.mode === "retry" && <span className="text-muted">Retry · </span>}
                    {s.title}
                  </span>
                  <LevelBadge level={s.difficulty} compact />
                  {s.status === "active" && <span className="text-xs text-warn">in progress</span>}
                </div>
                {s.headline && <div className="truncate text-sm text-ink-2">{s.headline}</div>}
              </div>
              <span className="shrink-0 text-xs text-muted">{relativeDate(s.createdAt)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
