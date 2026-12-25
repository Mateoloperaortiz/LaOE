import type { listCommitteeLog } from "@/modules/permanence";
import { todayKey } from "@/shared/lib/dates";
import { Button } from "@/shared/ui/Button";
import { Field, TextArea, TextInput } from "@/shared/ui/Field";

type Answers = Awaited<ReturnType<typeof listCommitteeLog>>[number]["answers"];

/** Un formato de la bitácora: el plan del mes, con lo ya escrito, o una reunión, con su fecha. */
export function EntryForm({
  id,
  title,
  submit,
  action,
  target,
  questions,
  answers,
  dateLabel,
}: {
  id: string;
  title: string;
  submit: string;
  action: (data: FormData) => Promise<void>;
  target: Record<string, string>;
  questions: string[];
  answers?: Answers | undefined;
  dateLabel?: string;
}) {
  return (
    <form action={action} className="flex flex-col gap-3">
      <h2 className="text-display-md">{title}</h2>
      {Object.entries(target).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {dateLabel ? (
        <Field id={`${id}-fecha`} label={dateLabel}>
          <TextInput
            id={`${id}-fecha`}
            name="occurredOn"
            type="date"
            required
            defaultValue={todayKey()}
          />
        </Field>
      ) : null}
      {questions.map((question, index) => (
        <Field key={question} id={`${id}-${index}`} label={question}>
          <TextArea
            id={`${id}-${index}`}
            name="answers"
            rows={2}
            maxLength={4000}
            defaultValue={answers?.find((item) => item.question === question)?.answer}
          />
        </Field>
      ))}
      <Button type="submit" area="operacion" className="self-start">
        {submit}
      </Button>
    </form>
  );
}
