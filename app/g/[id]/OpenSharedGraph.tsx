'use client';

import { useEffect } from 'react';

/** Hands the stored snapshot to the explorer, which already knows how to open #graph= links. */
export function OpenSharedGraph({ encoded }: { encoded: string }) {
  useEffect(() => {
    window.location.replace(`/#graph=${encoded}`);
  }, [encoded]);
  return null;
}
