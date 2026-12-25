type Props = {
  text: string;
  /** Cuántas palabras finales van en el color de acento (recurso de portada, no de interfaz). */
  accentCount?: number;
  accentClass?: string;
};

// Título con las últimas palabras en otro color de la paleta, como en los carteles del manual.
export function TituloAcentuado({ text, accentCount = 2, accentClass = "text-oe-orange" }: Props) {
  const words = text.trim().split(/\s+/);
  const splitAt = Math.max(0, words.length - accentCount);
  const plainText = words.slice(0, splitAt).join(" ");
  const accentText = words.slice(splitAt).join(" ");
  return (
    <>
      {plainText ? (
        <>
          <span>{plainText}</span>
          <br />
        </>
      ) : null}
      <span className={accentClass}>{accentText}</span>
    </>
  );
}
