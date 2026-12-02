import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "../../lib/utils.js";

export type PageTabItem = {
  id: string;
  label: ReactNode;
  /** Optional count / status chip on the tab */
  badge?: ReactNode;
  panel: ReactNode;
  /** Hide tab from list but keep id reserved (rare) */
  hidden?: boolean;
};

export type PageTabsProps = {
  tabs: PageTabItem[];
  /** Accessible name for the tablist */
  "aria-label": string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  className?: string;
  /** Extra class on the solid panel wrapping the active tabpanel */
  panelClassName?: string;
};

/**
 * Accessible segmented page tabs — solid opaque panels over animated BGs.
 * Keyboard: Left/Right/Home/End; focus-visible rings; 44px targets.
 */
export function PageTabs({
  tabs,
  "aria-label": ariaLabel,
  value: valueProp,
  defaultValue,
  onValueChange,
  className,
  panelClassName,
}: PageTabsProps) {
  const reactId = useId();
  const baseId = `page-tabs-${reactId.replace(/:/g, "")}`;
  const visible = useMemo(() => tabs.filter((t) => !t.hidden), [tabs]);
  const firstId = visible[0]?.id ?? "";
  const [uncontrolled, setUncontrolled] = useState(defaultValue ?? firstId);
  const activeId = valueProp ?? uncontrolled;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!visible.some((t) => t.id === activeId) && firstId) {
      if (valueProp == null) setUncontrolled(firstId);
      onValueChange?.(firstId);
    }
  }, [activeId, firstId, onValueChange, valueProp, visible]);

  const setActive = useCallback(
    (id: string) => {
      if (valueProp == null) setUncontrolled(id);
      onValueChange?.(id);
    },
    [onValueChange, valueProp]
  );

  const focusTab = (index: number) => {
    const el = tabRefs.current[index];
    el?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = visible.findIndex((t) => t.id === activeId);
    if (idx < 0) return;
    let next = idx;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      next = (idx + 1) % visible.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      next = (idx - 1 + visible.length) % visible.length;
    } else if (e.key === "Home") {
      e.preventDefault();
      next = 0;
    } else if (e.key === "End") {
      e.preventDefault();
      next = visible.length - 1;
    } else {
      return;
    }
    setActive(visible[next]!.id);
    focusTab(next);
  };

  const active = visible.find((t) => t.id === activeId) ?? visible[0];

  if (!visible.length || !active) return null;

  return (
    <div className={cn("page-tabs", className)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="page-tabs__list"
        onKeyDown={onKeyDown}
      >
        {visible.map((tab, i) => {
          const selected = tab.id === active.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={cn("page-tabs__tab", selected && "page-tabs__tab--active")}
              onClick={() => setActive(tab.id)}
            >
              <span className="page-tabs__label">{tab.label}</span>
              {tab.badge != null && tab.badge !== "" ? (
                <span className="page-tabs__badge">{tab.badge}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {visible.map((tab) => {
        const selected = tab.id === active.id;
        return (
          <div
            key={tab.id}
            role="tabpanel"
            id={`${baseId}-panel-${tab.id}`}
            aria-labelledby={`${baseId}-tab-${tab.id}`}
            hidden={!selected}
            className={cn("page-tabs__panel", panelClassName)}
            tabIndex={0}
          >
            {selected ? tab.panel : null}
          </div>
        );
      })}
    </div>
  );
}
