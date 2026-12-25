import { t } from "./copy";
import { Button, ErrorText } from "./theme";

export function LoadError({ error, retry }: { error: string | null; retry: () => void }) {
  return (
    <>
      <ErrorText text={error} />
      <Button label={t("T-245")} onPress={retry} />
    </>
  );
}
