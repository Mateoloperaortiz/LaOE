import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsSections } from "@/app/app/ajustes/SettingsSections";

describe("secciones disponibles en Ajustes", () => {
  it("con una sección omitida deja a la vista solo la inicial", () => {
    const props = {
      label: "Ajustes",
      initialSection: "mis-datos",
      sections: [
        { id: "mis-datos", label: "Mis datos" },
        { id: "privacidad", label: "Privacidad" },
      ],
      children: [
        createElement("section", { id: "mis-datos", key: "mis-datos" }, "Datos registrados"),
        null,
        createElement("section", { id: "privacidad", key: "privacidad" }, "Privacidad propia"),
      ],
    };
    const html = renderToStaticMarkup(createElement(SettingsSections, props));
    expect(html).toContain('<div><section id="mis-datos">Datos registrados');
    expect(html).toContain('<div hidden=""><section id="privacidad">Privacidad propia');
  });
});
