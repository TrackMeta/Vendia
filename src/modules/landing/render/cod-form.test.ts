import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createClassicTemplate } from "../defaults";
import type { LandingRenderData } from "../types";
import { CodForm } from "./cod-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

describe("formulario de pedido", () => {
  it("los selectores de ubicación no están dentro de un <label> (al tocar una opción se reabría Departamento)", () => {
    const data = {
      landingId: "", pixelId: null, tiktokPixel: null, productId: "p", storeName: "T", storeSlug: "t", landingSlug: "l", whatsapp: null,
      content: createClassicTemplate(),
      product: { name: "P", description: null, images: [], variantLabel: null, variants: [] },
      offers: [{ id: "o", name: "1 unidad", quantity: 1, price: 79 }],
      shipping: { lima: 0, province: 0 },
    } as unknown as LandingRenderData;
    const html = renderToStaticMarkup(createElement(CodForm, { data, preview: true }));
    expect(html.match(/role="combobox"/g)).toHaveLength(3);
    for (const label of html.match(/<label[\s\S]*?<\/label>/g) ?? []) expect(label).not.toContain('role="combobox"');
  });
});
