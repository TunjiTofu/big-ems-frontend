"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { deleteDraft, saveDraft } from "@/lib/api/drafts";
import { queries } from "@/lib/api/queries";

const PAUSE = 800;

/** Saves a form a moment after the last change, and when the person leaves the page. */
export function useDraft<Input extends FieldValues>(name: string, form: UseFormReturn<Input>, savedBefore: string | null) {
  const queryClient = useQueryClient();
  const [savedAt, setSavedAt] = useState(savedBefore);
  const [hasFailed, setHasFailed] = useState(false);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; values: Input } | null>(null);
  const isStopped = useRef(false);

  const save = useCallback(
    async (values: Input) => {
      try {
        // Closing or reloading the page must not cut a save short.
        const response = await saveDraft(name, values, { keepalive: true });
        if (isStopped.current) return;
        queryClient.setQueryData(queries.draft(name).queryKey, response);
        setSavedAt(response.data!.savedAt);
        setHasFailed(false);
      } catch {
        setHasFailed(true);
      }
    },
    [name, queryClient],
  );

  useEffect(() => {
    isStopped.current = false;
    const stopListening = form.subscribe({
      formState: { values: true },
      callback: ({ values }) => {
        if (isStopped.current) return;
        if (waiting.current) clearTimeout(waiting.current.timer);
        const copy = structuredClone(values);
        const timer = setTimeout(() => {
          waiting.current = null;
          void save(copy);
        }, PAUSE);
        waiting.current = { timer, values: copy };
      },
    });
    const saveNow = () => {
      if (!waiting.current) return;
      clearTimeout(waiting.current.timer);
      const { values } = waiting.current;
      waiting.current = null;
      if (!isStopped.current) void save(values);
    };
    // Closing or reloading the page never unmounts the form.
    window.addEventListener("pagehide", saveNow);
    return () => {
      window.removeEventListener("pagehide", saveNow);
      stopListening();
      saveNow();
    };
  }, [form, save]);

  /** Call it before sending the form. A draft saved after that would come back as a second request. */
  const stop = useCallback(() => {
    isStopped.current = true;
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = null;
  }, []);
  const resume = useCallback(() => {
    isStopped.current = false;
  }, []);
  /** Forgets the draft, after the form is sent or thrown away. */
  const clear = useCallback(async () => {
    stop();
    await deleteDraft(name).catch(() => undefined);
    queryClient.removeQueries({ queryKey: queries.draft(name).queryKey });
    setSavedAt(null);
  }, [name, queryClient, stop]);

  return { savedAt, hasFailed, stop, resume, clear };
}
