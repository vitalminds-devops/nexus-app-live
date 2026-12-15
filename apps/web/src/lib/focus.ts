import { useRef } from "react";

/**
 * Focus return for a Radix Dialog or Sheet opened without its Trigger: Radix then has nothing to return focus to.
 * Spread onto the Content: remembers what was focused when it opened and goes back there on close, if it still exists.
 * Open it from a dropdown item with `afterMenuCloses` so the remembered element is the menu's trigger.
 */
export function useReturnFocus(fallback?: () => HTMLElement | null | undefined) {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      const active = document.activeElement;
      // BODY means nothing useful had focus (e.g. the dialog that opened this one is already gone).
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    },
    onCloseAutoFocus: (event: Event) => {
      // `fallback`: where to go when the opener has left the page (a row that moved out of its list).
      const target = opener.current?.isConnected ? opener.current : fallback?.();
      if (!target) return;
      event.preventDefault();
      target.focus();
    },
  };
}

/**
 * Runs a dropdown item's action once the menu has closed and returned focus to its trigger.
 * `select(fn)` goes on DropdownMenuItem onSelect, `onCloseAutoFocus` on DropdownMenuContent.
 */
export function useAfterMenuCloses() {
  const pending = useRef<(() => void) | null>(null);
  return {
    select: (fn: () => void) => () => {
      pending.current = fn;
    },
    onCloseAutoFocus: () => {
      const fn = pending.current;
      pending.current = null;
      // The menu focuses its trigger right after this handler; the action renders after that.
      fn?.();
    },
  };
}

/**
 * A list row that opens a detail panel (an aside on large screens, a Sheet below): remember the row's button when it
 * opens, and give it focus back when the panel closes. `fallback`: where to go when the row has left the list or the
 * panel was opened from a link. `restore` returns whether it moved focus; call it on Close for the aside, and from the
 * Sheet's `onCloseAutoFocus`, preventing the default only when it did.
 */
export function useRowOpener(fallback?: () => HTMLElement | null | undefined) {
  const opener = useRef<HTMLElement | null>(null);
  return {
    remember: (row: HTMLElement) => {
      opener.current = row.querySelector("button");
    },
    restore: () => {
      const target = opener.current?.isConnected ? opener.current : fallback?.();
      opener.current = null; // a later panel opened from a link must not return to this row
      target?.focus();
      return !!target;
    },
  };
}

/** The selected tab's panel (Radix Tabs makes it focusable): where focus waits while a failed read in it is retried. */
export const activeTabPanel = () => document.querySelector<HTMLElement>('[role="tabpanel"][data-state="active"]');
