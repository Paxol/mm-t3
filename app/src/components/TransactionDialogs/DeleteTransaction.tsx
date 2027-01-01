import React from "react";
import { Dialog } from "@headlessui/react";

import { api } from "~/utils/api";
import type { SaveDialog } from "~/utils/useSaveDialog";
import { SaveDialogFooter } from "../SaveDialogFooter";

export type DeleteTransactionData = {
  type: "DeleteTransaction";

  id: string;
  description?: string;
  amount: number;
};

export const DeleteTransaction: React.FC<
  DeleteTransactionData & { dialog: SaveDialog }
> = ({ dialog, id, description, amount }) => {
  const remove = api.transactions.delete.useMutation();

  return (
    <>
      <Dialog.Title
        as="h3"
        className="text-lg font-medium leading-6 text-gray-900 dark:text-white"
      >
        Elimina transazione
      </Dialog.Title>

      <span className="dark:text-white">
        Sei sicuro di voler eliminare la transazione {description || ""} del
        valore di {amount.toFixed(2)} €?
      </span>

      <SaveDialogFooter
        dialog={dialog}
        label="Elimina"
        destructive
        onConfirm={() => dialog.save(() => remove.mutateAsync(id))}
      />
    </>
  );
};
