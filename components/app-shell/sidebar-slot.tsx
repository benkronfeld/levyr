"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

/**
 * Lets a page render content into the section sub-nav (for example the Leads
 * list tree) without moving the data fetch into the app shell. The shell owns
 * the target node; the page portals its panel into it.
 */
interface SidebarSlotContextValue {
  target: HTMLDivElement | null;
  setTarget: (node: HTMLDivElement | null) => void;
  hasContent: boolean;
  setHasContent: (hasContent: boolean) => void;
}

const SidebarSlotContext = createContext<SidebarSlotContextValue | null>(null);

export function SidebarSlotProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const [hasContent, setHasContent] = useState(false);

  const value = useMemo(
    () => ({ target, setTarget, hasContent, setHasContent }),
    [target, hasContent],
  );

  return (
    <SidebarSlotContext.Provider value={value}>
      {children}
    </SidebarSlotContext.Provider>
  );
}

/** The sub-nav calls this to expose where page-provided panel content renders. */
export function SidebarSlotTarget({ className }: { className?: string }) {
  const context = useContext(SidebarSlotContext);
  const setTarget = context?.setTarget;
  const targetRef = useCallback(
    (node: HTMLDivElement | null) => {
      setTarget?.(node);
    },
    [setTarget],
  );

  if (context === null) return null;

  return <div ref={targetRef} className={className} />;
}

/** A page uses this to render its panel inside the sub-nav column. */
export function SidebarSlot({ children }: { children: ReactNode }) {
  const context = useContext(SidebarSlotContext);
  const setHasContent = context?.setHasContent;

  useEffect(() => {
    if (setHasContent === undefined) return;
    setHasContent(true);
    return () => setHasContent(false);
  }, [setHasContent]);

  if (context === null || context.target === null) return null;

  return createPortal(children, context.target);
}

/** True when the current page has registered panel content. */
export function useSidebarSlotContent(): boolean {
  return useContext(SidebarSlotContext)?.hasContent ?? false;
}
