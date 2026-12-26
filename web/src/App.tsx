import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import { api } from "./lib/api";
import type { AppConfig } from "../../shared/types";
import Today from "./pages/Today";
import Practice from "./pages/Practice";
import SessionPage from "./pages/Session";
import Review from "./pages/Review";
import Phrases from "./pages/Phrases";
import HistoryPage from "./pages/History";
import SettingsPage from "./pages/Settings";
import Onboarding from "./pages/Onboarding";
import PlanPage from "./pages/Plan";
import Train from "./pages/Train";
import WorkshopPage from "./pages/Workshop";
import TapeReplay from "./pages/TapeReplay";
import VoiceGym from "./pages/VoiceGym";

export default function App() {
  const [boot, setBoot] = useState<{ config: AppConfig; onboarded: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const location = useLocation();

  useEffect(() => {
    Promise.all([api.config(), api.profile()])
      .then(([config, profile]) => setBoot({ config, onboarded: profile.onboarded }))
      .catch(() => setError("Can't reach the coach server. Is `npm run dev` running?"));
  }, [location.pathname === "/onboarding"]);

  if (error) return <div className="p-10 text-rust">{error}</div>;
  if (!boot) return <Spinner label="Loading…" className="p-10" />;
  if (!boot.onboarded && location.pathname !== "/onboarding") return <Navigate to="/onboarding" replace />;

  // The live session is full-screen: no navigation to distract from speaking.
  if (location.pathname.startsWith("/session/") || location.pathname === "/train" || location.pathname === "/workshop" || location.pathname.startsWith("/tape/") || location.pathname === "/voice") {
    return (
      <Routes>
        <Route path="/session/:id" element={<SessionPage config={boot.config} />} />
        <Route path="/train" element={<Train config={boot.config} />} />
        <Route path="/workshop" element={<WorkshopPage config={boot.config} />} />
        <Route path="/tape/:id" element={<TapeReplay config={boot.config} />} />
        <Route path="/voice" element={<VoiceGym config={boot.config} />} />
      </Routes>
    );
  }
  if (location.pathname === "/onboarding") return <Onboarding onDone={() => setBoot({ ...boot, onboarded: true })} />;

  return (
    <Layout>
      {!boot.config.llmReady && (
        <div className="mb-6 rounded-[15px] bg-bad-soft p-4 text-rust">
          <strong>Claude isn't configured.</strong> Either remove <code>COACH_LLM=api</code> to use your Claude subscription through Claude Code, or add{" "}
          <code>ANTHROPIC_API_KEY</code> to <code>.env</code>, then restart the server.
        </div>
      )}
      <Routes>
        <Route path="/" element={<Today />} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/practice" element={<Practice />} />
        <Route path="/review/:id" element={<Review />} />
        <Route path="/progress" element={<Navigate to="/plan#numbers" replace />} />
        <Route path="/phrases" element={<Phrases />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/settings" element={<SettingsPage config={boot.config} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
