import React, { useCallback, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import { Card } from './Card.js';

export interface CollapsibleCardProps {
  /** localStorage key used to remember the open/closed state. */
  storageKey: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const readOpenState = (key: string, fallback: boolean): boolean => {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'open') return true;
    if (raw === 'closed') return false;
  } catch {
    /* localStorage may be unavailable (private mode / SSR) */
  }
  return fallback;
};

/**
 * Card with a header-only collapsed state that survives reloads.
 * Open cards inherit the row height (`h-full`), collapsed cards shrink to the
 * header (`self-start`) without changing the width of their siblings.
 */
export const CollapsibleCard: React.FC<CollapsibleCardProps> = ({
  storageKey,
  title,
  icon,
  defaultOpen = true,
  className,
  bodyClassName,
  children,
}) => {
  const [open, setOpen] = useState<boolean>(() => readOpenState(storageKey, defaultOpen));

  const toggle = useCallback(() => {
    setOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? 'open' : 'closed');
      } catch {
        /* ignore persistence failures */
      }
      return next;
    });
  }, [storageKey]);

  return (
    <Card className={cn('!p-3 min-w-0 flex flex-col', open ? 'h-full' : 'self-start', className)}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-[8px]"
      >
        <span className={cn('flex items-center justify-between border-b border-border', open ? 'pb-3 mb-3' : 'pb-0 mb-0 border-b-0')}>
          <span data-card-title className="text-sm font-bold uppercase tracking-[0.08em] text-fg-muted font-display">
            {title}
          </span>
          <span className="flex items-center gap-2">
            {icon}
            <ChevronDown
              className={cn('w-4 h-4 text-fg-muted transition-transform', open ? 'rotate-180' : '')}
              aria-hidden="true"
            />
          </span>
        </span>
      </button>
      {open ? <div className={cn('flex-1 min-h-0', bodyClassName)}>{children}</div> : null}
    </Card>
  );
};
