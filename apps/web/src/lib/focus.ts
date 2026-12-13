import { useRef } from "react";

/**
 * Focus return for a Radix Dialog or Sheet opened without its Trigger: Radix then has nothing to return focus to.
 * Spread onto the Content: remembers what was focused when it opened and goes back there on close, if it still exists.
 * Open it from a dropdown item with `afterMenuCloses` so the remembered element is the menu's trigger.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (event: Event) => {
      if (!opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus();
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
