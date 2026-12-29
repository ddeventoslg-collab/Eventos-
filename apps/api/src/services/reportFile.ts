import { strToU8, zipSync } from "fflate";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type Cell = string | number;
const xml = (value: string) =>
  Array.from(value)
    .filter((c) => c.charCodeAt(0) >= 32 || "\t\n\r".includes(c))
    .join("")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
function spreadsheet(table: Cell[][]) {
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const links = (type: string, target: string) =>
    strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
        rel +
        "/" +
        type +
        '" Target="' +
        target +
        '"/></Relationships>',
    );
  const data = table
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((value, j) => {
            const ref = String.fromCharCode(65 + j) + (i + 1);
            return typeof value === "number"
              ? '<c r="' + ref + '"><v>' + value + "</v></c>"
              : '<c r="' +
                  ref +
                  '" t="inlineStr"><is><t xml:space="preserve">' +
                  xml(value) +
                  "</t></is></c>";
          })
          .join("") +
        "</row>",
    )
    .join("");
  return Buffer.from(
    zipSync(
      {
        "[Content_Types].xml": strToU8(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        ),
        "_rels/.rels": links("officeDocument", "xl/workbook.xml"),
        "xl/workbook.xml": strToU8(
          '<workbook xmlns="' +
            main +
            '" xmlns:r="' +
            rel +
            '"><sheets><sheet name="EventFlow" sheetId="1" r:id="rId1"/></sheets></workbook>',
        ),
        "xl/_rels/workbook.xml.rels": links(
          "worksheet",
          "worksheets/sheet1.xml",
        ),
        "xl/worksheets/sheet1.xml": strToU8(
          '<worksheet xmlns="' +
            main +
            '"><cols><col min="1" max="12" width="28" customWidth="1"/></cols><sheetData>' +
            data +
            "</sheetData></worksheet>",
        ),
      },
      { level: 3 },
    ),
  );
}
async function pdf(title: string, table: Cell[][], header: Cell[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(font.getCharacterSet());
  const clean = (s: string) =>
    Array.from(s.replace(/\s+/g, " "), (x) =>
      supported.has(x.codePointAt(0)!) ? x : "?",
    ).join("");
  const blue = rgb(0.14, 0.24, 0.55);
  let page = doc.addPage([842, 595]),
    y = 544;
  function heading() {
    page.drawText(
      "EventFlow QR   /   " + title + "     ·     " + doc.getPageCount(),
      { x: 26, y: 561, font: bold, size: 16, color: blue },
    );
    y = 541;
  }
  heading();
  const width = 790 / header.length;
  function lines(text: string, w: number) {
    const out: string[] = [];
    let line = "",
      size = 0;
    for (const c of clean(text)) {
      const next = font.widthOfTextAtSize(c, 8);
      if (size + next > w - 7) {
        out.push(line);
        line = "";
        size = 0;
      }
      line += c;
      size += next;
    }
    return [...out, line];
  }
  const labels = header.map((v) => lines(String(v), width));
  function draw(parts: string[][], w: number, highlight = false) {
    const n = Math.max(...parts.map((p) => p.length));
    for (let i = 0; i < n; i++) {
      if (y < 35) {
        page = doc.addPage([842, 595]);
        heading();
        if (!highlight) draw(labels, width, true);
      }
      if (highlight)
        page.drawRectangle({
          x: 26,
          y: y - 3,
          width: 790,
          height: 11,
          color: blue,
        });
      parts.forEach((p, j) =>
        page.drawText(p[i] ?? "", {
          x: 29 + j * w,
          y,
          font,
          size: 8,
          color: highlight ? rgb(1, 1, 1) : rgb(0.1, 0.16, 0.25),
        }),
      );
      y -= 11;
    }
    page.drawLine({
      start: { x: 26, y: y + 6 },
      end: { x: 816, y: y + 6 },
      color: rgb(0.84, 0.87, 0.94),
      thickness: 0.4,
    });
    y -= 5;
  }
  for (const row of table) {
    if (row === header) draw(labels, width, true);
    else if (row.length !== header.length)
      draw([lines(row.join("   ·   "), 790)], 790);
    else
      draw(
        row.map((v) => lines(String(v), width)),
        width,
      );
  }
  return Buffer.from(await doc.save());
}
export async function reportFile(
  format: string,
  title: string,
  meta: string[],
  header: string[],
  rows: Cell[][],
) {
  const table: Cell[][] = [
    ["EventFlow QR", title, meta[0]!, "Generado UTC", meta[1]!],
    ["Inicio desde", meta[2]!, "Hasta", meta[3]!, "Estado", meta[4] || "Todos"],
    ["Eventos", meta[5] || "Sin coincidencias"],
    header,
    ...rows,
  ];
  if (format === "xlsx")
    return {
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      bytes: spreadsheet(table),
    };
  if (format === "pdf")
    return { mime: "application/pdf", bytes: await pdf(title, table, header) };
  const cell = (x: Cell) =>
    '"' +
    String(x)
      .replace(/^[\s\uFEFF]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return {
    mime: "text/csv; charset=utf-8",
    bytes: Buffer.from(
      "\uFEFF" + table.map((row) => row.map(cell).join(";")).join("\r\n"),
    ),
  };
}
