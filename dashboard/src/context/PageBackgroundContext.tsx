import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { BackgroundId } from "../components/backgrounds/types.js";

type Ctx = {
  background: BackgroundId;
  setBackground: (id: BackgroundId) => void;
};

const PageBackgroundContext = createContext<Ctx | null>(null);

export function PageBackgroundProvider({
  children,
  defaultBackground = "aurora",
}: {
  children: ReactNode;
  defaultBackground?: BackgroundId;
}) {
  const [background, setBackground] = useState<BackgroundId>(defaultBackground);
  const value = useMemo(() => ({ background, setBackground }), [background]);
  return <PageBackgroundContext.Provider value={value}>{children}</PageBackgroundContext.Provider>;
}

export function usePageBackground(): Ctx {
  const ctx = useContext(PageBackgroundContext);
  if (!ctx) throw new Error("usePageBackground requires PageBackgroundProvider");
  return ctx;
}
