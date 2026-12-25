import { TextInput, type TextInputProps } from "react-native";
import { useColors } from "../theme";

export function DeliveryInput({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <TextInput
      accessibilityLabel={label}
      style={{
        backgroundColor: c.surface,
        color: c.ink,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 12,
        minHeight: 48,
        padding: 12,
        fontFamily: "Jakarta",
      }}
      {...props}
    />
  );
}
