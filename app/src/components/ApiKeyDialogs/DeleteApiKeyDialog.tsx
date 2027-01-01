import { FC } from "react";

import { api } from "~/utils/api";
import type { SaveDialog } from "~/utils/useSaveDialog";
import { DialogTitle } from "../Dialog";
import { SaveDialogFooter } from "../SaveDialogFooter";

export const DeleteApiKeyDialog: FC<{
  id: string;
  name: string;
  dialog: SaveDialog;
}> = ({ id, name, dialog }) => {
  const remove = api.apiKeys.delete.useMutation();

  return (
    <div className="text-black dark:text-white">
      <DialogTitle className="text-lg font-medium leading-6" as="h3">
        Elimina chiave API
      </DialogTitle>

      <p className="mt-2 break-words">
        Sei sicuro di voler eliminare la chiave &quot;{name}&quot;? Le
        applicazioni che la usano non potranno più accedere ai tuoi dati.
      </p>

      <SaveDialogFooter
        dialog={dialog}
        label="Elimina"
        destructive
        onConfirm={() => dialog.save(() => remove.mutateAsync(id))}
      />
    </div>
  );
};
