import React, { FC, useCallback, useState } from "react";
import { MdAdd } from "react-icons/md";

import { api } from "~/utils/api";
import { useSaveDialog } from "~/utils/useSaveDialog";
import { BudgetForm } from "~/components/BudgetDialogs/BudgetForm";
import { Card } from "~/components/Card";
import { Dialog, DialogTitle } from "~/components/Dialog";
import { SaveDialogFooter } from "~/components/SaveDialogFooter";

export const AddBudgetDialog: FC = () => {
  const add = api.budgets.add.useMutation();

  const [isOpen, setIsOpen] = useState(false);
  const dialog = useSaveDialog(useCallback(() => setIsOpen(false), []));

  return (
    <>
      <Card
        className="flex items-center justify-center gap-2 cursor-pointer"
        direction="horizontal"
        role="button"
        onClick={() => setIsOpen(true)}
      >
        <MdAdd className="h-4 w-4" />
        <span>Aggiungi</span>
      </Card>

      <Dialog open={isOpen} onClose={dialog.dismiss}>
        <DialogTitle
          className="text-lg font-medium leading-6 text-gray-900 dark:text-white"
          as="h3"
        >
          Aggiungi budget
        </DialogTitle>
        <BudgetForm
          className="pt-2"
          onSubmit={({ category, amount, type }) =>
            dialog.save(() =>
              add.mutateAsync({ categoryId: category.id, amount, type }),
            )
          }
        >
          <SaveDialogFooter dialog={dialog} label="Aggiungi" />
        </BudgetForm>
      </Dialog>
    </>
  );
};
