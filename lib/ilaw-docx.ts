import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lessonHeader, lessonSections, lessonValue } from "./ilaw-format.ts";
import type { IlawContent } from "./learning-workspaces";

function xml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&apos;");
}
function paragraph(value: string, style = "", centered = false) {
  return value.split(/\r?\n/).map(line => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${centered ? '<w:jc w:val="center"/>' : ""}</w:pPr><w:r><w:t xml:space="preserve">${xml(line || " ")}</w:t></w:r></w:p>`).join("");
}
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function wordZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const entries: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const fileName = Buffer.from(name, "utf8"), data = typeof text === "string" ? Buffer.from(text, "utf8") : Buffer.from(text);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6); local.writeUInt32LE(crc, 14);
    local.writeUInt16LE(33, 12);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8); central.writeUInt32LE(crc, 16);
    central.writeUInt16LE(33, 14);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fileName.length, 28); central.writeUInt32LE(offset, 42);
    entries.push(local, fileName, data); directory.push(central, fileName);
    offset += local.length + fileName.length + data.length;
  }
  const central = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...entries, central, end]));
}
function planTable(rows: string[][]) {
  const borders = ["top","left","bottom","right","insideH","insideV"].map(side =>
    '<w:' + side + ' w:val="single" w:sz="4" w:color="A5ADA9"/>').join("");
  const body = rows.map(([label, value]) =>
    '<w:tr><w:tc><w:tcPr><w:tcW w:w="2700" w:type="dxa"/><w:shd w:fill="EEF3F0"/></w:tcPr>' + paragraph(label) +
    '</w:tc><w:tc><w:tcPr><w:tcW w:w="6900" w:type="dxa"/></w:tcPr>' + paragraph(value) + '</w:tc></w:tr>').join("");
  return '<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/><w:tblBorders>' + borders +
    '</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="2700"/><w:gridCol w:w="6900"/></w:tblGrid>' + body + '</w:tbl>';
}

function headerLogo(id: number, name: string, width: number, height: number) {
  const picture = `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <pic:nvPicPr><pic:cNvPr id="0" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="rLogo${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`;
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing>
    <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <wp:extent cx="${width}" cy="${height}"/><wp:docPr id="${id}" name="${name}" descr="${name}"/>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">${picture}</a:graphicData>
      </a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function schoolLetterhead(text: string) {
  const cell = (width: number, inner: string) =>
    '<w:tc><w:tcPr><w:tcW w:w="' + width + '" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>' + inner + '</w:tc>';
  return '<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="1500"/><w:gridCol w:w="6600"/><w:gridCol w:w="1500"/></w:tblGrid><w:tr>' +
    cell(1500, headerLogo(1,"DepEd",864000,324000)) + cell(6600,text) +
    cell(1500, headerLogo(2,"Asuncion National High School",576000,576000)) + '</w:tr></w:tbl>';
}

export function createIlawDocx(plan: IlawContent, teacher: string, status = "draft") {
  const header = lessonHeader(plan, teacher);
  const sections = lessonSections(header.fil);
  let body = schoolLetterhead(paragraph(header.agency, "", true) + paragraph(header.division, "", true)
    + paragraph("ASUNCION NATIONAL HIGH SCHOOL", "Title", true)
    + paragraph(header.name, "Subtitle", true)) + paragraph(plan.title, "Heading1");
  body += planTable(header.rows);
  body += paragraph(status === "ready" ? (header.fil ? "Sinuri ng guro" : "Teacher-reviewed") : (header.fil ? "Burador" : "Draft"));
  plan.sessions.forEach((session, index) => {
    if (index) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    body += paragraph((header.fil ? "Sesyon " : "Session ") + (index + 1), "Heading1");
    for (const section of sections) {
      body += paragraph(section.title, "Heading2");
      body += planTable(section.fields.map(field => [field.label, lessonValue(plan, session, field) || "—"]));
    }
  });
  body += paragraph((header.fil ? "Inihanda ni: " : "Prepared by: ") + teacher)
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>';
  return wordZip({
    "word/media/deped.png": readFileSync(join(process.cwd(), "public/ilaw/deped.png")),
    "word/media/anhs.png": readFileSync(join(process.cwd(), "public/ilaw/anhs.png")),
    "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    "word/_rels/document.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rLogo1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/deped.png"/><Relationship Id="rLogo2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/anhs.png"/></Relationships>',
    "word/styles.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="174C39"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="174C39"/></w:rPr></w:style></w:styles>',
  });
}
