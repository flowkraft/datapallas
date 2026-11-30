"use client";

/**
 * Conversation components — AI Elements compatible.
 *
 * Provides a scrollable message thread that follows its end while the reader is there (see ConversationContent).
 * Replace with full AI Elements via: npx ai-elements@latest add conversation
 */

import * as React from "react";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Conversation                                                        */
/* ------------------------------------------------------------------ */

export function Conversation({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("relative flex flex-1 flex-col overflow-hidden min-h-0", className)} {...props}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ConversationContent                                                 */
/* ------------------------------------------------------------------ */

export const ConversationContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ children, className, ...props }, forwardedRef) => {
  const innerRef = React.useRef<HTMLDivElement>(null);
  const ref = (forwardedRef as React.RefObject<HTMLDivElement>) || innerRef;

  // Follows the end only while the reader is there. A new message (the question asked, the answer on its way) scrolls to the end;
  // scrolled up to read, the reader stays where they are (a re-render, a keystroke in the input, a growing answer never pulls them
  // down) until they scroll back to the end themselves.
  const atEnd = React.useRef(true);
  const count = React.Children.count(children);
  const lastCount = React.useRef(count);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (count > lastCount.current) atEnd.current = true;
    lastCount.current = count;
    if (atEnd.current) el.scrollTop = el.scrollHeight;
  });
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    props.onScroll?.(e);
  };

  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 min-h-0",
        className,
      )}
      {...props}
      onScroll={onScroll}
    >
      {children}
    </div>
  );
});
ConversationContent.displayName = "ConversationContent";

/* ------------------------------------------------------------------ */
/* ConversationEmptyState                                              */
/* ------------------------------------------------------------------ */

interface ConversationEmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  title: string;
  description?: string;
}

export function ConversationEmptyState({
  icon,
  title,
  description,
  className,
  ...props
}: ConversationEmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-3 text-center text-base-content/60",
        className,
      )}
      {...props}
    >
      {icon && <div className="text-4xl">{icon}</div>}
      <h3 className="text-lg font-medium text-base-content">{title}</h3>
      {description && <p className="max-w-sm text-sm">{description}</p>}
    </div>
  );
}
