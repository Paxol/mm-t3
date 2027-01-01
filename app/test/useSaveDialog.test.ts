import { act, renderHook } from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSaveDialog } from "~/utils/useSaveDialog";

const GENERIC_ERROR = "Si è verificato un errore, riprova";

/** A mutation that ends when the test says so. */
function pendingMutation<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { run: vi.fn(() => promise), resolve, reject };
}

const refusal = (code: string, message: string) =>
  TRPCClientError.from({
    error: { code: -32600, message, data: { code, httpStatus: 400 } },
  } as never);

function setup() {
  const close = vi.fn();
  const { result } = renderHook(() => useSaveDialog(close));

  return { close, dialog: () => result.current };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("useSaveDialog", () => {
  it("closes once the save succeeds", async () => {
    const { close, dialog } = setup();
    const mutation = pendingMutation();

    act(() => void dialog().save(mutation.run));
    expect(dialog().isSaving).toBe(true);
    expect(close).not.toHaveBeenCalled();

    await act(async () => mutation.resolve());
    expect(dialog().isSaving).toBe(false);
    expect(close).toHaveBeenCalledOnce();
  });

  it("ignores a second save before the next render", async () => {
    const { dialog } = setup();
    const mutation = pendingMutation();

    act(() => {
      void dialog().save(mutation.run);
      void dialog().save(mutation.run);
    });
    expect(mutation.run).toHaveBeenCalledOnce();

    await act(async () => mutation.resolve());
  });

  it("can't be dismissed while saving", async () => {
    const { close, dialog } = setup();
    const mutation = pendingMutation();

    act(() => void dialog().save(mutation.run));
    act(() => dialog().dismiss());
    expect(close).not.toHaveBeenCalled();

    await act(async () => mutation.reject(new Error("offline")));
    act(() => dialog().dismiss());
    expect(close).toHaveBeenCalledOnce();
  });

  it("stays open with an error, until the next save or dismissal", async () => {
    const { close, dialog } = setup();
    const fail = () => Promise.reject(new Error("offline"));

    await act(() => dialog().save(fail));
    expect(dialog().error).toBe(GENERIC_ERROR);
    expect(close).not.toHaveBeenCalled();

    const retry = pendingMutation();
    act(() => void dialog().save(retry.run));
    expect(dialog().error).toBeNull();
    await act(async () => retry.reject(new Error("offline")));
    expect(dialog().error).toBe(GENERIC_ERROR);

    act(() => dialog().dismiss());
    expect(dialog().error).toBeNull();
  });

  it("hands over the result instead of closing when asked to", async () => {
    const { close, dialog } = setup();
    const onSaved = vi.fn();

    await act(() => dialog().save(() => Promise.resolve("token"), onSaved));
    expect(onSaved).toHaveBeenCalledWith("token");
    expect(close).not.toHaveBeenCalled();
  });

  it.each([
    ["BAD_REQUEST", "Conto non trovato", "Conto non trovato"],
    ["NOT_FOUND", "Transazione non trovata", "Transazione non trovata"],
    ["BAD_REQUEST", '[\n  { "code": "too_small" }\n]', GENERIC_ERROR],
    ["INTERNAL_SERVER_ERROR", "connect ECONNREFUSED", GENERIC_ERROR],
  ])("explains a %s with message %j", async (code, message, expected) => {
    const { dialog } = setup();

    await act(() =>
      dialog().save(() => Promise.reject(refusal(code, message))),
    );
    expect(dialog().error).toBe(expected);
  });
});
