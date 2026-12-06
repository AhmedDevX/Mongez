// Document generation: turn a summary result into downloadable files.
// PPTX is built as a real OpenXML package with fflate; DOCX via the `docx`
// library; PDF by rendering styled HTML through html2canvas into jsPDF so
// Arabic text is shaped correctly by the browser.

import { saveBlob } from "./files";

export interface DocData {
  title: string;
  summary: string;
  cleaned: string;
  sections: { heading: string; bullets: string[] }[];
  /** True when the source text exceeded the on-device analysis cap and
   *  only its first part was used (see TEXT_LIMIT in lib/localSummary). */
  truncated?: boolean;
}

export type GenFormat = "pptx" | "pdf" | "docx" | "txt" | "md" | "html" | "xlsx";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fullText(d: DocData): string {
  const parts = [d.title, "", d.summary, "", d.cleaned];
  for (const s of d.sections) {
    parts.push("", `## ${s.heading}`, ...s.bullets.map((b) => `- ${b}`));
  }
  return parts.join("\n");
}

function summaryText(d: DocData): string {
  const parts = [d.title, "", d.summary];
  for (const s of d.sections) {
    parts.push("", `## ${s.heading}`, ...s.bullets.map((b) => `- ${b}`));
  }
  return parts.join("\n");
}

function toMarkdown(d: DocData, summaryOnly: boolean): string {
  const parts = [`# ${d.title}`, "", d.summary];
  if (!summaryOnly) parts.push("", d.cleaned);
  for (const s of d.sections) {
    parts.push("", `## ${s.heading}`, "", ...s.bullets.map((b) => `- ${b}`));
  }
  return parts.join("\n");
}

function toHtml(d: DocData, summaryOnly: boolean, lang: "ar" | "en"): string {
  const dir = lang === "ar" ? "rtl" : "ltr";
  const paras = (t: string) =>
    t
      .split(/\n{2,}/)
      .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
      .join("\n");
  const sections = d.sections
    .map(
      (s) =>
        `<h2>${esc(s.heading)}</h2><ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`,
    )
    .join("\n");
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head><meta charset="utf-8"><title>${esc(d.title)}</title>
<style>body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.9;color:#1c1c1e}h1{color:#0f766e}h2{color:#0f766e;margin-top:28px}li{margin:4px 0}</style>
</head>
<body>
<h1>${esc(d.title)}</h1>
${paras(d.summary)}
${summaryOnly ? "" : paras(d.cleaned)}
${sections}
</body>
</html>`;
}

/* ---------------- PPTX (OpenXML via fflate) ---------------- */

const ACCENT = "0F766E";
const INK = "191817";

function txBox(
  id: number,
  name: string,
  x: number,
  y: number,
  cx: number,
  cy: number,
  paragraphs: string,
): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

function para(
  text: string,
  size: number,
  bold: boolean,
  color: string,
  rtl: boolean,
  bullet = false,
  spaceAfter = 600,
): string {
  const algn = rtl ? ` algn="r"` : "";
  const rtlAttr = rtl ? ` rtl="1"` : "";
  const bu = bullet
    ? `<a:buClr><srgbClr val="${ACCENT}"/></a:buClr><a:buFont typeface="Arial"/><a:buChar char="•"/>`
    : `<a:buNone/>`;
  return `<a:p><a:pPr${algn}${rtlAttr} spcAft="${spaceAfter}">${bu}</a:pPr><a:r><a:rPr lang="en-US" sz="${size}" ${bold ? 'b="1"' : ""}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/><a:cs typeface="Calibri"/></a:rPr><a:t>${esc(text)}</a:t></a:r></a:p>`;
}

function slideXml(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${body}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

function accentBar(): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="2" name="bar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="91440"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${ACCENT}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp>`;
}

