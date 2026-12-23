import { randomUUID } from "node:crypto";
import { test, expect } from "vitest";
import { validateAnswers } from "../src/modules/registrationData.js";
import { type Definition, type Kind } from "../src/modules/formSchema.js";

const cases: [Kind, string[], string[]][] = [
  ["text", ["Nombre"], ["x".repeat(251)]],
  ["long", ["Información"], ["x".repeat(4001)]],
  ["email", ["guest@example.test"], ["sin-arroba"]],
  ["tel", ["+57 300 000 0000"], ["       "]],
  ["identity", ["00123"], ["a!"]],
  ["number", ["12.5"], ["1e9999"]],
  ["radio", ["A"], ["A", "B"]],
  ["multiple", ["A", "B"], ["B", "B"]],
  ["select", ["A"], ["C"]],
  ["date", ["2028-02-29"], ["2027-02-29"]],
  ["time", ["23:59"], ["25:00"]],
  ["accept", ["on"], ["false"]],
];
test.each(cases)(
  "validación de respuestas de tipo %s",
  (type, valid, invalid) => {
    const id = randomUUID();
    const definition: Definition = {
      title: "Formulario",
      description: "",
      instructions: "",
      welcome: "",
      button: "Enviar",
      confirmation: "Gracias",
      primary: "#002244",
      accent: "#335577",
      logo: "",
      header: "",
      fields: [
        { id, type, options: ["A", "B"], label: "Campo", required: true },
      ],
    };
    expect(validateAnswers(definition, { [id]: valid })).toBe(true);
    expect(validateAnswers(definition, { [id]: invalid })).toBe(false);
    expect(validateAnswers(definition, {})).toBe(false);
    expect(
      validateAnswers(definition, { [id]: valid, [randomUUID()]: valid }),
    ).toBe(false);
    definition.fields[0]!.required = false;
    expect(validateAnswers(definition, {})).toBe(true);
  },
);
