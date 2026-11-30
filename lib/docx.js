'use strict';
/** Minimal .docx reader (zip + zlib, no dependencies) and question-paper parser. */
const zlib = require('node:zlib');

function unzipEntry(buf, wanted) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not a .docx file.');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + xl + cl;
    if (name !== wanted) continue;
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28), start = off + 30 + lnl + lxl, raw = buf.subarray(start, start + csize);
    if (method === 0) return raw; if (method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: 20e6 });
    throw new Error('Unsupported compression.');
  }
  throw new Error('This is not a Word document.');
}
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
function paragraphs(buf) {
  const xml = unzipEntry(buf, 'word/document.xml').toString('utf8');
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []).map(p => unesc(p.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, ' ').replace(/<(?!\/?w:t[ >])[^>]*>/g, '').replace(/<[^>]+>/g, '')).trim()).filter(Boolean);
}
/** Convention: "1. Question text", options "A) ..", "Answer: B", optional "Marks: 2", "Explanation: ..".
 *  No options + "Answer: true/false" → true/false; numeric answer → number; other text → short answer. */
function parse(lines) {
  const out = [], errs = []; let cur = null;
  const close = () => {
    if (!cur) return; const c = cur; cur = null; const m = Math.max(1, parseInt(c.marks) || 1), base = { q: c.q, m }; if (c.e) base.e = c.e;
    if (!c.ans) return errs.push(`Question ${c.n}: no "Answer:" line`);
    if (c.o.length) { const i = c.o.length >= 2 ? 'ABCDEFGH'.indexOf(c.ans.trim().toUpperCase()[0]) : -1;
      if (c.o.length !== 4 || i < 0 || i > 3) return errs.push(`Question ${c.n}: needs four options A–D and an answer letter`); out.push({ ...base, t: 'mcq', o: c.o, a: i }); }
    else if (/^(true|false)$/i.test(c.ans)) out.push({ ...base, t: 'tf', a: c.ans.toLowerCase() === 'true' });
    else if (c.ans !== '' && !isNaN(+c.ans)) out.push({ ...base, t: 'num', a: +c.ans, tol: 0 });
    else out.push({ ...base, t: 'short', a: c.ans });
  };
  for (const l of lines) {
    let m;
    if ((m = l.match(/^(?:Q\s*)?(\d{1,3})\s*[.)]\s+(.+)/i))) { close(); cur = { n: m[1], q: m[2], o: [], ans: '', marks: '', e: '' }; }
    else if (!cur) continue;
    else if ((m = l.match(/^\(?([A-D])[.)]\s*(.+)/))) cur.o.push(m[2]);
    else if ((m = l.match(/^Answer\s*[:\-]\s*(.*)/i))) cur.ans = m[1].trim();
    else if ((m = l.match(/^Marks?\s*[:\-]\s*(\d+)/i))) cur.marks = m[1];
    else if ((m = l.match(/^Explanation\s*[:\-]\s*(.*)/i))) cur.e = m[1];
    else if (!cur.o.length && !cur.ans) cur.q += ' ' + l;
  }
  close(); return { questions: out, errors: errs };
}
module.exports = { paragraphs, parse, unzipEntry };
