"use client";
import { useState } from "react";
import { tList } from "@/shared/copy/client";
import { HiddenFields } from "@/shared/ui/HiddenFields";
import { LabeledInput } from "./_ui/LabeledInput";
import { editionFinanceAction } from "./actions";
export function NewBudget({ id, edition }: { id: string; edition: string }) {
  const [, name, amount, add, remove, submit] = tList("T-6043");
  const [rows, setRows] = useState([1]);
  return (
    <form
      action={editionFinanceAction}
      className="grid gap-4 rounded-tarjeta bg-superficie p-4 sombra-flota"
    >
      <HiddenFields values={{ edition, operation: "propose", id }} />
      {rows.map((index, i) => (
        <fieldset key={index} className="grid min-w-0 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <LabeledInput
            label={
              <>
                {name} {i + 1}
              </>
            }
            name="name"
            required
            minLength={2}
            maxLength={100}
          />
          <LabeledInput label={amount} name="amount" inputMode="decimal" required />
          {rows.length > 1 && (
            <button
              type="button"
              className="boton-secundario"
              onClick={() => setRows((old) => old.filter((key) => key !== index))}
            >
              {remove} {i + 1}
            </button>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        {rows.length < 50 && (
          <button
            type="button"
            className="boton-secundario"
            onClick={() => setRows((old) => [...old, Math.max(...old) + 1])}
          >
            {add}
          </button>
        )}
        <button className="boton-primario" type="submit">
          {submit}
        </button>
      </div>
    </form>
  );
}
