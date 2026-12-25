import type { FieldDefinition } from "@/shared/admin-kit/types";

/** Los campos de un recurso, que pueden ser una lista o una función que los lee de la base. */
export async function resourceFields(resource: {
  fields: FieldDefinition[] | (() => Promise<FieldDefinition[]>);
}): Promise<FieldDefinition[]> {
  return typeof resource.fields === "function" ? resource.fields() : resource.fields;
}
