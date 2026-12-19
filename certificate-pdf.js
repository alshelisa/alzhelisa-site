// Offline, print-ready A5 certificate. Only the fixed, same-origin artwork is loaded.
const MM_WIDTH = 210, MM_HEIGHT = 148;
const WIDTH = 2480, HEIGHT = 1748;
const ART = new URL('./certificate-bg.webp', import.meta.url);
const SERIF = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
const SANS = 'Arial, "DejaVu Sans", sans-serif';
const widthPt = (MM_WIDTH * 72 / 25.4).toFixed(6);
const heightPt = (MM_HEIGHT * 72 / 25.4).toFixed(6);
const enc = new TextEncoder();
const latest = new WeakMap();
let background;
const value = input => String(input ?? '').trim();

function artwork() {
 if (!background) {
  background = new Promise((resolve, reject) => {
   const img = new Image();
   img.onload = () => resolve(img);
   img.onerror = () => reject(new Error('Не удалось загрузить фон сертификата. Обновите страницу и повторите попытку.'));
   img.src = ART.href;
  }).catch(error => {background = null; throw error;});
 }
 return background;
}

// Wrap each author-entered line independently; even explicit empty lines take space.
function wrapped(ctx, text, width) {
 const lines = [];
 for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
  let line = '';
  for (const word of paragraph.match(/\S+|[^\S\n]+/gu) ?? []) {
   if (/^\s+$/u.test(word)) {
    if (line) line += word;
    continue;
   }
   if (ctx.measureText(line + word).width <= width) {line += word; continue;}
   if (line.trimEnd()) {lines.push(line.trimEnd()); line = '';}
   for (const char of word) {
    if (line && ctx.measureText(line + char).width > width) {lines.push(line); line = '';}
    line += char;
   }
  }
  lines.push(line.trimEnd());
 }
 return lines;
}

function panel(ctx, text, rect, options = {}) {
 if (!text) return;
 const {size = 4, weight = '', color = '#ffe1ac', family = SERIF, align = 'left'} = options;
 const {x, y, w, h} = rect;
 let fs = size, lines, step;
 // No fixed minimum that could crop an unusual multiline entry. The ordinary
 // 120-character dedication preserves a readable size; extreme blank lines fit too.
 for (;;) {
  ctx.font = (weight ? weight + ' ' : '') + fs + 'px ' + family;
  step = fs * 1.19;
  lines = wrapped(ctx, text, w);
  if (lines.length * step <= h || fs <= .055) break;
  fs = Math.min(fs * .94, h / lines.length / 1.19);
 }
 ctx.fillStyle = color;
 ctx.textBaseline = 'middle';
 ctx.textAlign = align;
 lines.forEach((line, i) => ctx.fillText(line, align === 'right' ? x + w : x, y + (i + .5) * step));
 ctx.textAlign = 'left';
}

function certificateData(data, issuing = false) {
 const amount = data?.amount;
 if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0)
  throw new Error('Номинал сертификата не указан.');
 const result = {amount, recipient:value(data.recipient), wish:value(data.wish), phone:value(data.phone),
  address:value(data.address), number:value(data.number)};
 if (issuing && (!result.phone || !result.address))
  throw new Error('Чтобы скачать PDF, заполните телефон и адрес салона в разделе «Контакты».');
 if (issuing && !result.number) throw new Error('Номер сертификата не указан.');
 return result;
}

