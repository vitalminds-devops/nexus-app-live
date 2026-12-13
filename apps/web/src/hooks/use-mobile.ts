import * as React from "react"

// The staff drawer and the detail sheets use the design system’s 1024 CSS px breakpoint.
export const STAFF_DRAWER_QUERY = "(width < 1024px)"

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(STAFF_DRAWER_QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

// External store instead of setState in an effect (react-hooks/set-state-in-effect); false on the server.
export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, () => window.matchMedia(STAFF_DRAWER_QUERY).matches, () => false)
}

const LARGE = "(min-width: 1024px)"
function subscribeLarge(onChange: () => void) {
  const mql = window.matchMedia(LARGE)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

/** ≥ 1024 px: detail panels sit beside the list instead of in a sheet (DESIGN-SYSTEM § 5.1). */
export function useIsLarge() {
  return React.useSyncExternalStore(subscribeLarge, () => window.matchMedia(LARGE).matches, () => true)
}
