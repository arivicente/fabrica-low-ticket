/**
 * MINERADOR DE OFERTAS | Mini PDF (zero dependências)
 *
 * Gera um PDF 1.4 simples, paginado, fonte Helvetica (WinAnsi/Latin-1),
 * suficiente para um entregável de validação. Sem imagens, sem fontes embutidas.
 */

const PAGE_W = 595;   // A4 pt
const PAGE_H = 842;
const MARGIN_X = 56;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 56;
const LINE_HEIGHT = 15;
const MAX_LINE_CHARS = 92;

function escapePdfText(s) {
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[\r\n]+/g, ' ');
}

// WinAnsi: converte caracteres fora do Latin-1 para equivalentes seguros
function toWinAnsi(s) {
  return String(s)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x00-\xFF]/g, '?');
}

function wrapLine(text, maxChars) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars) {
      if (cur) lines.push(cur);
      cur = w.length > maxChars ? w.slice(0, maxChars) : w;
    } else {
      cur = (cur ? cur + ' ' : '') + w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/**
 * @param {Array<{text:string, style?:'title'|'h1'|'h2'|'bold'|'normal'|'small'|'spacer'}>} blocks
 * @returns {Buffer} PDF
 */
export function buildPdf(blocks, { title = 'Documento' } = {}) {
  // 1. Layout: converte blocos em "linhas renderizáveis" paginadas
  const pages = [[]];
  let y = PAGE_H - MARGIN_TOP;

  const pushLine = (line) => {
    const page = pages[pages.length - 1];
    if (y < MARGIN_BOTTOM) {
      pages.push([]);
      y = PAGE_H - MARGIN_TOP;
      pages[pages.length - 1].push(line);
    } else {
      page.push(line);
    }
    y -= line.lh;
  };

  for (const b of blocks) {
    if (!b || b.style === 'spacer') { y -= LINE_HEIGHT; continue; }
    const style = b.style || 'normal';
    const fontSize = style === 'title' ? 22 : style === 'h1' ? 16 : style === 'h2' ? 13 : style === 'small' ? 9 : 11;
    const font = (style === 'title' || style === 'h1' || style === 'h2' || style === 'bold') ? 'F2' : 'F1';
    const lh = style === 'title' ? 30 : style === 'h1' ? 22 : style === 'h2' ? 18 : LINE_HEIGHT;
    const maxChars = style === 'title' ? 48 : style === 'h1' ? 64 : style === 'small' ? 110 : MAX_LINE_CHARS;

    const rawLines = String(b.text ?? '').split('\n');
    for (const raw of rawLines) {
      for (const wrapped of wrapLine(raw, maxChars)) {
        pushLine({ text: escapePdfText(toWinAnsi(wrapped)), font, fontSize, lh });
      }
    }
    if (style === 'title' || style === 'h1') y -= 4;
  }

  // 2. Serializa objetos PDF
  const objects = []; // 1-based
  const addObj = (content) => { objects.push(content); return objects.length; };

  const pageObjIds = [];
  const contentObjIds = [];
  const fontRegularId = 3;
  const fontBoldId = 4;

  // reserva ids: 1=Catalog, 2=Pages, 3=F1, 4=F2, depois pares page/content
  let nextId = 5;
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(nextId++);
    contentObjIds.push(nextId++);
  }

  const kids = pageObjIds.map(id => `${id} 0 R`).join(' ');
  const built = [];
  built[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  built[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  built[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  built[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;

  for (let i = 0; i < pages.length; i++) {
    // reconstrói posições Y por página
    let yy = PAGE_H - MARGIN_TOP;
    const ops = [];
    for (const line of pages[i]) {
      ops.push(`BT /${line.font} ${line.fontSize} Tf ${MARGIN_X} ${yy.toFixed(2)} Td (${line.text}) Tj ET`);
      yy -= line.lh;
    }
    // número da página
    ops.push(`BT /F1 8 Tf ${PAGE_W - MARGIN_X - 30} 30 Td (${i + 1} / ${pages.length}) Tj ET`);
    const stream = ops.join('\n');
    const streamLen = Buffer.byteLength(stream, 'latin1');

    built[pageObjIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentObjIds[i]} 0 R >>`;
    built[contentObjIds[i]] = `<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`;
  }

  // 3. Monta arquivo com xref
  const header = `%PDF-1.4\n%\xFF\xFF\xFF\xFF\n`;
  const bodyParts = [];
  const offsets = [];
  let offset = Buffer.byteLength(header, 'latin1');
  const totalObjs = nextId - 1;

  for (let id = 1; id <= totalObjs; id++) {
    const obj = `${id} 0 obj\n${built[id]}\nendobj\n`;
    const buf = Buffer.from(obj, 'latin1');
    offsets[id] = offset;
    bodyParts.push(buf);
    offset += buf.length;
  }

  const xrefStart = offset;
  let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= totalObjs; id++) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R /Info << /Title (${escapePdfText(toWinAnsi(title))}) >> >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.concat([
    Buffer.from(header, 'latin1'),
    ...bodyParts,
    Buffer.from(xref + trailer, 'latin1')
  ]);
}
