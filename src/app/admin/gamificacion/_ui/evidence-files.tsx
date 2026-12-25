import { downloadHref } from "@/app/_lib/download";
import { AppLink as Link } from "@/shared/ui/AppLink";
import { type EvidenceFile, evidenceUnavailableReason } from "./delivery-labels";

/** Los archivos de una entrega, para descargar. Es función y no componente para que los enlaces
 *  queden en el árbol de la página. */
export function evidenceFiles(
  files: readonly EvidenceFile[],
  back: string,
  { className, shortName = false }: { className: string; shortName?: boolean },
) {
  if (files.length === 0) return null;
  return (
    <ul className={className}>
      {files.map((file) => {
        const unavailable = evidenceUnavailableReason(file);
        return (
          <li key={file.id}>
            {unavailable ? (
              <span className="text-tinta-suave">{unavailable}</span>
            ) : (
              <Link
                href={downloadHref(`/api/retos/evidencia/${file.id}`, back)}
                className="underline"
              >
                {shortName ? file.objectKey.split("/").pop() : file.objectKey}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
