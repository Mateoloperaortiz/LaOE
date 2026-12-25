// Aspecto de los controles nativos que las páginas escriben sin pasar por `Field`. El alto, el borde, el
// fondo, la letra y el foco los pone el marco (member.css y admin.css); fuera de un marco no alcanza.

export const controlClass = "px-3 py-2 text-tinta";

export const inputClass = `w-full ${controlClass}`;

// Los campos del acceso. El marco pone el tamaño de la letra; de `text-lg` queda el interlineado, que da el alto.
export const accessInputClass = "px-4 py-3 text-lg";
