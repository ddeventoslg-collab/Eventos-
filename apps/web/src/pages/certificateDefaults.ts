import type { Design, Layer } from "../../../api/src/modules/certificateDesign";
export type Template = {
  title: string;
  revision: number;
  series?: string;
  design: Design;
};
export const text = (
  value: string,
  y: number,
  size: number,
  color = "#203051",
  bold = false,
): Layer => ({
  type: "Texto",
  x: 6,
  y,
  w: 88,
  h: 11,
  text: value,
  size,
  color,
  bold,
  font: "Helvetica",
  align: "center",
  src: "",
});
export function blank(): Template {
  return {
    title: "Certificado institucional",
    revision: 0,
    design: {
      width: 297,
      height: 210,
      background: "",
      layers: [
        text("{{organizacion}}", 6, 16, "#4858bf", true),
        text("Certificado de {{tipo}}", 21, 36, "#18284c", true),
        text("Se otorga a", 34, 15),
        { ...text("{{nombre}}", 45, 34, "#384abd", true), font: "Times" },
        text("Por su intervención en {{evento}}", 60, 18),
        text(
          "{{fecha}}   ·   Intensidad de {{horas}} horas   ·   Asistencia {{asistencia}}",
          74,
          13,
        ),
      ],
    },
  };
}