async function buildPptx(d: DocData, lang: "ar" | "en"): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  const rtl = lang === "ar";
  const slides: string[] = [];

  // Title slide
  slides.push(
    slideXml(
      accentBar() +
        txBox(3, "title", 685800, 2286000, 10820400, 1600000,
          para(d.title, 4000, true, INK, rtl, false, 0)) +
        txBox(4, "subtitle", 685800, 4000000, 10820400, 900000,
          para(d.summary.split(/\n/)[0]?.slice(0, 220) ?? "", 1800, false, "555049", rtl, false, 0)),
    ),
  );
  // One slide per outline section
  for (const s of d.sections) {
    const bullets = s.bullets.map((b) => para(b, 2000, false, INK, rtl, true, 900)).join("");
    slides.push(
      slideXml(
        accentBar() +
          txBox(3, "heading", 685800, 274320, 10820400, 1000000,
            para(s.heading, 3200, true, ACCENT, rtl, false, 0)) +
          txBox(4, "bullets", 685800, 1450000, 10820400, 4800000, bullets),
      ),
    );
  }
  // Closing summary slide
  const summaryParas = d.summary
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => para(p.trim(), 1800, false, INK, rtl, false, 900))
    .join("");
  slides.push(
    slideXml(
      accentBar() +
        txBox(3, "heading", 685800, 274320, 10820400, 1000000,
          para(lang === "ar" ? "الملخص" : "Summary", 3200, true, ACCENT, rtl, false, 0)) +
        txBox(4, "summary", 685800, 1450000, 10820400, 4800000, summaryParas),
    ),
  );

  const slideOverrides = slides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join("");
  const sldIds = slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${2 + i}"/>`)
    .join("");
  const presRels = slides
    .map(
      (_, i) =>
        `<Relationship Id="rId${2 + i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join("");

  const theme = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:lumMod val="110000"/><a:lumOff val="90000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"><a:lumMod val="105000"/><a:lumOff val="95000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:lumMod val="102000"/><a:lumOff val="98000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"><a:lumMod val="99000"/><a:lumOff val="101000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/><a:satMod val="170000"/></a:schemeClr></a:solidFill><a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:schemeClr val="phClr"><a:tint val="93000"/><a:satMod val="150000"/><a:lumMod val="98000"/><a:lumOff val="20000"/></a:schemeClr></a:gs><a:gs pos="100000"><a:schemeClr val="phClr"><a:tint val="98000"/><a:satMod val="130000"/><a:lumMod val="103000"/><a:lumOff val="-30000"/></a:schemeClr></a:gs></a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;

  const master = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="4400"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;

  const layout = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slideOverrides}</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`),
    "ppt/presentation.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${sldIds}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`),
    "ppt/_rels/presentation.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${presRels}</Relationships>`),
    "ppt/slideMasters/slideMaster1.xml": strToU8(master),
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`),
    "ppt/slideLayouts/slideLayout1.xml": strToU8(layout),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`),
    "ppt/theme/theme1.xml": strToU8(theme),
  };
  slides.forEach((xml, i) => {
    files[`ppt/slides/slide${i + 1}.xml`] = strToU8(xml);
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`);
  });

  const zipped = zipSync(files);
  return new Blob([zipped.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}

/* ---------------- DOCX ---------------- */

async function buildDocx(d: DocData, summaryOnly: boolean, lang: "ar" | "en"): Promise<Blob> {
  const docx = await import("docx");
  const rtl = lang === "ar";
  type Heading = (typeof docx.HeadingLevel)[keyof typeof docx.HeadingLevel];
  const para = (text: string, opts?: { heading?: Heading; bullet?: boolean; bold?: boolean }) =>
    new docx.Paragraph({
      heading: opts?.heading,
      bullet: opts?.bullet ? { level: 0 } : undefined,
      bidirectional: rtl,
      alignment: rtl ? docx.AlignmentType.RIGHT : docx.AlignmentType.LEFT,
      spacing: { after: 160, line: 340 },
      children: [
        new docx.TextRun({ text, bold: opts?.bold, rightToLeft: rtl, size: 24 }),
      ],
    });
  const children: InstanceType<typeof docx.Paragraph>[] = [
    para(d.title, { heading: docx.HeadingLevel.TITLE }),
    para(lang === "ar" ? "الملخص" : "Summary", { heading: docx.HeadingLevel.HEADING_1 }),
    ...d.summary.split(/\n{2,}/).filter((p) => p.trim()).map((p) => para(p.trim())),
  ];
  if (!summaryOnly) {
    children.push(
      para(lang === "ar" ? "النسخة المظبّطة" : "Tidied version", {
        heading: docx.HeadingLevel.HEADING_1,
      }),
      ...d.cleaned.split(/\n{2,}/).filter((p) => p.trim()).map((p) => para(p.trim())),
    );
  }
  for (const s of d.sections) {
    children.push(para(s.heading, { heading: docx.HeadingLevel.HEADING_1 }));
    for (const b of s.bullets) children.push(para(b, { bullet: true }));
  }
  const doc = new docx.Document({
    sections: [{ children }],
  });
  return await docx.Packer.toBlob(doc);
}

/* ---------------- PDF (HTML -> canvas -> minimal PDF writer) ----------------
   A tiny hand-rolled PDF writer around JPEG page slices: jsPDF's bundle
   drags in core-js polyfills that use Function(), which the artifact
   sandbox forbids. An image-per-page PDF needs only a handful of objects. */

function buildPdfFromJpegs(
  images: { data: Uint8Array; widthPt: number; heightPt: number; pxWidth: number; pxHeight: number }[],
): Blob {
  const pageW = 595.28; // A4 width in points
  const pageH = 841.89;
  const parts: (string | Uint8Array)[] = [];
  let length = 0;
  const push = (p: string | Uint8Array) => {
    parts.push(p);
    length += typeof p === "string" ? p.length : p.length;
  };
  const offsets: number[] = [];
  push("%PDF-1.4\n");
  // Object 1: catalog. Object 2: pages tree. Then per page: page, content, image.
  const pageObjNums = images.map((_, i) => 3 + i * 3);
  offsets[1] = length;
  push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  offsets[2] = length;
  push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${images.length} >>\nendobj\n`,
  );
  images.forEach((img, i) => {
    const pageNum = 3 + i * 3;
    const contentNum = pageNum + 1;
    const imageNum = pageNum + 2;
    const y = pageH - img.heightPt;
    const content = `q ${img.widthPt.toFixed(2)} 0 0 ${img.heightPt.toFixed(2)} 0 ${y.toFixed(2)} cm /Im${i} Do Q\n`;
    offsets[pageNum] = length;
    push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${i} ${imageNum} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${contentNum} 0 R >>\nendobj\n`,
    );
    offsets[contentNum] = length;
    push(`${contentNum} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);
    offsets[imageNum] = length;
    push(
      `${imageNum} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.pxWidth} /Height ${img.pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.data.length} >>\nstream\n`,
    );
    push(img.data);
    push("\nendstream\nendobj\n");
  });
  const xrefStart = length;
  const total = 3 + images.length * 3;
  let xref = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) {
    xref += `${String(offsets[n] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

async function buildPdf(d: DocData, summaryOnly: boolean, lang: "ar" | "en"): Promise<Blob> {
  const html2canvas = (await import("html2canvas")).default;
  const holder = document.createElement("div");
  holder.style.cssText =
    "position:fixed;left:-10000px;top:0;width:760px;background:#ffffff;color:#1c1c1e;padding:48px 52px;font-family:'Tajawal','Segoe UI',Tahoma,Arial,sans-serif;line-height:1.9;";
  holder.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  holder.innerHTML = toHtml(d, summaryOnly, lang)
    .replace(/^[\s\S]*?<body>/, "")
    .replace(/<\/body>[\s\S]*$/, "");
  document.body.appendChild(holder);
  try {
    const canvas = await html2canvas(holder, { scale: 2, backgroundColor: "#ffffff" });
    const pageWpt = 595.28;
    const pageHpt = 841.89;
    const pxPerPt = canvas.width / pageWpt;
    const pagePx = Math.floor(pageHpt * pxPerPt);
    const images: { data: Uint8Array; widthPt: number; heightPt: number; pxWidth: number; pxHeight: number }[] = [];
    let rendered = 0;
    while (rendered < canvas.height) {
      const sliceH = Math.min(pagePx, canvas.height - rendered);
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = sliceH;
      const sctx = slice.getContext("2d");
      if (!sctx) break;
      sctx.fillStyle = "#ffffff";
      sctx.fillRect(0, 0, slice.width, slice.height);
      sctx.drawImage(canvas, 0, rendered, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
      const blob = await new Promise<Blob | null>((resolve) =>
        slice.toBlob((b) => resolve(b), "image/jpeg", 0.92),
      );
      if (!blob) break;
      const data = new Uint8Array(await blob.arrayBuffer());
      images.push({
        data,
        widthPt: pageWpt,
        heightPt: sliceH / pxPerPt,
        pxWidth: slice.width,
        pxHeight: sliceH,
      });
      rendered += sliceH;
    }
    return buildPdfFromJpegs(images);
  } finally {
    holder.remove();
  }
}

/* ---------------- XLSX ---------------- */

async function buildXlsx(d: DocData, summaryOnly: boolean, lang: "ar" | "en"): Promise<Blob> {
  const XLSX = await import("xlsx");
  const rows: string[][] = [[d.title], []];
  rows.push([lang === "ar" ? "الملخص" : "Summary"], [d.summary]);
  if (!summaryOnly) {
    rows.push([], [lang === "ar" ? "النسخة المظبّطة" : "Tidied version"], [d.cleaned]);
  }
  for (const s of d.sections) {
    rows.push([], [s.heading], ...s.bullets.map((b) => [b]));
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 100 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, lang === "ar" ? "المحتوى" : "Content");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([out], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

/* ---------------- Public entry ---------------- */

/** Build a document in the given format and return it as a Blob. */
export async function buildDocumentBlob(
  format: GenFormat,
  d: DocData,
  summaryOnly: boolean,
  lang: "ar" | "en",
): Promise<Blob> {
  switch (format) {
    case "txt":
      return new Blob([summaryOnly ? summaryText(d) : fullText(d)], {
        type: "text/plain;charset=utf-8",
      });
    case "md":
      return new Blob([toMarkdown(d, summaryOnly)], { type: "text/markdown;charset=utf-8" });
    case "html":
      return new Blob([toHtml(d, summaryOnly, lang)], { type: "text/html;charset=utf-8" });
    case "pptx":
      return await buildPptx(d, lang);
    case "docx":
      return await buildDocx(d, summaryOnly, lang);
    case "pdf":
      return await buildPdf(d, summaryOnly, lang);
    case "xlsx":
      return await buildXlsx(d, summaryOnly, lang);
  }
}

export async function generateDocument(
  format: GenFormat,
  d: DocData,
  summaryOnly: boolean,
  lang: "ar" | "en",
  filenameBase: string,
): Promise<void> {
  const blob = await buildDocumentBlob(format, d, summaryOnly, lang);
  await saveBlob(blob, `${filenameBase}.${format}`);
}
