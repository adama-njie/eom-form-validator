'use strict';
const $=id=>document.getElementById(id), clean=v=>String(v??'').replace(/\s+/g,' ').trim(), key=v=>clean(v).toLowerCase();
const xml=s=>{const d=new DOMParser().parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length||d.doctype)throw Error('A workbook part contains invalid XML.');return d;};
const tags=(d,n)=>Array.from(d.getElementsByTagNameNS('*',n)), children=(e,n)=>Array.from(e.children).filter(x=>x.localName===n);
function zip(buffer){
 const b=new Uint8Array(buffer), v=new DataView(buffer), dec=new TextDecoder(); if(b.length<22)throw Error('This is not a readable .xlsx workbook.');
 const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);let end=b.length-22;
 while(end>=Math.max(0,b.length-65557)&&!(u32(end)===0x06054b50&&end+22+u16(end+20)===b.length))end--;
 if(end<0||end<Math.max(0,b.length-65557))throw Error('This is not a readable .xlsx workbook.');
 if(u16(end+4)||u16(end+6)||u16(end+10)===65535)throw Error('Multi-part or ZIP64 workbooks are not supported.');
 let pos=u32(end+16), entries=new Map(), budget=0;
 for(let i=0;i<u16(end+10);i++){
  if(pos+46>end||u32(pos)!==0x02014b50)throw Error('The workbook archive is damaged.');
  let n=u16(pos+28), name=dec.decode(b.subarray(pos+46,pos+46+n));
  entries.set(name,{flags:u16(pos+8),method:u16(pos+10),size:u32(pos+20),plain:u32(pos+24),loc:u32(pos+42)});pos+=46+n+u16(pos+30)+u16(pos+32);
 }
 return {has:n=>entries.has(n),async text(name){
  let e=entries.get(name);if(!e)throw Error('A required workbook part is missing.');
  if(e.flags&1)throw Error('Open an unencrypted .xlsx export.');
  if(e.plain>64e6||(budget+=e.plain)>128e6)throw Error('Workbook data is too large. Check a smaller export.');
  let p=e.loc;if(p+30>b.length||u32(p)!==0x04034b50)throw Error('The workbook archive is damaged.');p+=30+u16(p+26)+u16(p+28);
  if(p+e.size>b.length)throw Error('The workbook archive is damaged.');let data=b.subarray(p,p+e.size);
  if(e.method===0){if(data.length!==e.plain)throw Error('The workbook archive is damaged.');return dec.decode(data);}
  if(e.method!==8)throw Error('Unsupported workbook compression.');
  let ds;try{ds=new DecompressionStream('deflate-raw');}catch{throw Error('This browser cannot read compressed Excel files. Open the downloaded page in a current Edge, Chrome, Firefox or Safari browser.');}
  const reader=new Blob([data]).stream().pipeThrough(ds).getReader();let out='',size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>e.plain){await reader.cancel();throw Error('The workbook archive is damaged.');}out+=dec.decode(value,{stream:true});}
  if(size!==e.plain)throw Error('The workbook archive is damaged.');return out+dec.decode();
 }};
}
const fields={arr:'A.2',dep:'I.1',station:'B.4',registered:'D.1',arrCount:'D.2',depCount:'I.2',duty:'D.3',staff:'E.1',female:'E.1.1',observers:'E.3',area:'B.1',name:'B.3',team:'A.0'};
const code=s=>clean(s).match(/^([A-Z]\.\d+(?:\.\d+)?)(?=[:\s.]|$)/i)?.[1]?.toUpperCase()||'';
const textRun=e=>children(e,'t').map(t=>t.textContent).concat(children(e,'r').flatMap(r=>children(r,'t').map(t=>t.textContent))).join('');
async function openBook(buffer){
 const z=zip(buffer),book=xml(await z.text('xl/workbook.xml')),rels=xml(await z.text('xl/_rels/workbook.xml.rels'));
 const shared=z.has('xl/sharedStrings.xml')?tags(xml(await z.text('xl/sharedStrings.xml')),'si').map(textRun):[];
 let fmts=new Map(),xfs=[];
 if(z.has('xl/styles.xml')){let s=xml(await z.text('xl/styles.xml'));for(let f of tags(s,'numFmt'))fmts.set(f.getAttribute('numFmtId'),f.getAttribute('formatCode'));xfs=Array.from(tags(s,'cellXfs')[0]?.children||[]).map(f=>fmts.get(f.getAttribute('numFmtId'))||'');}
 const sheets=tags(book,'sheet');sheets.sort((a,b)=>Number(/form\s*b\s*voting/i.test(b.getAttribute('name')))-Number(/form\s*b\s*voting/i.test(a.getAttribute('name'))));
 for(const sh of sheets){
  const id=Array.from(sh.attributes).find(a=>a.localName==='id')?.value;
  const rel=tags(rels,'Relationship').find(r=>r.getAttribute('Id')===id);if(!rel||rel.getAttribute('TargetMode')==='External'||!rel.getAttribute('Type')?.endsWith('/worksheet'))continue;
  let target=rel.getAttribute('Target');if(!target||target.includes('..'))continue;target=target.startsWith('/')?target.slice(1):'xl/'+target;
  let sheet=xml(await z.text(target)),header,form,rows=[];
  const read=c=>{let t=c.getAttribute('t'),v=children(c,'v')[0]?.textContent??'';
   if(t==='s')return shared[Number(v)]??'';if(t==='inlineStr')return children(c,'is').map(textRun).join('');if(t==='e')return v||'#ERROR';
   if((!t||t==='n')&&v!==''&&Number.isFinite(Number(v))){let n=Number(v),f=xfs[Number(c.getAttribute('s'))];if(/^0{6,7}$/.test(f||'')&&Number.isSafeInteger(n)&&n>=0)return String(n).padStart(f.length,'0');return n;}return v;};
  for(const [i,r] of tags(sheet,'row').entries()){
   const cells={};for(const c of children(r,'c')){const col=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0];if(col)cells[col]=read(c);}
   if(!header){if(i>=30)break;form=formOf(cells);if(form)header=cells;continue;}
   if(Object.values(cells).some(v=>clean(v)!==''))rows.push({n:Number(r.getAttribute('r'))||i+1,cells});
  }
  if(header)return {sheet:sh.getAttribute('name'),header,rows,form};
 }
 throw Error('Supported Eday headers were not found. Use an original Form A, B, C, D or Campaign Report export.');
}
function clock(v){
 if(typeof v==='number')return v>=0&&v<1?Math.floor(v*86400+0.00001):null;
 let s=clean(v);if(/^00:[0-5]\d(?::[0-5]\d)?\s*am$/i.test(s))return clock(s.replace(/\s*am$/i,''));
 let m=s.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?\s*(a\.?m\.?|p\.?m\.?)?$/i) || s.match(/^\d{4}-\d\d-\d\d[T ](\d{1,2}):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?$/);
 if(!m)return null;let h=Number(m[1]);if(m[4]){if(h<1||h>12)return null;h=h%12+(m[4].toLowerCase()[0]==='p'?12:0);}else if(h>23)return null;
 return h*3600+Number(m[2])*60+Number(m[3]||0);
}
