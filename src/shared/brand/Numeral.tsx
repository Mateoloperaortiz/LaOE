type Props = {
  value: number | string;
  className?: string;
};

// Numerales de sección del manual: peso ligero y muy grande de la familia de títulos.
export function Numeral({ value, className = "" }: Props) {
  const text = typeof value === "number" ? String(value).padStart(2, "0") : value;
  return (
    <span aria-hidden="true" className={`font-display font-extralight leading-none ${className}`}>
      {text}
    </span>
  );
}
