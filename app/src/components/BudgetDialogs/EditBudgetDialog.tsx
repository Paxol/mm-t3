import React, { FC } from "react";
import { Budget, Category } from "@paxol/db";

import { api } from "~/utils/api";
import { useSaveDialog } from "~/utils/useSaveDialog";
import { BudgetForm } from "~/components/BudgetDialogs/BudgetForm";
import { Dialog, DialogTitle } from "~/components/Dialog";
import { SaveDialogFooter } from "~/components/SaveDialogFooter";
import { TwButton } from "../TwButton";

type EditBudgetDialogProps = {
  /** Keep it while the dialog closes, so that it doesn't empty out. */
  item?: Budget & { category: Category };
  open: boolean;
  onClose: () => void;
};

export const EditBudgetDialog: FC<EditBudgetDialogProps> = ({
  item,
  open,
  onClose,
}) => {
  const edit = api.budgets.update.useMutation();
  const remove = api.budgets.remove.useMutation();
  const dialog = useSaveDialog(onClose);

  if (!item) return null;

  return (
    <Dialog open={open} onClose={dialog.dismiss}>
      <DialogTitle
        className="text-lg font-medium leading-6 text-gray-900 dark:text-white"
        as="h3"
      >
        Modifica budget
      </DialogTitle>
      <BudgetForm
        className="pt-2"
        item={item}
        onSubmit={({ category, amount, type }) =>
          dialog.save(() =>
            edit.mutateAsync({
              id: item.id,
              categoryId: category.id,
              amount,
              type,
            }),
          )
        }
      >
        <SaveDialogFooter dialog={dialog} label="Modifica">
          <TwButton
            variant="destructive"
            type="button"
            disabled={dialog.isSaving}
            onClick={() =>
              dialog.save(() => remove.mutateAsync({ id: item.id }))
            }
          >
            Elimina
          </TwButton>
        </SaveDialogFooter>
      </BudgetForm>
    </Dialog>
  );
};
