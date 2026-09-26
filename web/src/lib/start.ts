import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "./api";
import type { CreateSessionRequest } from "../../../shared/types";

/** Create a session and jump into it. Generation can take a few seconds. */
export function useStartSession() {
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const start = async (req: CreateSessionRequest, key = JSON.stringify(req)) => {
    setPending(key);
    setError(null);
    try {
      const s = await api.createSession(req);
      navigate(`/session/${s.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(null);
    }
  };
  return { start, pending, error, clearError: () => setError(null) };
}
