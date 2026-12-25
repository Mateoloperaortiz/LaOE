"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useState } from "react";
import { t, tList } from "@/shared/copy/client";
import { Button } from "@/shared/ui/Button";
import { uploadReviewFile } from "@/shared/ui/bucket-upload";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { UploadError } from "@/shared/ui/upload-error";
import { pickedFile, useReviewSubmit } from "./use-review-submit";

/** Pedir el aval de una pieza. Sin `directors` es la de una edición, que siempre sale por otro canal. */
export function CreativeForm({
  id: initialId,
  maxBytes,
  uploadPath,
  successPath,
  submitAction,
  directors,
  channelHelp,
}: {
  id: string;
  maxBytes: number;
  uploadPath: string;
  successPath: string;
  submitAction: (raw: unknown) => Promise<{ error?: string }>;
  directors?: { id: string; name: string | null }[];
  channelHelp?: string;
}) {
  const router = useRouter();
  const [id] = useState(initialId);
  const [destination, setDestination] = useState(directors ? "board" : "other");
  const [, title, channel, caption, attachment, send] = tList("T-5178");
  const [, feed, director] = tList("T-5186");
  const [board, other, channelName] = tList("T-5181");
  const [progress, fallback] = tList("T-5177");
  const { loading, error, fail, run } = useReviewSubmit(fallback);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = pickedFile(data, "file", maxBytes);
    if (!file) return fail(t("T-5180"));
    await run(async () => {
      const uploaded = await uploadReviewFile(file, uploadPath, { id });
      const response = await submitAction({
        id,
        title: data.get("title"),
        caption: data.get("caption"),
        channel: destination === "other" ? data.get("channel") : null,
        marketingAssignmentId: destination === "feed" ? data.get("director") : undefined,
        file: uploaded,
      });
      if (response.error) throw new UploadError(response.error);
      router.replace(successPath, { scroll: !directors });
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit}>
      <fieldset disabled={loading} className="grid gap-4 p-4">
        <Field id="pieza-titulo" label={title}>
          <TextInput id="pieza-titulo" name="title" required minLength={2} maxLength={140} />
        </Field>
        {directors && (
          <Field id="pieza-destino" label={channel}>
            <Select
              id="pieza-destino"
              name="destination"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="board">{board}</option>
              <option value="feed">{feed}</option>
              <option value="other">{other}</option>
            </Select>
          </Field>
        )}
        {directors && destination === "feed" && (
          <Field id="pieza-direccion" label={director}>
            <Select id="pieza-direccion" name="director" required defaultValue="">
              <option value="">{t("T-5187")}</option>
              {directors.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {destination === "other" && (
          <Field id="pieza-canal" label={channelName} help={channelHelp}>
            <TextInput id="pieza-canal" name="channel" required minLength={2} maxLength={120} />
          </Field>
        )}
        <Field id="pieza-texto" label={caption}>
          <TextArea id="pieza-texto" name="caption" rows={4} maxLength={20000} />
        </Field>
        <Field id="pieza-archivo" label={attachment} help={t("T-5180")}>
          <TextInput id="pieza-archivo" type="file" name="file" required />
        </Field>
        {error && <p role="alert">{error}</p>}
        <Button
          type="submit"
          area={directors ? "operation" : "mi-oe"}
          className="justify-self-start"
        >
          {loading ? progress : send}
        </Button>
      </fieldset>
    </form>
  );
}
