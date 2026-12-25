import type { ConsolePanelData } from "../../../../src/shared/lib/mobile-logistics";

function html(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

export async function printAttendance({
  heading,
  summary,
  columns,
  rows,
}: ConsolePanelData["print"]) {
  const { printAsync } = await import("expo-print");
  const tableRows = rows
    .map((r) => `<tr>${r.map((c) => `<td>${html(c)}</td>`).join("")}</tr>`)
    .join("");
  await printAsync({
    html: `<!doctype html><html lang="es"><meta charset="utf-8"><style>body{font:13px system-ui;color:#001f3e}h1{font-size:24px}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:7px;border-bottom:1px solid #bbb}tr{break-inside:avoid}</style><h1>${html(heading)}</h1><p>${html(summary)}</p><table><thead><tr>${columns.map((c) => `<th>${html(c)}</th>`).join("")}</tr></thead><tbody>${tableRows}</tbody></table></html>`,
  });
}
