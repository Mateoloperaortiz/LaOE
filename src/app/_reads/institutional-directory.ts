import { listInstitutionalDirectory } from "@/modules/crm";

export async function searchInstitutionalDirectory(q: string) {
  const wanted = q.trim().toLowerCase();
  const units = await listInstitutionalDirectory({ publishedOnly: true });
  return units
    .map((unit) => ({
      ...unit,
      people: unit.people.filter((contact) =>
        [unit.name, contact.fullName, contact.role, contact.functions, contact.handles]
          .join(" ")
          .toLowerCase()
          .includes(wanted),
      ),
    }))
    .filter((unit) => unit.people.length > 0);
}
