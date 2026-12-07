'use strict';

// Writes KIWI highlights and notes into a PDF file as standard PDF
// annotations, so any PDF reader can show them.

const fs = require('fs/promises');
const path = require('path');
const { PDFDocument, PDFName, PDFString, PDFHexString, PDFArray, PDFDict, PDFRef } = require('pdf-lib');

const AUTHOR = 'KIWI PDF Reader';

function num(n) {
  return Math.round(n * 1000) / 1000;
}

function colorOps(color) {
  return color.map((c) => num(c / 255)).join(' ');
}

function bounds(points) {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// Appearance of a highlight: the quads filled with the colour, multiplied
// over the page like a highlighter pen.
function highlightAppearance(pdf, quads, color, rect) {
  let ops = `/GS0 gs ${colorOps(color)} rg\n`;
  for (const q of quads) {
    // Quad order: upper-left, upper-right, lower-left, lower-right.
    ops += `${num(q[0])} ${num(q[1])} m ${num(q[2])} ${num(q[3])} l ${num(q[6])} ${num(q[7])} l ${num(q[4])} ${num(q[5])} l f\n`;
  }
  const stream = pdf.context.stream(ops, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: rect,
    Resources: { ExtGState: { GS0: { Type: 'ExtGState', BM: 'Multiply' } } },
  });
  return pdf.context.register(stream);
}

// Appearance of a sticky note: a small coloured sheet with lines.
function noteAppearance(pdf, color, rect) {
  const [x1, y1, x2, y2] = rect;
  const w = x2 - x1;
  const h = y2 - y1;
  const ops = [
    `${colorOps(color)} rg 0.35 0.25 0.15 RG 1 w`,
    `${num(x1 + 1)} ${num(y1 + 1)} ${num(w - 2)} ${num(h - 2)} re B`,
    '0.35 0.25 0.15 RG 1.2 w',
    `${num(x1 + 5)} ${num(y1 + h - 7)} m ${num(x2 - 5)} ${num(y1 + h - 7)} l S`,
    `${num(x1 + 5)} ${num(y1 + h - 11)} m ${num(x2 - 5)} ${num(y1 + h - 11)} l S`,
    `${num(x1 + 5)} ${num(y1 + h - 15)} m ${num(x2 - 8)} ${num(y1 + h - 15)} l S`,
  ].join('\n');
  const stream = pdf.context.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: rect, Resources: {} });
  return pdf.context.register(stream);
}

function text(s) {
  return PDFHexString.fromText(String(s || ''));
}

function refKey(ref) {
  return `${ref.objectNumber}R${ref.generationNumber || ''}`;
}

// Name (NM) of an annotation dictionary, or ''.
function annotName(dict) {
  const nm = dict.lookup(PDFName.of('NM'));
  return nm instanceof PDFString || nm instanceof PDFHexString ? nm.decodeText() : '';
}

/**
 * @param {string} filePath  PDF to read.
 * @param {string} outPath   Where to write the result (may equal filePath).
 * @param {object} data      { annotations, removeIds, managedNames }
 */
async function saveAnnotations(filePath, outPath, data) {
  const bytes = await fs.readFile(filePath);
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  if (pdf.isEncrypted) {
    const err = new Error('encrypted');
    err.code = 'KIWI_ENCRYPTED';
    throw err;
  }
  const removeIds = new Set(data.removeIds || []);
  const managed = new Set(data.managedNames || []);
  const pages = pdf.getPages();

  // 1. Remove the annotations KIWI manages (they are written again below),
  //    together with their pop-up windows.
  for (const page of pages) {
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    const removed = new Set();
    const keep = [];
    for (let i = 0; i < annots.size(); i++) {
      const item = annots.get(i);
      const dict = item instanceof PDFRef ? pdf.context.lookup(item) : item;
      const isManaged = (item instanceof PDFRef && removeIds.has(refKey(item)))
        || (dict instanceof PDFDict && managed.has(annotName(dict)));
      if (isManaged) {
        removed.add(item instanceof PDFRef ? refKey(item) : item);
      } else {
        keep.push(item);
      }
    }
    if (!removed.size) continue;
    const final = keep.filter((item) => {
      const dict = item instanceof PDFRef ? pdf.context.lookup(item) : item;
      if (!(dict instanceof PDFDict)) return true;
      const parent = dict.get(PDFName.of('Parent'));
      const isPopup = dict.lookup(PDFName.of('Subtype')) === PDFName.of('Popup');
      return !(isPopup && parent instanceof PDFRef && removed.has(refKey(parent)));
    });
    page.node.set(PDFName.of('Annots'), pdf.context.obj(final));
  }

  // 2. Write the current highlights and notes.
  const now = PDFString.fromDate(new Date());
  for (const a of data.annotations || []) {
    const page = pages[a.page - 1];
    if (!page) continue;
    let dict;
    if (a.type === 'highlight' && Array.isArray(a.quads) && a.quads.length) {
      const flat = a.quads.flat();
      const rect = bounds(flat).map(num);
      dict = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Highlight',
        Rect: rect,
        QuadPoints: flat.map(num),
        C: a.color.map((c) => num(c / 255)),
        CA: 1,
        F: 4,
        P: page.ref,
        AP: { N: highlightAppearance(pdf, a.quads, a.color, rect) },
      });
    } else if (a.type === 'note' && Array.isArray(a.rect)) {
      const rect = a.rect.map(num);
      dict = pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Name: 'Comment',
        Open: false,
        Rect: rect,
        C: a.color.map((c) => num(c / 255)),
        F: 4,
        P: page.ref,
        AP: { N: noteAppearance(pdf, a.color, rect) },
      });
    } else {
      continue;
    }
    dict.set(PDFName.of('NM'), PDFString.of(a.id));
    dict.set(PDFName.of('T'), text(AUTHOR));
    dict.set(PDFName.of('M'), now);
    dict.set(PDFName.of('CreationDate'), now);
    if (a.contents) dict.set(PDFName.of('Contents'), text(a.contents));
    const ref = pdf.context.register(dict);
    let annots = page.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) {
      annots = pdf.context.obj([]);
      page.node.set(PDFName.of('Annots'), annots);
    }
    annots.push(ref);
  }

  const out = await pdf.save({ useObjectStreams: false });
  // Write next to the target first, then replace it, so a failure never
  // leaves a half-written PDF behind.
  const temp = path.join(path.dirname(outPath), `.${path.basename(outPath)}.kiwi-${process.pid}.tmp`);
  await fs.writeFile(temp, out);
  try {
    await fs.rename(temp, outPath);
  } catch (err) {
    await fs.rm(temp, { force: true });
    throw err;
  }
}

module.exports = { saveAnnotations };
