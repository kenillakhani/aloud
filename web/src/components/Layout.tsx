import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { BookOpen, Dumbbell, History, LineChart, Settings, Sun } from "lucide-react";

const NAV = [
  { to: "/", label: "Today", icon: Sun, end: true },
  { to: "/practice", label: "Practice", icon: Dumbbell },
  { to: "/progress", label: "Progress", icon: LineChart },
  { to: "/phrases", label: "Phrasebook", icon: BookOpen },
  { to: "/history", label: "History", icon: History },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <div className="size-8 rounded-lg bg-accent flex items-center justify-center">
        <svg viewBox="0 0 32 32" className="size-5">
          <path d="M8 21c2.5-9 13.5-9 16 0" stroke="white" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="16" cy="12" r="2.6" fill="white" />
        </svg>
      </div>
      <span className="font-display text-lg text-ink">Articulate</span>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen md:flex">
      <aside className="md:w-56 md:shrink-0 md:border-r border-line md:h-screen md:sticky md:top-0 flex md:flex-col gap-1 p-3 md:p-4 border-b md:border-b-0 overflow-x-auto">
        <div className="hidden md:block mb-6 px-2 pt-1">
          <Logo />
        </div>
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors ${
                isActive ? "bg-accent-soft text-ink font-medium" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
              }`
            }
          >
            <n.icon className="size-4" />
            {n.label}
          </NavLink>
        ))}
        <div className="hidden md:block mt-auto px-3 text-[11px] text-muted leading-relaxed">
          Practice → speak → feedback → retry → level up.
        </div>
      </aside>
      <main className="flex-1 min-w-0 px-4 py-6 md:px-10 md:py-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
