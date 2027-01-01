import React from "react";
import { Dialog } from "@headlessui/react";
import { TransactionWithJoins } from "@paxol/api/src/types";
import { Transaction } from "@paxol/db";

import { api } from "~/utils/api";
import type { SaveDialog } from "~/utils/useSaveDialog";
import { SaveDialogFooter } from "~/components/SaveDialogFooter";
import { TransactionForm, TransactionFormResult } from "./TransactionForm";

export type TransactionDialogData =
  | {
      type: "EditTransaction";
      transaction: Transaction | TransactionWithJoins;
    }
  | {
      type: "AddTransaction";
      transaction?: Partial<Transaction | TransactionWithJoins>;
    };

export const AddEditTransaction: React.FC<
  TransactionDialogData & { dialog: SaveDialog }
> = ({ dialog, ...props }) => {
  const apiContext = api.useContext();
  const createTx = api.transactions.create.useMutation();
  const updateTx = api.transactions.update.useMutation();

  const categories = apiContext.categories.get.getData();
  const wallets = apiContext.wallets.get
    .getData()
    ?.sort((a, b) => (b.name > a.name ? -1 : 1));

  const handleSubmit = (values: TransactionFormResult) =>
    dialog.save(() =>
      props.type === "EditTransaction"
        ? updateTx.mutateAsync({ ...values, id: props.transaction.id })
        : createTx.mutateAsync(values),
    );

  if (!categories || !wallets) return null;

  return (
    <>
      <Dialog.Title as="h3" className="text-lg font-medium leading-6">
        {props.type === "AddTransaction"
          ? "Aggiungi transazione"
          : "Modifica transazione"}
      </Dialog.Title>

      <TransactionForm
        wallets={wallets}
        categories={categories}
        defaultValues={props.transaction}
        onSubmit={handleSubmit}
      >
        <SaveDialogFooter
          dialog={dialog}
          label={props.type === "AddTransaction" ? "Aggiungi" : "Modifica"}
        />
      </TransactionForm>
    </>
  );
};
