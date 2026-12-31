"use client";

import { ErrorState } from "@/components/shared/states";

/** Reached when the shell itself cannot load, for example when the API is down. */
export default function AppError({ error }: { error: Error }) {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <ErrorState error={error} onRetry={() => window.location.reload()} />
    </main>
  );
}
