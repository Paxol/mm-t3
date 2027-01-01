import { FC, useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { MdAdd, MdCheck, MdContentCopy } from "react-icons/md";

import { api } from "~/utils/api";
import { useSaveDialog, type SaveDialog } from "~/utils/useSaveDialog";
import { Dialog, DialogTitle } from "../Dialog";
import { Input } from "../Input";
import { SaveDialogFooter } from "../SaveDialogFooter";
import { Select } from "../Select";
import { TwButton } from "../TwButton";

type ApiKeyFormData = {
  name: string;
  expiresInDays: number;
};

export const AddApiKeyDialog: FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [token, setToken] = useState<string>();

  const close = useCallback(() => setIsOpen(false), []);
  const dialog = useSaveDialog(close);

  return (
    <>
      <TwButton
        onClick={() => {
          setToken(undefined);
          setIsOpen(true);
        }}
      >
        <MdAdd className="mr-2 h-4 w-4" /> Crea chiave
      </TwButton>

      <Dialog
        open={isOpen}
        // The key can't be read again, so don't lose it to a stray click or Esc
        onClose={() => !token && dialog.dismiss()}
      >
        {token ? (
          <NewApiKey token={token} onClose={close} />
        ) : (
          <ApiKeyForm dialog={dialog} onCreated={setToken} />
        )}
      </Dialog>
    </>
  );
};

const ApiKeyForm: FC<{
  dialog: SaveDialog;
  onCreated: (token: string) => void;
}> = ({ dialog, onCreated }) => {
  const add = api.apiKeys.add.useMutation();
  const { register, handleSubmit, formState } = useForm<ApiKeyFormData>({
    defaultValues: { name: "", expiresInDays: 90 },
  });

  return (
    <>
      <DialogTitle
        className="text-lg font-medium leading-6 text-gray-900 dark:text-white"
        as="h3"
      >
        Crea chiave API
      </DialogTitle>

      <form
        className="pt-2 text-black dark:text-white"
        onSubmit={handleSubmit((data) =>
          dialog.save(
            () => add.mutateAsync(data),
            ({ token }) => onCreated(token),
          ),
        )}
      >
        <label htmlFor="api-key-name">
          <small>Nome</small>
        </label>
        <Input
          id="api-key-name"
          placeholder="Es. Bot Telegram"
          autoComplete="off"
          maxLength={50}
          aria-invalid={!!formState.errors.name}
          {...register("name", {
            validate: (name) => !!name.trim() || "Inserisci un nome",
          })}
        />
        {formState.errors.name && (
          <p role="alert" className="mb-2 text-sm">
            {formState.errors.name.message}
          </p>
        )}

        <label htmlFor="api-key-expiration">
          <small>Scadenza</small>
        </label>
        <Select
          id="api-key-expiration"
          {...register("expiresInDays", { valueAsNumber: true })}
        >
          <option value="30">30 giorni</option>
          <option value="90">90 giorni</option>
          <option value="180">180 giorni</option>
          <option value="365">1 anno</option>
        </Select>

        <SaveDialogFooter dialog={dialog} label="Crea" />
      </form>
    </>
  );
};

const NewApiKey: FC<{ token: string; onClose: () => void }> = ({
  token,
  onClose,
}) => {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle",
  );

  const handleCopy = async () => {
    try {
      // Not available when the app is served over plain http
      await navigator.clipboard.writeText(token);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  };

  return (
    <div className="text-black dark:text-white">
      <DialogTitle className="text-lg font-medium leading-6" as="h3">
        Chiave creata
      </DialogTitle>

      <p className="my-2">
        Copia la chiave e conservala in un posto sicuro: non potrai più
        visualizzarla.
      </p>

      <div className="flex items-start gap-2">
        <Input
          readOnly
          aria-label="Chiave API"
          className="font-mono"
          value={token}
          onFocus={(e) => e.target.select()}
        />
        <TwButton
          type="button"
          size="icon"
          className="shrink-0"
          aria-label="Copia chiave"
          title="Copia chiave"
          onClick={handleCopy}
        >
          {copyStatus === "copied" ? (
            <MdCheck className="h-4 w-4" />
          ) : (
            <MdContentCopy className="h-4 w-4" />
          )}
        </TwButton>
      </div>

      <p role="status" className="text-sm">
        {copyStatus === "copied" && "Chiave copiata"}
        {copyStatus === "error" &&
          "Copia non riuscita, seleziona la chiave e copiala manualmente"}
      </p>

      <div className="flex justify-end mt-2">
        <TwButton type="button" variant="secondary" onClick={onClose}>
          Ho salvato la chiave
        </TwButton>
      </div>
    </div>
  );
};
