import { useCallback, useRef, useState } from "react";
import { TRPCClientError } from "@trpc/client";
import type { AppRouter } from "@paxol/api";

export type SaveDialog = {
  /**
   * Runs a mutation, then closes the dialog, or calls `onSaved` instead when
   * there is a result to show. If the mutation fails the dialog stays open with
   * an `error`. Does nothing while another save is running.
   */
  save: <T>(
    run: () => Promise<T>,
    onSaved?: (result: T) => void,
  ) => Promise<void>;
  isSaving: boolean;
  /** Why the last save failed, in words meant for the user. */
  error: string | null;
  /** Closes the dialog, unless a save is running. */
  dismiss: () => void;
};

/**
 * The life of a dialog that saves something. Call it where the dialog is opened
 * and closed, and use `dismiss` for every way out of it: Esc, overlay, buttons.
 *
 * The data on screen is refreshed by `api` after every mutation.
 */
export function useSaveDialog(close: () => void): SaveDialog {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // `isSaving` only changes at the next render, too late for a double click
  const running = useRef(false);

  const save = useCallback<SaveDialog["save"]>(
    async (run, onSaved = close) => {
      if (running.current) return;

      running.current = true;
      setIsSaving(true);
      setError(null);

      try {
        const result = await run();
        onSaved(result);
      } catch (e) {
        console.error(e);
        setError(getErrorMessage(e));
      } finally {
        running.current = false;
        setIsSaving(false);
      }
    },
    [close],
  );

  const dismiss = useCallback(() => {
    if (running.current) return;

    setError(null);
    close();
  }, [close]);

  return { save, isSaving, error, dismiss };
}

/**
 * The server refuses a request with one of these codes and a message meant for
 * the user. Invalid input is a BAD_REQUEST too, but its message is Zod's list of
 * issues as JSON.
 */
function getErrorMessage(error: unknown) {
  if (error instanceof TRPCClientError) {
    const { data, message } = error as TRPCClientError<AppRouter>;

    if (
      (data?.code === "BAD_REQUEST" || data?.code === "NOT_FOUND") &&
      !message.trimStart().startsWith("[")
    )
      return message;
  }

  return "Si è verificato un errore, riprova";
}
