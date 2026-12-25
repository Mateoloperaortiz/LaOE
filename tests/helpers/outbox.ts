// El drenado de las pruebas vive junto al poller (`src/jobs/testing.ts`); acá queda la puerta por la que
// lo toman integración y E2E.
export { drainOutbox } from "@/jobs/testing";

/** El instante en que el poller ya reintenta un primer fallo: un minuto después (ADR-012). */
export const afterBackoff = (minutes = 2) => new Date(Date.now() + minutes * 60_000);
