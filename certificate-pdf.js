// Offline, print-ready A5 certificate. Only the fixed, same-origin artwork is loaded.
const MM_WIDTH = 210, MM_HEIGHT = 148;
const WIDTH = 2480, HEIGHT = 1748;
const ART = new URL('./certificate-logo-gold.png', import.meta.url);
const SERIF = '"Cormorant Garamond", Georgia, "Times New Roman", serif';
const SANS = 'Arial, "DejaVu Sans", sans-serif';
const widthPt = (MM_WIDTH * 72 / 25.4).toFixed(6);
const heightPt = (MM_HEIGHT * 72 / 25.4).toFixed(6);
const enc = new TextEncoder();
const latest = new WeakMap();
let background;
const value = input => String(input ?? '').trim();

export async function withPdfDeadline(work,ms,message){
 let timer;
 try{
  return await Promise.race([
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);}),
   Promise.resolve().then(work)
  ]);
 }finally{clearTimeout(timer);}
}

function artwork() {
 if (!background) {
  background = new Promise((resolve, reject) => {
   const img = new Image();
   const finish=error=>{
    clearTimeout(timer);
    img.onload=img.onerror=null;
    if(error)reject(error);else resolve(img);
   };
   const timer=setTimeout(()=>finish(new Error('Логотип сертификата не загрузился за 8 секунд. Попробуй скачать PDF ещё раз.')),8000);
   img.onload=()=>finish();
   img.onerror=()=>finish(new Error('Не удалось загрузить логотип сертификата. Обновите страницу и повторите попытку.'));
   img.src=ART.href;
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
 const type=document.fonts;
 const fonts=type?.load?withPdfDeadline(()=>Promise.all([
  type.load('bold 16px "Cormorant Garamond"','Сертификат Для '+data.recipient),
  type.load('16px "Cormorant Garamond"','1234567890 ₽'),
  type.load('italic 16px "Cormorant Garamond"',data.wish||'Пожелание')
 ]),1500,'Шрифты не успели загрузиться.').catch(()=>{}):null;
 const [img]=await Promise.all([artwork(),fonts]);
 if (latest.get(canvas) !== request) return;
 drawCertificate(canvas,data,img,WIDTH,HEIGHT);
}

export function prepareCertificatePreview(){
 artwork().catch(()=>{});
}

export function renderCertificatePreview(canvas,input,onLogoError){
 const data=certificateData(input);
 const request={};
 latest.set(canvas,request);
 let logo=null;
 const paint=()=>{if(latest.get(canvas)===request)drawCertificate(canvas,data,logo,840,592);};
 paint();
 artwork().then(img=>{logo=img;paint();}).catch(()=>{if(latest.get(canvas)===request)onLogoError?.();});
 if(document.fonts?.load){
  Promise.all([document.fonts.load('600 16px "Cormorant Garamond"','Сертификат'),document.fonts.load('500 16px "Cormorant Garamond"','Подарочный')]).then(paint,()=>{});
 }
}

function drawCertificate(canvas,data,img,width,height) {
 if(canvas.width!==width)canvas.width=width;
 if(canvas.height!==height)canvas.height=height;
 const ctx = canvas.getContext('2d', {alpha:false});
 if (!ctx) throw new Error('Браузер не может создать сертификат.');
 ctx.setTransform(width / MM_WIDTH, 0, 0, height / MM_HEIGHT, 0, 0);
 const matte = ctx.createLinearGradient(0, MM_HEIGHT, MM_WIDTH, 0);
 matte.addColorStop(0,'#1d100a'); matte.addColorStop(.58,'#30190e'); matte.addColorStop(1,'#2b170e');
 ctx.fillStyle = matte;ctx.fillRect(0,0,MM_WIDTH,MM_HEIGHT);
 for(const [m,r,col,w] of [[6.4,5.2,'#e7b779',.39],[8.8,4.1,'#a76d3b',.17]]){
  ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=w;
  ctx.roundRect(m,m,MM_WIDTH-2*m,MM_HEIGHT-2*m,r);ctx.stroke();
 }
 // Place the approved transparent artwork at the same scale as the A5 proof.
 if(img){
  const artW=114,artH=artW*img.naturalHeight/img.naturalWidth;
  ctx.drawImage(img,84,104-artH,artW,artH);
 }

 panel(ctx,'ПОДАРОЧНЫЙ',{x:16,y:23,w:64,h:5},{size:3.85,family:SANS,color:'#eac692'});
 panel(ctx,'сертификат',{x:15.6,y:31,w:68,h:16},{size:11.6,weight:'bold',color:'#ffdfaa'});
 ctx.strokeStyle='#b07944';ctx.lineWidth=.16;ctx.beginPath();ctx.moveTo(16,50);ctx.lineTo(79,50);ctx.stroke();
 panel(ctx,data.amount.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽',
  {x:15.4,y:55,w:68,h:20},{size:15.5,color:'#ffcf83'});
 panel(ctx,data.recipient?'Для: '+data.recipient:'Для самой дорогой',
  {x:16,y:75,w:66,h:13.5},{size:7.35,weight:'bold',color:'#f4d4a5'});
 panel(ctx,data.wish,{x:16,y:89,w:75,h:21},{size:5.95,weight:'italic',color:'#f3d4a5'});
 ctx.strokeStyle='#a8794b';ctx.lineWidth=.19;
 ctx.beginPath();ctx.moveTo(16,112);ctx.lineTo(194,112);ctx.stroke();
 panel(ctx,'Запись в студию:  '+(data.phone||'телефон не указан'),
  {x:16,y:116.2,w:177,h:5.9},{size:4.55,family:SANS,color:'#ffdfa9'});
 panel(ctx,data.address||'Адрес не указан',
  {x:16,y:125,w:130,h:9},{size:3.85,family:SANS,color:'#dbb989'});
 if(/^Al-(0|[1-9][0-9]{0,3}|10000)$/.test(data.number)){
  panel(ctx,'№ '+data.number,{x:146,y:125,w:48,h:8},{size:5.4,weight:'bold',family:SANS,align:'right',color:'#ffdfaa'});
 }else{
  panel(ctx,data.number?'№ '+data.number:'',{x:149,y:126,w:45,h:4.2},
   {size:3.1,family:SANS,align:'right',color:'#dbb989'});
 }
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

export function saveCertificatePdf(pdf, number) {
 const name = value(number).replace(/[^A-Za-z0-9_-]/g,'-').slice(0,75);
 const url = URL.createObjectURL(pdf);
 const a = document.createElement('a');
 a.href = url; a.download = 'Alzhelisa-' + name + '.pdf';
 document.body.append(a);
 try {a.click();} finally {a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);}
}
