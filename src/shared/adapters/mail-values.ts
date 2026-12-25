// Los valores del correo que también leen la configuración y las etiquetas, sin cargar los SDK.

export const MAIL_PROVIDERS = ["console", "resend", "ses"] as const;
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

/**
 * Por qué el proveedor no aceptó un correo por cuota: una ráfaga que no cedió con los reintentos,
 * el cupo del día o el del mes.
 */
export const QUOTA_REASONS = ["BURST", "DAILY", "MONTHLY"] as const;
export type QuotaReason = (typeof QUOTA_REASONS)[number];
