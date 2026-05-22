import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ScanStatusState = {
  active: boolean;
  phase: string | null;
  message: string | null;
};

type ScanStatusContextValue = ScanStatusState & {
  setScanning: (active: boolean, meta?: { phase?: string; message?: string }) => void;
  setPhase: (phase: string | null, message?: string | null) => void;
};

const ScanStatusContext = createContext<ScanStatusContextValue | null>(null);

export function ScanStatusProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ScanStatusState>({
    active: false,
    phase: null,
    message: null,
  });

  const setScanning = useCallback(
    (active: boolean, meta?: { phase?: string; message?: string }) => {
      setState({
        active,
        phase: active ? (meta?.phase ?? "starting") : null,
        message: active ? (meta?.message ?? null) : null,
      });
    },
    []
  );

  const setPhase = useCallback((phase: string | null, message?: string | null) => {
    setState((prev) => ({
      ...prev,
      phase,
      message: message ?? prev.message,
    }));
  }, []);

  const value = useMemo(
    () => ({ ...state, setScanning, setPhase }),
    [state, setScanning, setPhase]
  );

  return <ScanStatusContext.Provider value={value}>{children}</ScanStatusContext.Provider>;
}

export function useScanStatus(): ScanStatusContextValue {
  const ctx = useContext(ScanStatusContext);
  if (!ctx) {
    throw new Error("useScanStatus must be used within ScanStatusProvider");
  }
  return ctx;
}
