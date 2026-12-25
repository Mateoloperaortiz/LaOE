import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  DOCUMENT_KINDS,
  DOCUMENT_MAX_BYTES,
  DOCUMENT_MIN_BYTES,
  listDocuments,
} from "@/modules/content";
import { DocumentUploader } from "@/modules/content/components/DocumentUploader";
import { requireAdminActor } from "@/modules/identity";
import { buildHref, Pagination, ResourcePanel } from "@/shared/admin-kit";
import { t, tLabels, tList } from "@/shared/copy";
import { pageCount } from "@/shared/lib/pages";
import {
  LIBRARY_PAGE_SIZE,
  LibraryHeader,
  LibrarySearch,
  readLibraryQuery,
} from "../_kit/UploadLibrary";
import { DocumentsTable } from "./_ui/DocumentsTable";

const [plural] = tList("T-425");
const BASE = "/admin/documentos";

export const metadata: Metadata = { title: plural };

export default async function DocumentsPage({ searchParams }: PageProps<"/admin/documentos">) {
  await requireAdminActor(BASE);
  const params = await searchParams;
  const { q, page } = readLibraryQuery(params);
  const { rows, total } = await listDocuments({ q, page, pageSize: LIBRARY_PAGE_SIZE });
  const totalPages = pageCount(total, LIBRARY_PAGE_SIZE);
  const uploading = params.nuevo === "1";
  const hrefFor = (target: number, { upload = false } = {}) =>
    buildHref(BASE, {
      q,
      pagina: target > 1 ? String(target) : "",
      nuevo: upload ? "1" : "",
    });
  if (page > totalPages) redirect(hrefFor(totalPages, { upload: uploading }));
  return (
    <div className="admin-page flex min-w-0 flex-col gap-6">
      <LibraryHeader
        title={plural}
        description={t("T-1461")}
        uploadLabel={t("T-1460")}
        uploadHref={hrefFor(page, { upload: true })}
      />
      <LibrarySearch id="document-search" label={t("T-1463")} basePath={BASE} q={q} />
      <p className="text-sm text-tinta-suave">{t("T-1423", { n: total })}</p>
      <DocumentsTable rows={rows} empty={q ? t("T-256") : t("T-1462")} />
      <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
      {uploading ? (
        <ResourcePanel title={t("T-1460")} closeHref={hrefFor(page)} closeLabel={t("T-291")}>
          <DocumentUploader
            kindCodes={DOCUMENT_KINDS}
            minBytes={DOCUMENT_MIN_BYTES}
            maxBytes={DOCUMENT_MAX_BYTES}
            labels={{
              fields: tList("T-494"),
              kinds: { ...tLabels("T-394", DOCUMENT_KINDS) },
              audiences: tList("T-339"),
              help: t("T-1465"),
              uploading: t("T-359"),
              done: t("T-1292"),
              errorType: t("T-501"),
              errorSize: t("T-519"),
              errorUpload: t("T-518"),
              errorTitle: t("T-1464"),
              submit: t("T-1460"),
              errorFile: t("T-1466"),
              chooseFile: t("T-1485"),
              noFile: t("T-1486"),
              replaceFile: t("T-1488"),
              removeFile: t("T-1489"),
            }}
          />
        </ResourcePanel>
      ) : null}
    </div>
  );
}
