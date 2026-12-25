import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { listMedia, MEDIA_LIMITS, type MediaRow } from "@/modules/content";
import { MediaUploader } from "@/modules/content/components/MediaUploader";
import { requireAdminActor } from "@/modules/identity";
import { buildHref, Pagination, ResourcePanel, ResourceTable } from "@/shared/admin-kit";
import type { Column } from "@/shared/admin-kit/types";
import { t, tList } from "@/shared/copy";
import { formatDateTime } from "@/shared/lib/dates";
import { mediaUrl } from "@/shared/lib/media";
import { pageCount } from "@/shared/lib/pages";
import {
  LIBRARY_PAGE_SIZE,
  LibraryHeader,
  LibrarySearch,
  readLibraryQuery,
} from "../_kit/UploadLibrary";

// Pantalla a medida y no un recurso del kit (ADR-017): el archivo sube directo al bucket.

const [plural] = tList("T-334");

export const metadata: Metadata = { title: plural };
const BASE = "/admin/medios";

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function columns(): Column<MediaRow>[] {
  const [file, size, dimensions, status, uploadedAt] = tList("T-364");
  const [processing, ready, failed] = tList("T-358");
  return [
    {
      key: "file",
      label: file,
      render: (row) =>
        row.status === "READY"
          ? { text: row.originalFilename, href: mediaUrl(row.id, 480) }
          : row.originalFilename,
    },
    { key: "size", label: size, render: (row) => formatBytes(row.byteSize) },
    {
      key: "dimensions",
      label: dimensions,
      render: (row) => (row.width && row.height ? `${row.width} × ${row.height}` : null),
    },
    {
      key: "status",
      label: status,
      render: (row) => {
        if (row.status === "READY") return { text: ready, badge: "azul" };
        if (row.status === "FAILED") {
          return { text: row.error ? `${failed}: ${row.error}` : failed, badge: "naranja" };
        }
        return { text: processing, badge: "sky" };
      },
    },
    { key: "createdAt", label: uploadedAt, render: (row) => formatDateTime(row.createdAt) },
  ];
}

export default async function MediaPage({ searchParams }: PageProps<"/admin/medios">) {
  await requireAdminActor(BASE);
  const params = await searchParams;
  const { q, page } = readLibraryQuery(params);
  const { rows, total } = await listMedia({ q, page, pageSize: LIBRARY_PAGE_SIZE });
  const totalPages = pageCount(total, LIBRARY_PAGE_SIZE);
  const uploading = params.nuevo === "1";
  const hrefFor = (target: number, extra: Record<string, string> = {}) =>
    buildHref(BASE, { ...extra, q, pagina: target > 1 ? String(target) : "" });
  if (page > totalPages) redirect(hrefFor(totalPages, uploading ? { nuevo: "1" } : {}));
  return (
    <div className="admin-page flex min-w-0 flex-col gap-6">
      <LibraryHeader
        title={plural}
        description={t("T-1473")}
        uploadLabel={t("T-356")}
        uploadHref={hrefFor(page, { nuevo: "1" })}
      />
      {params.subido === "1" ? (
        <output className="admin-notice text-sm font-semibold">{t("T-360")}</output>
      ) : null}
      <LibrarySearch id="media-search" label={t("T-1472")} basePath={BASE} q={q} />
      <p className="text-sm text-tinta-suave">{t("T-1423", { n: total })}</p>
      <ResourceTable
        columns={columns()}
        rows={rows}
        labels={{ edit: t("T-252"), empty: q ? t("T-256") : t("T-1471") }}
      />
      <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
      {uploading ? (
        <ResourcePanel title={t("T-356")} closeHref={hrefFor(page)} closeLabel={t("T-291")}>
          <MediaUploader
            successHref={hrefFor(1, { subido: "1" })}
            allowedTypes={[...MEDIA_LIMITS.types]}
            minBytes={MEDIA_LIMITS.minBytes}
            maxBytes={MEDIA_LIMITS.maxBytes}
            labels={{
              button: t("T-356"),
              help: t("T-357"),
              uploading: t("T-359"),
              done: t("T-360"),
              errorType: t("T-361"),
              errorSize: t("T-362"),
              errorUpload: t("T-363"),
              visibility: t("T-365"),
              visibilityOptions: tList("T-366"),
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
