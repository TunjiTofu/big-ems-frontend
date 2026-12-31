import { deflateSync } from "node:zlib";

/** Small, real files made in memory, so that previews and downloads work without any test documents. */
export type Bytes = Uint8Array<ArrayBuffer>;
const encoder = new TextEncoder();
export const toBytes = (text: string): Bytes => encoder.encode(text);

const LINES_PER_PAGE = 38;
function wrap(text: string, width = 88): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (`${line} ${word}`.trim().length > width) {
      lines.push(line);
      line = word;
    } else line = `${line} ${word}`.trim();
  }
  return [...lines, line];
}
/** Plain letters only: the built-in PDF fonts have no naira sign. */
const pdfText = (text: string) => text.replaceAll("₦", "NGN ").replace(/[^\x20-\x7e]/g, "-").replace(/[\\()]/g, (sign) => `\\${sign}`);

export function makePdf(title: string, paragraphs: string[]): Bytes {
  const lines = paragraphs.flatMap((paragraph) => [...wrap(paragraph), ""]);
  const pages: string[][] = [];
  for (let start = 0; start < Math.max(lines.length, 1); start += LINES_PER_PAGE) pages.push(lines.slice(start, start + LINES_PER_PAGE));
  const objects: string[] = [];
  const kids = pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((page, index) => {
    const heading = index === 0 ? `BT /F1 18 Tf 56 780 Td (${pdfText(title)}) Tj ET\n` : "";
    const body = page.map((line, row) => `BT /F1 11 Tf 56 ${744 - row * 18} Td (${pdfText(line)}) Tj ET`).join("\n");
    const stream = `${heading}${body}`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let file = "%PDF-1.4\n";
  const starts = objects.map((object, index) => {
    const start = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("")}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`;
  return toBytes(file);
}

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return ~crc >>> 0;
}
/** A plain picture: bands of blue, like a sky over a floor. */
export function makePng(width = 480, height = 320): Bytes {
  const rows = new Uint8Array(height * (1 + width * 3));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * (1 + width * 3) + 1 + x * 3;
      const isFloor = y > height * 0.7;
      const isDoor = x > width * 0.42 && x < width * 0.58 && y > height * 0.35 && y < height * 0.85;
      rows.set(isDoor ? [0, 35, 67] : isFloor ? [213, 221, 230] : [134 - Math.round((y / height) * 60), 204 - Math.round((y / height) * 60), 240], at);
    }
  }
  const chunk = (type: string, data: Uint8Array) => {
    const body = new Uint8Array(4 + data.length);
    body.set(toBytes(type));
    body.set(data, 4);
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(body, 4);
    view.setUint32(8 + data.length, crc32(body));
    return out;
  };
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array())];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}
