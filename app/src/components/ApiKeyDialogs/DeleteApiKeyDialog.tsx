import { FC } from "react";

import { api } from "~/utils/api";
import { DialogTitle } from "../Dialog";
import { TwButton } from "../TwButton";

export const DeleteApiKeyDialog: FC<{
  id: string;
  name: string;
  onClose: () => void;
}> = ({ id, name, onClose }) => {
  const ctx = api.useContext();
  const remove = api.apiKeys.delete.useMutation({
    onSuccess: () => {
      ctx.apiKeys.get.invalidate();
      onClose();
    },
  });

  return (
    <div className="text-black dark:text-white">
      <DialogTitle className="text-lg font-medium leading-6" as="h3">
        Elimina chiave API
      </DialogTitle>

      <p className="mt-2 break-words">
        Sei sicuro di voler eliminare la chiave &quot;{name}&quot;? Le
        applicazioni che la usano non potranno più accedere ai tuoi dati.
      </p>

      {remove.isError && (
        <p role="alert" className="mt-2">
          Si è verificato un errore, riprova
        </p>
      )}

      <div className="flex items-center justify-end gap-2 mt-4">
        <TwButton variant="secondary" type="button" onClick={onClose}>
          Annulla
        </TwButton>
        <TwButton
          variant="destructive"
          type="button"
          disabled={remove.isLoading}
          onClick={() => remove.mutate(id)}
        >
          Elimina
        </TwButton>
      </div>
    </div>
  );
};
