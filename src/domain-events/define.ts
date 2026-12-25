import type { z } from "zod";

// Contratos de los eventos de dominio (ADR-084): un nombre y el esquema de su payload. Viven en
// esta capa neutral, un archivo por módulo productor, porque quien escucha un evento casi nunca
// puede importar a quien lo emite. Aquí no entra nada de módulos ni de la base.
// Los valores de un enum de la base viajan como texto: uno nuevo no debe dejar eventos en dead letter.

export interface DomainEventDefinition<
  Type extends string = string,
  Schema extends z.ZodType = z.ZodType,
> {
  readonly type: Type;
  readonly schema: Schema;
}

export function defineEvent<const Type extends string, Schema extends z.ZodType>(
  type: Type,
  schema: Schema,
): DomainEventDefinition<Type, Schema> {
  return { type, schema };
}

/** Lo que recibe un handler: el payload ya validado contra el contrato. */
export type EventPayload<Definition extends DomainEventDefinition> = z.output<Definition["schema"]>;

export interface DomainEvent {
  type: string;
  payload: Record<string, unknown>;
  /** Con clave, un evento pendiente igual no se duplica. */
  dedupeKey?: string;
}

/** El evento listo para `ctx.emit`. El payload se comprueba al compilar, no al emitir. */
export function eventOf<Schema extends z.ZodType>(
  definition: DomainEventDefinition<string, Schema>,
  payload: z.input<Schema> & Record<string, unknown>,
  options: { dedupeKey?: string } = {},
): DomainEvent {
  return {
    type: definition.type,
    payload,
    ...(options.dedupeKey === undefined ? {} : { dedupeKey: options.dedupeKey }),
  };
}
