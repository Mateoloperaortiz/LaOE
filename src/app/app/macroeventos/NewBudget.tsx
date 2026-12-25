"use client";
import { useState } from "react";
import { tList } from "@/shared/copy/client";
import { editionFinanceAction } from "./actions";
export function NewBudget({ id, edition }: { id: string; edition: string }) {
  const [, name, amount, add, remove, submit] = tList("T-6043");
  const [rows, setRows] = useState([1]);
  return (
    <form
      action={editionFinanceAction}
      className="grid gap-4 rounded-tarjeta bg-superficie p-4 sombra-flota"
    >
      <input type="hidden" name="edition" value={edition} />
      <input type="hidden" name="operation" value="propose" />
      <input type="hidden" name="id" value={id} />
      {rows.map((index, i) => (
        <fieldset key={index} className="grid min-w-0 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label className="grid gap-1">
            {name} {i + 1}
            <input name="name" className="campo w-full" required minLength={2} maxLength={100} />
          </label>
          <label className="grid gap-1">
            {amount}
            <input name="amount" inputMode="decimal" className="campo w-full" required />
          </label>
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
