/**
 * No puede ser `"pendiente"`, el valor que deja la migración 0001: con ese la casa todavía no pide
 * consentimiento. Vive en su archivo, sin imports, porque la preparación de integración la lee
 * desde un proceso que no puede cargar módulos de solo servidor.
 */
export const TEST_POLICY_VERSION = "prueba-v1";
