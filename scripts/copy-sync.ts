import { copySyncReport, REORDER_CONFIRMATION, syncCopy } from "./lib/copy";

// Genera desde docs/14-copy-y-textos.md el catálogo de servidor y el subconjunto de cliente. Si una
// lista trae las mismas piezas en otro orden no escribe nada hasta que se la confirme por su código
// en `COPY_SYNC_REORDERED` (ADR-128). Nunca pregunta: lo corren agentes sin terminal.

const report = copySyncReport(syncCopy({ confirmed: process.env[REORDER_CONFIRMATION] }));
process.stderr.write(report.err);
process.stdout.write(report.out);
process.exitCode = report.code;
