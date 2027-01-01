import { Suspense, useCallback, useEffect, useState } from "react";
import type { NextPage } from "next";
import Head from "next/head";
import dayjs from "dayjs";
import { useSetAtom } from "jotai";
import { MdDeleteOutline } from "react-icons/md";

import { api, type RouterOutputs } from "~/utils/api";
import { useSaveDialog } from "~/utils/useSaveDialog";
import { AddApiKeyDialog } from "~/components/ApiKeyDialogs/AddApiKeyDialog";
import { DeleteApiKeyDialog } from "~/components/ApiKeyDialogs/DeleteApiKeyDialog";
import { Card } from "~/components/Card";
import { Dialog } from "~/components/Dialog";
import { fabAtom } from "~/components/FabContainer";
import { Loader } from "~/components/Loader";
import { PageLayout } from "~/components/PageLayout";
import { TwButton } from "~/components/TwButton";
import { Badge } from "~/components/ui/badge";

type ApiKey = RouterOutputs["apiKeys"]["get"][number];

const ApiKeysPage: NextPage = () => {
  const setFab = useSetAtom(fabAtom);

  useEffect(() => setFab({ type: "none" }), [setFab]);

  return (
    <>
      <Head>
        <title>Chiavi API - UMoney - Traccia le tue finanze</title>
        <meta name="description" content="UMoney - Traccia le tue finanze" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <PageLayout name="Chiavi API" protectedPage>
        <div className="mx-auto max-w-2xl">
          <div className="flex flex-col items-start gap-4 mb-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground">
              Le chiavi API permettono ad altre applicazioni di leggere e
              modificare i tuoi dati. Non condividerle con nessuno.
            </p>
            <div className="shrink-0">
              <AddApiKeyDialog />
            </div>
          </div>

          <Suspense fallback={<Loader className="mt-16" />}>
            <ApiKeysList />
          </Suspense>
        </div>
      </PageLayout>
    </>
  );
};

export default ApiKeysPage;

const getName = (apiKey: ApiKey) => apiKey.name ?? "Senza nome";

const ApiKeysList = () => {
  const { data: apiKeys } = api.apiKeys.get.useQuery();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toDelete, setToDelete] = useState<ApiKey>();
  const deleteDialog = useSaveDialog(
    useCallback(() => setDeleteOpen(false), []),
  );

  return (
    <>
      {apiKeys?.length === 0 && (
        <Card className="items-center py-8 text-center">
          Non hai ancora creato nessuna chiave API
        </Card>
      )}

      <ul className="flex flex-col gap-3">
        {apiKeys?.map((apiKey) => {
          const expires = dayjs(apiKey.expires);
          const expired = expires.isBefore(dayjs());

          return (
            <li key={apiKey.id}>
              <Card
                direction="horizontal"
                className="items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">
                      {getName(apiKey)}
                    </span>
                    {expired && <Badge variant="destructive">Scaduta</Badge>}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {expired ? "Scaduta il" : "Scade il"}{" "}
                    {expires.format("DD/MM/YYYY")}
                  </div>
                </div>

                <TwButton
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={`Elimina ${getName(apiKey)}`}
                  title="Elimina"
                  onClick={() => {
                    setToDelete(apiKey);
                    setDeleteOpen(true);
                  }}
                >
                  <MdDeleteOutline className="h-5 w-5" />
                </TwButton>
              </Card>
            </li>
          );
        })}
      </ul>

      <Dialog open={deleteOpen} onClose={deleteDialog.dismiss}>
        {toDelete && (
          <DeleteApiKeyDialog
            id={toDelete.id}
            name={getName(toDelete)}
            dialog={deleteDialog}
          />
        )}
      </Dialog>
    </>
  );
};
