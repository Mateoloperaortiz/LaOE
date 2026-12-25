/** Una palabra de los juegos: NFC conserva la Ñ descompuesta; solo pierden la tilde las vocales. */
export function normalizeGameWord(value: string): string {
  return value
    .trim()
    .normalize("NFC")
    .toUpperCase()
    .replace(
      /[ÁÉÍÓÚÜ]/g,
      (letter) => ({ Á: "A", É: "E", Í: "I", Ó: "O", Ú: "U", Ü: "U" })[letter] ?? letter,
    );
}
