import type { Metadata } from "next";
import { budgetsResource } from "@/modules/finance/admin";
import { ResourcePage } from "../_kit/ResourcePage";

export const metadata: Metadata = { title: budgetsResource.names.plural };

export default async function Page({ searchParams }: PageProps<"/admin/presupuestos">) {
  return <ResourcePage resource={budgetsResource} searchParams={await searchParams} />;
}
