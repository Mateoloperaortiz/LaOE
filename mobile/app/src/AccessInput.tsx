import type { ComponentRef, Ref } from "react";
import { TextInput, type TextInputProps } from "react-native";
import { Label, useInputStyle } from "./theme";

/** Un campo de las pantallas de acceso, con su título visible. */
export function AccessInput({
  label,
  ...props
}: TextInputProps & { label: string; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const style = useInputStyle();
  return (
    <>
      <Label kind="card">{label}</Label>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        style={{ ...style, minHeight: 50, paddingHorizontal: 14 }}
        {...props}
      />
    </>
  );
}
