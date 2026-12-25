const ESTRELLA_RADII = [
  50, 30, 47, 28, 50, 31, 46, 27, 49, 32, 50, 29, 48, 30, 50, 28, 47, 31, 49, 30,
];

function estrellaPoints(): string {
  return ESTRELLA_RADII.map((radius, index) => {
    const angle = (Math.PI * 2 * index) / ESTRELLA_RADII.length - Math.PI / 2;
    return `${(50 + radius * Math.cos(angle)).toFixed(2)},${(50 + radius * Math.sin(angle)).toFixed(2)}`;
  }).join(" ");
}

function espiralPath(): string {
  const points: string[] = [];
  for (let theta = 0; theta <= Math.PI * 5.2; theta += 0.16) {
    const radius = 3 + theta * 2.8;
    points.push(
      `${(50 + radius * Math.cos(theta)).toFixed(2)} ${(50 + radius * Math.sin(theta)).toFixed(2)}`,
    );
  }
  return `M ${points.join(" L ")}`;
}
// Mismas siluetas del manual en el SVG web y en el lienzo nativo.
export const emblemPaths = {
  estrella: { d: `M ${estrellaPoints()} Z`, strokeWidth: 0 },
  destello: { d: "M50 0 Q54 46 100 50 Q54 54 50 100 Q46 54 0 50 Q46 46 50 0 Z", strokeWidth: 0 },
  barras: { d: "M8 72L40 28H56L24 72Z M44 72L76 28H92L60 72Z", strokeWidth: 0 },
  bucle: {
    d: "M2 62 C 18 18, 46 18, 50 50 C 54 82, 28 88, 34 56 C 40 24, 70 22, 98 42",
    strokeWidth: 7,
  },
  espiral: { d: espiralPath(), strokeWidth: 5 },
};
export type EmblemElement = keyof typeof emblemPaths;
