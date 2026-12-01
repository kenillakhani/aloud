import { Link } from "react-router";
import { History as HistoryIcon } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { relativeDate, scoreTone } from "../lib/format";
import { EmptyState, ErrorBox, LevelBadge, PageTitle, Spinner } from "../components/ui";

export default function HistoryPage() {
  const { data, error, loading } = useLoad(() => api.sessions());
  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Failed"} />;
  return (
    <div className="fade-up space-y-8">
      <PageTitle title="History" sub="Every conversation, drill and retry — open any of them to revise the feedback." />
      {!data.length ? (
        <EmptyState icon={HistoryIcon} title="No sessions yet" body="Every conversation, drill and retry you do will be listed here." />
      ) : (
        <div className="card divide-y divide-line overflow-hidden">
          {data.map((s) => (
            <Link key={s.id} to={s.status === "active" ? `/session/${s.id}` : `/review/${s.id}`} className="flex items-center gap-5 px-5 py-4 transition-colors duration-300 hover:bg-bg md:px-6">
              <span className={`w-12 font-display text-[24px] font-semibold tracking-[-0.4px] tabular-nums ${{ good: "text-good", warn: "text-ink", bad: "text-bad", none: "text-muted" }[scoreTone(s.overallScore)]}`}>
                {s.overallScore?.toFixed(1) ?? "–"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">
                    {s.mode === "retry" && <span className="text-muted">Retry · </span>}
                    {s.title}
                    {s.attempt > 1 && <span className="text-muted"> · attempt {s.attempt}</span>}
                  </span>
                  <LevelBadge level={s.difficulty} compact />
                  {s.status === "active" && <span className="rounded-[6px] bg-ink px-2 py-0.5 text-[12px] text-white">in progress</span>}
                </div>
                {s.headline && <div className="mt-0.5 truncate text-ink-2">{s.headline}</div>}
              </div>
              <span className="shrink-0 text-[12px] text-muted">{relativeDate(s.createdAt)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
