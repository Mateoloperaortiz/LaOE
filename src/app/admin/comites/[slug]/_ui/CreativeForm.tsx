"use client";

import { useRouter } from "next/navigation";
import { type SubmitEvent, useRef, useState } from "react";
import { t, tList } from "@/shared/copy/client";
import { Button } from "@/shared/ui/Button";
import { uploadReviewFile } from "@/shared/ui/bucket-upload";
import { Field, Select, TextArea, TextInput } from "@/shared/ui/Field";
import { UploadError, uploadErrorMessage } from "@/shared/ui/upload-error";
import { submitCreativeAction } from "../actions";

type Owner =
  | {
      slug: string;
      directors: { id: string; name: string | null }[];
    }
  | {
      editionId: string;
      channelHelp: string;
      submitAction: (editionId: string, raw: unknown) => Promise<{ error?: string }>;
    };

export function CreativeForm(props: Owner & { id: string; maxBytes: number }) {
  const { id: initialId, maxBytes } = props;
  const edition = "editionId" in props;
  const router = useRouter();
  const [id] = useState(initialId);
  const [destination, setDestination] = useState(edition ? "other" : "board");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const [, title, channel, caption, attachment, send] = tList("T-5178");
  const [, feed, director] = tList("T-5186");
  const [board, other, channelName] = tList("T-5181");
  const [progress, fallback] = tList("T-5177");

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size || file.size > maxBytes) {
      setError(t("T-5180"));
      return;
    }
    busy.current = true;
    setLoading(true);
    setError("");
    try {
      const uploadPath = edition
        ? `/api/piezas/subidas/edicion/${props.editionId}`
        : `/api/piezas/subidas/${props.slug}`;
      const uploaded = await uploadReviewFile(file, uploadPath, { id });
      const request = {
        id,
        title: data.get("title"),
        caption: data.get("caption"),
        channel: destination === "other" ? data.get("channel") : null,
        marketingAssignmentId: destination === "feed" ? data.get("director") : undefined,
        file: uploaded,
      };
      const response = edition
        ? await props.submitAction(props.editionId, request)
        : await submitCreativeAction(props.slug, request);
      if (response.error) throw new UploadError(response.error);
      const next = edition
        ? `/app/macroeventos/${props.editionId}/piezas?guardado=pieza`
        : `/admin/comites/${props.slug}?area=comunicacion&guardado=pieza`;
      router.replace(next, { scroll: edition });
      router.refresh();
    } catch (cause) {
      setError(uploadErrorMessage(cause, fallback));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <form method="post" onSubmit={submit}>
      <fieldset disabled={loading} className="grid gap-4 p-4">
        <Field id="pieza-titulo" label={title}>
          <TextInput id="pieza-titulo" name="title" required minLength={2} maxLength={140} />
        </Field>
        {!edition && (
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
        {!edition && destination === "feed" && (
          <Field id="pieza-direccion" label={director}>
            <Select id="pieza-direccion" name="director" required defaultValue="">
              <option value="">{t("T-5187")}</option>
              {props.directors.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {destination === "other" && (
          <Field
            id="pieza-canal"
            label={channelName}
            help={edition ? props.channelHelp : undefined}
          >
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
        <Button type="submit" area={edition ? "mi-oe" : "operacion"} className="justify-self-start">
          {loading ? progress : send}
        </Button>
      </fieldset>
    </form>
  );
}
