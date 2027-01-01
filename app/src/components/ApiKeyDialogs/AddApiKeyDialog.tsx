import { FC, useState } from "react";
import { useForm } from "react-hook-form";
import { IoReload } from "react-icons/io5";
import { MdAdd, MdCheck, MdContentCopy } from "react-icons/md";

import { api } from "~/utils/api";
import { Dialog, DialogTitle } from "../Dialog";
import { Input } from "../Input";
import { Select } from "../Select";
import { TwButton } from "../TwButton";

type ApiKeyFormData = {
  name: string;
  expiresInDays: number;
};

export const AddApiKeyDialog: FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  // The key can't be read again, so don't lose it to a stray click or Esc
  const [dismissable, setDismissable] = useState(true);

  return (
    <>
      <TwButton
        onClick={() => {
          setDismissable(true);
          setIsOpen(true);
        }}
      >
        <MdAdd className="mr-2 h-4 w-4" /> Crea chiave
      </TwButton>

      <Dialog open={isOpen} onClose={() => dismissable && setIsOpen(false)}>
        <AddApiKeyContent
          onSubmit={() => setDismissable(false)}
          onError={() => setDismissable(true)}
          onClose={() => setIsOpen(false)}
        />
      </Dialog>
    </>
  );
};

const AddApiKeyContent: FC<{
  onSubmit: () => void;
  onError: () => void;
  onClose: () => void;
}> = ({ onSubmit, onError, onClose }) => {
  const ctx = api.useContext();
  const add = api.apiKeys.add.useMutation({
    onMutate: onSubmit,
    onError,
    onSuccess: () => {
      ctx.apiKeys.get.invalidate();
    },
  });
  const { register, handleSubmit, formState } = useForm<ApiKeyFormData>({
    defaultValues: { name: "", expiresInDays: 90 },
  });

  if (add.data) return <NewApiKey token={add.data.token} onClose={onClose} />;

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
        onSubmit={handleSubmit((data) => add.mutate(data))}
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

        {add.isError && (
          <p role="alert" className="mt-2">
            Si è verificato un errore, riprova
          </p>
        )}

        <div className="flex items-center justify-end gap-2 mt-2">
          <TwButton
            variant="secondary"
            type="button"
            disabled={add.isLoading}
            onClick={onClose}
          >
            Annulla
          </TwButton>
          <TwButton disabled={add.isLoading}>
            {add.isLoading && (
              <IoReload className="mr-2 h-4 w-4 animate-spin" />
            )}
            Crea
          </TwButton>
        </div>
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
