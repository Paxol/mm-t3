import { FC } from "react";

import { api } from "~/utils/api";
import type { SaveDialog } from "~/utils/useSaveDialog";
import { DialogTitle } from "../Dialog";
import { SaveDialogFooter } from "../SaveDialogFooter";
import { WalletForm } from "./WalletForm";

export const AddWalletDialog: FC<{ dialog: SaveDialog }> = ({ dialog }) => {
  const add = api.wallets.add.useMutation();

  return (
    <>
      <DialogTitle
        className="text-lg font-medium leading-6 text-gray-900 dark:text-white"
        as="h3"
      >
        Aggiungi conto
      </DialogTitle>
      <WalletForm
        className="pt-2"
        onSubmit={(data) => dialog.save(() => add.mutateAsync(data))}
      >
        <SaveDialogFooter dialog={dialog} label="Aggiungi" />
      </WalletForm>
    </>
  );
};
