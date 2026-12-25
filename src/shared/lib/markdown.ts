import { type Options as FromMarkdownOptions, fromMarkdown } from "mdast-util-from-markdown";
import remarkGfm from "remark-gfm";

/**
 * Sintaxis única de Markdown para la cartelera (`Markdown`) y el validador de avisos de comité
 * (ADR-202, ADR-210): lo que la cartelera pinta es lo que se analiza al guardar.
 */
export const MARKDOWN_REMARK_PLUGINS = [remarkGfm] as const;

/** El HTML embebido se descarta al pintar. */
export const MARKDOWN_SKIP_HTML = true as const;

interface ProcessorData {
  micromarkExtensions?: FromMarkdownOptions["extensions"];
  fromMarkdownExtensions?: FromMarkdownOptions["mdastExtensions"];
  [key: string]: unknown;
}

/**
 * Las extensiones de análisis de los mismos plugins que recibe `react-markdown`, según el contrato
 * de `remark-parse`.
 */
function syntaxOptionsFromPlugins(): FromMarkdownOptions {
  const store: ProcessorData = {};
  const processor = {
    data(key?: string, ...rest: unknown[]) {
      if (key === undefined) return store;
      if (rest.length > 0) {
        store[key] = rest[0];
        return processor;
      }
      return store[key];
    },
  };
  for (const plugin of MARKDOWN_REMARK_PLUGINS) {
    (plugin as (this: typeof processor) => void).call(processor);
  }
  return {
    extensions: store.micromarkExtensions ?? [],
    mdastExtensions: store.fromMarkdownExtensions ?? [],
  };
}

const markdownSyntax = syntaxOptionsFromPlugins();
const HTML_IMAGE_TAG = /<\s*(?:img|picture|svg)\b/i;

function containsImageNode(node: object): boolean {
  if (!("type" in node) || typeof node.type !== "string") return false;
  if (node.type === "image" || node.type === "imageReference") return true;
  if (node.type === "html" && "value" in node && typeof node.value === "string") {
    const withoutComments = node.value.replace(/<!--[\s\S]*?-->/g, "");
    if (HTML_IMAGE_TAG.test(withoutComments)) return true;
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.some(
      (child): boolean => typeof child === "object" && child !== null && containsImageNode(child),
    );
  }
  return false;
}

/**
 * Si un cuerpo Markdown trae una imagen que la cartelera pintaría o una etiqueta HTML de imagen
 * (`<img>`, `<picture>`, `<svg>`).
 */
export function hasMarkdownImage(source: string): boolean {
  if (!source.includes("!") && !source.includes("<")) return false;
  return containsImageNode(fromMarkdown(source, markdownSyntax));
}
