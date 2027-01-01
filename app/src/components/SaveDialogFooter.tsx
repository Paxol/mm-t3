import { FC, PropsWithChildren } from "react";
import { IoReload } from "react-icons/io5";

import type { SaveDialog } from "~/utils/useSaveDialog";
import { TwButton } from "./TwButton";

type SaveDialogFooterProps = {
  dialog: SaveDialog;
  /** Text of the button that saves. */
  label: string;
  destructive?: boolean;
  /** Leave it out inside a form: the button submits it. */
  onConfirm?: () => void;
};

/** Error and buttons of a dialog that saves. Children go on the left side. */
export const SaveDialogFooter: FC<PropsWithChildren<SaveDialogFooterProps>> = ({
  dialog,
  label,
  destructive,
  onConfirm,
  children,
}) => (
  <>
    {dialog.error && (
      <div
        role="alert"
        className="mt-2 rounded-md border border-red-500/80 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300"
      >
        {dialog.error}
      </div>
    )}

    <div className="mt-4 flex items-center gap-2">
      {children}
      <div className="flex-1" />
      <TwButton
        variant="secondary"
        type="button"
        disabled={dialog.isSaving}
        onClick={dialog.dismiss}
      >
        Annulla
      </TwButton>
      <TwButton
        variant={destructive ? "destructive" : "default"}
        type={onConfirm ? "button" : "submit"}
        disabled={dialog.isSaving}
        onClick={onConfirm}
      >
        {dialog.isSaving && <IoReload className="mr-2 h-4 w-4 animate-spin" />}
        {label}
      </TwButton>
    </div>
  </>
);
