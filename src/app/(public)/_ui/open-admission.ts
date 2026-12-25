import { listAdmissionPipelineIds } from "@/modules/crm";
import { findOpenPublicFormForPipelines } from "@/modules/forms";

/** El formulario público de admisión abierto: su enlace y hasta cuándo recibe. */
export type Admission = { slug: string; closesAt: Date | null };

/** El formulario público de admisión abierto, si lo hay (ADR-037). */
export function findOpenAdmission(): Promise<Admission | null> {
  return listAdmissionPipelineIds().then(findOpenPublicFormForPipelines);
}