export async function renderCertificate(canvas, input) {
 const data = certificateData(input);
 const request = {};
 latest.set(canvas, request);
 const img = await artwork();
 if (latest.get(canvas) !== request) return;
 canvas.width = WIDTH;
 canvas.height = HEIGHT;
 const ctx = canvas.getContext('2d', {alpha:false});
 if (!ctx) throw new Error('Браузер не может создать сертификат.');
 ctx.setTransform(WIDTH / MM_WIDTH, 0, 0, HEIGHT / MM_HEIGHT, 0, 0);
 const matte = ctx.createLinearGradient(0, 0, MM_WIDTH, MM_HEIGHT);
 matte.addColorStop(0, '#1f1109'); matte.addColorStop(.6, '#342014'); matte.addColorStop(1, '#1e1009');
 ctx.fillStyle = matte; ctx.fillRect(0, 0, MM_WIDTH, MM_HEIGHT);
 const artW = 196, artH = artW / img.naturalWidth * img.naturalHeight;
 ctx.drawImage(img, (MM_WIDTH - artW) / 2, (MM_HEIGHT - artH) / 2, artW, artH);

 panel(ctx, data.amount.toLocaleString('ru-RU', {maximumFractionDigits:2}) + ' ₽',
  {x:16,y:61,w:76,h:15}, {size:12,color:'#ffdf9d'});
 panel(ctx, data.recipient ? 'Для: ' + data.recipient : 'Для самой дорогой',
  {x:16,y:78,w:77,h:19}, {size:6.4,weight:'bold'});
 panel(ctx, data.wish, {x:16,y:99,w:177,h:15}, {size:5.3,weight:'italic'});
 ctx.strokeStyle = 'rgba(240,194,122,.47)';ctx.lineWidth = .14;
 ctx.beginPath();ctx.moveTo(16,115);ctx.lineTo(194,115);ctx.stroke();
 panel(ctx, 'Запись в студию: ' + (data.phone || 'телефон не указан'),
  {x:16,y:116.5,w:177,h:4.8}, {size:3.8,family:SANS,weight:'bold'});
 panel(ctx, 'Адрес: ' + (data.address || 'не указан'),
  {x:16,y:122,w:130,h:6.9}, {size:3.25,family:SANS,color:'#f4d7ab'});
 panel(ctx, data.number ? '№ ' + data.number : '', {x:149,y:126,w:44,h:3.5},
  {size:2.6,family:SANS,align:'right',color:'#e1bf8c'});
}

// Canvas JPEG wrapped in a one-page PDF, with explicit paper dimensions and xref.
function pdfFromJpeg(jpeg) {
 const chunks = [], offsets = [0];
 let bytes = 0;
 const add = part => {
  const data = typeof part === 'string' ? enc.encode(part) : part;
  chunks.push(data); bytes += data.byteLength;
 };
 const obj = (id, parts) => {
  offsets[id] = bytes; add(id + ' 0 obj\n');
  parts.forEach(add); add('\nendobj\n');
 };
 add('%PDF-1.4\n');
 add(Uint8Array.of(37, 226, 227, 207, 211, 10));
 obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
 obj(2, ['<< /Type /Pages /Count 1 /Kids [3 0 R] >>']);
 obj(3, ['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+widthPt+' '+heightPt+
  '] /Resources << /XObject << /Cert 5 0 R >> >> /Contents 4 0 R >>']);
 const stream = enc.encode('q\n'+widthPt+' 0 0 '+heightPt+' 0 0 cm\n/Cert Do\nQ\n');
 obj(4, ['<< /Length '+stream.length+' >>\nstream\n', stream, 'endstream']);
 obj(5, ['<< /Type /XObject /Subtype /Image /Width '+WIDTH+' /Height '+HEIGHT+
  ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+
  ' >>\nstream\n', jpeg, '\nendstream']);
 const xref = bytes;
 add('xref\n0 6\n0000000000 65535 f \n');
 for (const offset of offsets.slice(1)) add(String(offset).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}

export async function buildCertificatePdf(input) {
 const data = certificateData(input, true);
 const canvas = document.createElement('canvas');
 await renderCertificate(canvas, data);
 const jpeg = await new Promise((resolve, reject) =>
  canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Не удалось подготовить PDF.')), 'image/jpeg', .97)
 );
 return pdfFromJpeg(new Uint8Array(await jpeg.arrayBuffer()));
}

export async function downloadCertificate(data) {
 const pdf = await buildCertificatePdf(data);
 const name = value(data.number).replace(/[^A-Za-z0-9_-]/g,'-').slice(0,75);
 const url = URL.createObjectURL(pdf);
 const a = document.createElement('a');
 a.href = url; a.download = 'Alzhelisa-' + name + '.pdf';
 document.body.append(a);
 try {a.click();} finally {a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);}
}
