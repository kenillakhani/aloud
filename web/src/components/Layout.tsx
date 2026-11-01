import { useEffect, useState, type ReactNode } from "react";
import { NavLink } from "react-router";
import { BookOpen, Dumbbell, History, LineChart, Settings, Sun } from "lucide-react";
import { AloudMark } from "./AloudMark";

const NAV = [
  { to: "/", label: "Today", icon: Sun, end: true },
  { to: "/practice", label: "Practice", icon: Dumbbell },
  { to: "/progress", label: "Progress", icon: LineChart },
  { to: "/phrases", label: "Phrasebook", icon: BookOpen },
  { to: "/history", label: "History", icon: History },
];

export function Logo({ light }: { light?: boolean }) {
  return (
    <div className={`flex items-center gap-[9px] ${light ? "text-white" : "text-ink"}`}>
      <AloudMark size={30} />
      <span className="font-display text-[26px] font-semibold leading-none tracking-[-0.4px]">aloud</span>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen pb-24 md:pb-0">
      {/* Header: page grey, 1fr / auto / 1fr, small shadow once stuck */}
      <header
        className="sticky top-0 z-30 bg-bg transition-shadow duration-300"
        style={{ boxShadow: stuck ? "0 2px 8px -2px rgb(0 0 0 / 0.1)" : "none" }}
      >
        <div className="mx-auto grid h-[60px] max-w-[1400px] grid-cols-[1fr_auto] items-center px-[15px] md:h-[76px] md:grid-cols-[1fr_auto_1fr] md:px-[20px] lg:px-[30px]">
          <NavLink to="/" aria-label="Aloud home">
            <Logo />
          </NavLink>
          <nav className="hidden items-center gap-1 rounded-[40px] bg-white p-1 md:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `flex h-9 items-center gap-2 rounded-[40px] px-4 text-[14px] transition-colors duration-300 ${
                    isActive ? "bg-ink text-white" : "text-ink hover:bg-bg"
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex justify-end">
            <NavLink to="/settings" className={({ isActive }) => `icon-btn ${isActive ? "!bg-ink !text-white" : ""}`} aria-label="Settings" title="Settings">
              <Settings className="size-[18px]" />
            </NavLink>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-[15px] pb-16 pt-4 md:px-[20px] md:pt-8 lg:px-[30px]">{children}</main>

      {/* Mobile dock: 60px dark-glass pill, 10px from the edges */}
      <nav
        className="fixed inset-x-[10px] bottom-[10px] z-30 flex h-[60px] items-center justify-around rounded-[40px] px-2 md:hidden"
        style={{ background: "rgb(0 0 0 / 0.5)", backdropFilter: "blur(15px)", WebkitBackdropFilter: "blur(15px)" }}
      >
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => `flex flex-col items-center gap-0.5 rounded-[30px] px-3 py-1 text-[10px] ${isActive ? "text-white" : "text-white/60"}`}
          >
            <n.icon className="size-5" />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
