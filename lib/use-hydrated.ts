"use client";

import { useEffect, useState } from "react";

/** True only after the client component has hydrated, so controls do not lose early clicks. */
export function useHydrated() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}
