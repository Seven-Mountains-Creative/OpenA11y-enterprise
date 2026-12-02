import { useEffect, type ReactNode } from "react";
import { cn } from "../lib/utils.js";
import { usePageBackground } from "../context/PageBackgroundContext.js";
import type { BackgroundId } from "./backgrounds/types.js";
import { PageHeader } from "./PageHeader.js";

type PageShellProps = {
  background: BackgroundId;
  title?: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
  /** Skip default page header when the page supplies a custom hero. */
  hideHeader?: boolean;
};

/**
 * Registers the page background and optional standard header.
 * Motion: backgrounds own CSS/canvas; page content may use GSAP separately — never both on the same property.
 */
export function PageShell({
  background,
  title,
  description,
  eyebrow,
  actions,
  className,
  children,
  hideHeader,
}: PageShellProps) {
  const { setBackground } = usePageBackground();

  useEffect(() => {
    setBackground(background);
  }, [background, setBackground]);

  return (
    <div className={cn("page-shell", className)}>
      {!hideHeader && title != null ? (
        <PageHeader title={title} description={description} eyebrow={eyebrow} actions={actions} />
      ) : null}
      {children}
    </div>
  );
}
