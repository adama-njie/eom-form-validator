const FORM_NAMES={A:'Form A Opening',B:'Form B Voting',C:'Form C Closing and Counting',D:'Form D Collation',Campaign:'Campaign Report'};
const signatures={A:['A.2','A.3','B.4','D.1','D.3','G.1'],B:['A.2','B.4','D.1','D.2','I.1','I.2'],C:['A.2','A.3','A.4','A.5','B.4','K.1'],D:['A.2','A.3','A.4','A.5','B.1','B.2','G.5'],Campaign:['A.5','B.1','B.2','B.11','B.14','C.17']};
function formOf(cells){const hs=Object.values(cells), cs=new Set(hs.map(code));const h=(c,p)=>hs.some(x=>code(x)===c&&p.test(clean(x)));return Object.entries(signatures).find(([f,s])=>s.every(k=>cs.has(k))&&({A:()=>h('D.1',/open.*08:00/i),B:()=>h('I.2',/voters.*departure/i),C:()=>h('A.4',/counting.*start/i),D:()=>h('A.2',/day of arrival/i)&&h('B.2',/collation centre/i),Campaign:()=>h('B.2',/time.*event/i)}[f]()))?.[0];}
const comparable=v=>key(v).normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const IEC=new Map(IEC_2026_ROWS.map(([id,region,constituency,name,registered])=>[id,{region,constituency,name,registered}]));
const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const isDate=(s)=>{const m=/^(\d{4}-\d\d-\d\d)(?:$|[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?$)/.exec(clean(s));if(m){const t=Date.parse(m[1]+'T00:00:00Z');if(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===m[1])return m[1];}if(typeof s==='number'&&Number.isFinite(s)&&s>=61&&s<=2958465)return new Date(Date.UTC(1899,11,30)+Math.floor(s)*864e5).toISOString().slice(0,10);return '';};
const showValue=v=>clean(v)||'(blank)';
function indexed(book){const hs=Object.entries(book.header).filter(([,h])=>clean(h));return {hs,by:c=>hs.filter(([,h])=>code(h)===c), get:(r,c)=>r.cells[hs.find(([,h])=>code(h)===c)?.[0]], title:(r,t)=>r.cells[hs.find(([,h])=>key(h)===t)?.[0]]};}
function validateIEC(book){
 if(!['A','B','C'].includes(book.form))return [];
 const {get,by}=indexed(book),flags=[];
 for(const r of book.rows){
  const id=clean(get(r,'B.4'));if(!/^\d{6,7}$/.test(id))continue;
  const e=IEC.get(id), add=(severity,field,value,message)=>flags.push({row:r.n,station:id,severity,field,value,message});
  if(!e){add('Error','B.4 / IEC',id,'Stream ID not found in the embedded IEC 2026 polling-station list. Verify the number and roster edition.');continue;}
  function compare(field,observed,expected,label){if(comparable(observed)!==comparable(expected))add('Review',field+' / IEC',`Entered: ${showValue(observed)} | IEC: ${expected}`,`Confirm the ${label} for this stream; alternate names and abbreviations may be legitimate.`);}
  compare('B.3',get(r,'B.3'),e.name,'polling-station name');
  const region=get(r,'B.1');if(clean(region)&&comparable(region)!==comparable(e.region))add('Review','B.1 / IEC',`Entered: ${region} | IEC: ${e.region}`,'Confirm the administrative area for this stream.');
  const selected=by('B.2').map(([c])=>clean(r.cells[c])).filter(Boolean);if(selected.length===1&&comparable(selected[0])!==comparable(e.constituency))add('Review','B.2 / IEC',`Entered: ${selected[0]} | IEC: ${e.constituency}`,'Confirm the constituency for this stream.');
  const regCode=book.form==='A'?'D.3':book.form==='B'?'D.1':null;if(regCode){const value=clean(get(r,regCode));if(/^\d+$/.test(value)&&Number(value)!==e.registered)add('Review',regCode+' / IEC',`Entered: ${value} | IEC: ${e.registered}`,'Confirm the number registered for this stream, not for the whole polling centre.');}
 }
 return flags;
}
function otherAudit(book,opt){
 const {hs,by,get,title}=indexed(book), form=book.form, polls=form==='A'||form==='C', flags=[], exact=new Map(), similar=new Map();
 const teamCols=by('A.1');
 const group=(m,k,r)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(r);};
 for(const r of book.rows){
  const at=c=>get(r,c),id=polls?clean(at('B.4')):'', where=polls?id:clean(at(form==='D'?'B.2':'A.5'));
  const add=(severity,field,value,message)=>flags.push({row:r.n,station:where,severity,field,value,message});
  const val=showValue, reportTime=c=>{const v=at(c),t=clock(v);if(t===null)add('Error',c,val(v),'Missing or invalid time. Verify the original entry.');else if(t<60||/^00:.*am$/i.test(clean(v)))add('Review',c,val(v),'Possible midnight/noon mix-up. Confirm that midnight, not midday, was intended.');return t;};
  function integer(c,needed=false){const v=clean(at(c));if(!v&&!needed)return null;const n=Number(v);if(!/^\d+(?:\.0+)?$/.test(v)||!Number.isSafeInteger(n)||n<0){add('Error',c,val(v),'Expected a non-negative whole number.');return null;}return n;}
  function subset(child,total){const a=integer(child),b=total;if(a!==null&&b!==null&&a>b)add('Error',child,`${a} of ${b}`,'Subtotal exceeds the recorded total.');}
  function follow(parent,child,trigger='yes',compareOpposite=true){const s=key(at(parent)),vs=by(child).map(([c])=>clean(r.cells[c])).filter(Boolean),yes=s===trigger;if(yes&&!vs.length)add('Review',`${parent} / ${child}`,`${val(at(parent))}; no detail`,'Confirm the missing follow-up answer.');const contra=trigger==='yes'?['no','n/a','na']:['yes'];if(compareOpposite&&contra.includes(s)&&vs.length)add('Review',`${parent} / ${child}`,`${val(at(parent))}; detail entered`,'The follow-up does not apply to the recorded answer.');}
  function rating(c){const v=clean(at(c));if(v&&!/^[1-4]$/.test(v))add('Error',c,v,'Use a rating from 1 to 4 as shown in this form.');}
  const team=key(at('A.0')), selected=teamCols.filter(([,h])=>key(h).endsWith(' - '+team));
  if(selected.length&&!selected.some(([c])=>clean(r.cells[c])))add('Review','A.0 / A.1',val(at('A.0')),'The team-number field for the selected type is blank.');
  if(selected.length&&teamCols.some(([c])=>!selected.some(([s])=>s===c)&&clean(r.cells[c])))add('Review','A.0 / A.1',val(at('A.0')),'A team number is entered for a different type.');
  let date=isDate(title(r,'date')), a=null,d=null, context='';
  if(polls){
   if(!/^\d{6,7}$/.test(id))add('Error','B.4',val(id),'Station number must contain exactly six or seven digits and match an IEC stream ID.');
   if(!clean(at('B.3'))&&!IEC.has(id))add('Review','B.3','(blank)','Verify the missing polling-station name.');
   const area=key(at('B.1')), consts=by('B.2'),applicable=consts.filter(([,h])=>key(h).endsWith(' - '+area));
   if(!area)add('Review','B.1','(blank)','Verify the missing administrative area.');
   if(applicable.length&&(!applicable.some(([c])=>clean(r.cells[c]))||consts.some(([c])=>!applicable.some(([s])=>s===c)&&clean(r.cells[c]))))add('Review','B.1 / B.2',val(at('B.1')),'Check that the constituency is filled only for the chosen administrative area.');
   a=reportTime('A.2');d=reportTime('A.3');const ob=integer('E.3');subset('E.1.1',integer('E.1'));
   if(ob!==null&&opt.crowd!==null&&ob>opt.crowd)add('Review','E.3',String(ob),`Citizen observer count exceeds the review threshold (${opt.crowd}).`);
   if(form==='A'){
    if(a!==null&&d!==null){if(d<a)add('Error','A.2 / A.3',`${val(at('A.2'))} → ${val(at('A.3'))}`,'Departure is earlier than arrival; confirm both times.');else if(d-a>opt.limit*60)add('Review','A.2 / A.3',`${val(at('A.2'))} → ${val(at('A.3'))}`,`Opening visit exceeds ${opt.limit} minutes. Confirm the duration.`);}
    const reg=integer('D.3',true);if(reg===0)add('Review','D.3','0','Confirm the voter list really contains zero registered voters.');
    for(const c of ['C.3','D.4','E.4','E.5'])follow(c,c+'.1');for(const c of ['D.1.1','D.1.2'])follow('D.1',c,'no');rating('G.1');
   }else{
    const start=reportTime('A.4'),end=reportTime('A.5');
    if(a!==null&&d!==null&&d<a)add('Review','A.2 / A.3',`${val(at('A.2'))} → ${val(at('A.3'))}`,'Earlier departure clock time: confirm next-day departure or correct the entry.');
    if(start!==null&&end!==null&&end<start)add('Review','A.4 / A.5',`${val(at('A.4'))} → ${val(at('A.5'))}`,'Earlier counting-end clock time: confirm that counting crossed midnight.');
    if(a!==null&&d!==null&&start!==null&&end!==null){const day=86400, visitEnd=d+(d<a?day:0),dur=end-start+(end<start?day:0);if(![-day,0,day].some(shift=>{const s=start+shift;return s<=visitEnd&&s+dur>=a;}))add('Review','A.2–A.5',`${val(at('A.2'))}–${val(at('A.3'))} / ${val(at('A.4'))}–${val(at('A.5'))}`,'The visit and counting time windows do not overlap, even allowing for midnight.');}
    for(const c of ['C.2','D.1','E.5','E.6'])follow(c,c+'.1');follow('D.1','D.1.2');follow('D.2','D.2.1','no');integer('D.1.1');
    const closing=key(at('D.2.1'));if(/\blate\b/.test(closing))follow('D.2.1','D.2.1.1',closing,false);if(/\bearly\b/.test(closing))follow('D.2.1','D.2.1.2',closing,false);
    for(const c of ['K.1','K.2','K.3','K.4'])rating(c);
   }
  }else if(form==='D'){
   a=reportTime('A.3');d=reportTime('A.5');const first=weekdays.indexOf(key(at('A.2'))),last=weekdays.indexOf(key(at('A.4')));context=key(at('A.2'))+' / '+key(at('A.4'));
   for(const [i,c] of [[first,'A.2'],[last,'A.4']])if(i<0)add('Error',c,val(at(c)),'Expected a weekday. Confirm the visit date.');
   if(first>=0&&last>=0&&a!==null&&d!==null){const days=(last-first+7)%7,secs=days*86400+d-a;
    if(!days&&secs<0)add('Error','A.2–A.5',`${at('A.2')} ${at('A.3')} → ${at('A.4')} ${at('A.5')}`,'Departure is earlier than arrival on the same recorded weekday.');
    else if(secs>86400)add('Review','A.2–A.5',`${at('A.2')} ${at('A.3')} → ${at('A.4')} ${at('A.5')}`,'The weekday and time entries imply more than 24 hours. Confirm the actual dates; weekdays alone do not establish the week.');}
   for(const c of ['B.1','B.2'])if(!clean(at(c)))add('Review',c,'(blank)','Confirm the missing collation-centre detail.');
   integer('D.2');follow('D.4','D.4.1');follow('E.3','E.3.1','yes',false);if(['no','n/a','na'].includes(key(at('E.3')))&&key(at('E.3.1'))==='yes')add('Review','E.3 / E.3.1','No view; discrepancy marked Yes','Confirm how the discrepancy was observed.');
   for(const c of ['G.1','G.2','G.3','G.4','G.5'])rating(c);
  }else{
   const submitted=date;date=isDate(at('B.1'));a=reportTime('B.2');
   if(!date)add('Error','B.1',val(at('B.1')),'Expected a valid event date.');else if(submitted&&date>submitted)add('Review','B.1 / Date',`${date} | Submitted: ${submitted}`,'The event date is after the export’s submission date. Confirm both dates.');
   for(const c of ['A.1','A.2','A.3','A.5','B.3','B.4'])if(!clean(at(c)))add('Review',c,'(blank)','Confirm the missing event detail.');
   for(const c of ['B.8','B.9','B.10']){const v=clean(at(c));if(v){const m=/^(\d+(?:[.,]\d+)?)\s*%?$/.exec(v);if(!m||Number(m[1].replace(',','.'))>100)add('Error',c,v,'Expected a percentage between 0 and 100. Categories can overlap.');}}
   const total=integer('B.11',true);for(const c of ['B.12','B.13','B.14'])subset(c,total);
   for(const [c,child,t] of [['B.3','B.3.1','other'],['B.4','B.4.1','other candidate']])follow(c,child,t,false);
   for(const c of ['C.1','C.3','C.4','C.5','C.7','C.8','C.9','C.11','C.12','C.13','C.15','C.16'])follow(c,c+'.1');
   follow('C.1.2','C.1.2.1');if(key(at('C.1'))==='no'&&key(at('C.1.2'))==='yes')add('Review','C.1 / C.1.2','No security; interference marked Yes','Confirm whether security forces were present.');
   for(const c of ['B.15','C.6'])if(by(c).some(([k])=>/\(other\)\s*$/i.test(clean(book.header[k]))&&clean(r.cells[k]))&&!clean(at(c+'.1')))add('Review',`${c} / ${c}.1`,'Other; no detail','Confirm the missing Other response.');
   context=[key(at('A.2')),key(at('A.3')),key(at('B.3')),key(at('B.4'))].join('|');
  }
  const observer=form==='Campaign'?key(at('A.1')):key(title(r,'username'))||(selected.length?key(r.cells[selected[0][0]]):'');
  const data={row:r.n,where};group(exact,JSON.stringify(hs.map(([c])=>clean(r.cells[c]))),data);
  if(date&&observer&&where&&a!==null&&(form==='Campaign'||d!==null)&&(!polls||/^\d{6,7}$/.test(id)))group(similar,JSON.stringify([date,observer,key(where),a,d,context]),data);
 }
 const peers=new Map();for(const rs of exact.values())if(rs.length>1)for(const r of rs){peers.set(r.row,new Set(rs.map(x=>x.row)));flags.push({row:r.row,station:r.where,severity:'Review',field:'Duplicate',value:`Rows ${rs.map(x=>x.row).join(', ')}`,message:'Identical exported responses. Check whether a submission was repeated.'});}
 for(const rs of similar.values())if(rs.length>1)for(const r of rs){const other=rs.filter(x=>x!==r&&!peers.get(r.row)?.has(x.row));if(other.length)flags.push({row:r.row,station:r.where,severity:'Review',field:'Possible duplicate',value:`Also row(s) ${other.map(x=>x.row).join(', ')}`,message:'The same observer or team reported matching visit or event details. Confirm whether these are corrections or separate entries.'});}
 return flags;
}


function audit(book,opt){
 const hs=Object.entries(book.header).filter(([,h])=>clean(h));const by=c=>hs.filter(([,h])=>code(h)===c);const first=c=>by(c)[0]?.[0];const title=s=>hs.find(([,h])=>key(h)===s)?.[0];
 const cols=Object.fromEntries(Object.entries(fields).map(([k,c])=>[k,first(c)]));const flags=[],exact=new Map(),visits=new Map(),stations=new Map();
 const g=(r,c)=>c?r.cells[c]:undefined;const show=v=>clean(v)||'(blank)';const pairs=(...vs)=>vs.map(show).join(' → ');
 const add=(r,s,f,v,msg)=>flags.push({row:r.n,station:clean(g(r,cols.station)),severity:s,field:f,value:v,message:msg});
 const group=(m,k,r)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(r);};
 for(const r of book.rows){
  const get=k=>g(r,cols[k]); const station=clean(get('station')); const stationOK=/^\d{6,7}$/.test(station);
  if(!stationOK)add(r,'Error','B.4',show(station),'Station number must contain exactly six or seven digits. Verify against the station list.');
  for(const k of ['area','name'])if(cols[k]&&!clean(get(k)))add(r,'Review',fields[k],show(get(k)),'Verify missing station detail.');
  function time(k){const v=get(k),t=clock(v),f=fields[k];if(t===null)add(r,'Error',f,show(v),'Missing or invalid visit time. Verify the original time.');else{
   if(t<60||/^00:.*am$/i.test(clean(v)))add(r,'Review',f,show(v),'Possible midnight/noon entry. Confirm whether 00:xx or 12:xx was intended.');
   if((opt.opens!==null&&t<opt.opens)||(opt.closes!==null&&t>opt.closes))add(r,'Review',f,show(v),'Outside the configured polling window. Verify the time and AM/PM.');
  }return t;}
  const a=time('arr'),d=time('dep');if(a!==null&&d!==null){if(d<a)add(r,'Error','A.2 / I.1',pairs(get('arr'),get('dep')),'Departure is earlier than arrival. Check both times and AM/PM.');else if(d-a>opt.limit*60)add(r,'Review','A.2 / I.1',pairs(get('arr'),get('dep'))+` (${Number(((d-a)/60).toFixed(1))} min)`,`Visit exceeds ${opt.limit} minutes. Confirm the duration.`);}
  function count(k,required=false){if(!cols[k])return null;let v=clean(get(k));if(!v&&!required)return null;let n=Number(v);if(!/^\d+(?:\.0+)?$/.test(v)||!Number.isSafeInteger(n)||n<0){add(r,'Error',fields[k],show(v),'Expected a non-negative whole number. Verify the source entry.');return null;}return n;}
  const reg=count('registered',true),ac=count('arrCount',true),dc=count('depCount',true),staff=count('staff'),female=count('female'),ob=count('observers');count('duty');
  if(reg===0)add(r,'Review','D.1','0','Confirm the voter list really contains zero registered voters.');
  for(const [n,k] of [[ac,'arrCount'],[dc,'depCount']])if(reg!==null&&n!==null&&n>=reg)add(r,n===reg?'Review':'Error',`D.1 / ${fields[k]}`,`Registered ${reg}; voted ${n}`,n===reg?'Turnout equals the voter list. Confirm the count.':'Turnout exceeds the voter list. Verify count scope, including duty-certificate voters.');
  if(ac!==null&&dc!==null&&dc<ac)add(r,'Error','D.2 / I.2',pairs(ac,dc),'Cumulative voters decreased between arrival and departure. Verify both counts.');
  if(staff!==null&&female!==null&&female>staff)add(r,'Error','E.1 / E.1.1',`Total ${staff}; female ${female}`,'Female polling staff exceeds total polling staff.');
  if(ob!==null&&opt.crowd!==null&&ob>opt.crowd)add(r,'Review','E.3',String(ob),`Citizen observer count exceeds the review threshold (${opt.crowd}). Confirm the count.`);
  for(const f of ['J.1','J.2','J.3','J.4','J.5']){let c=first(f),v=clean(g(r,c));if(c&&v&&!/^[1-4]$/.test(v))add(r,'Error',f,v,'Use a rating from 1 to 4 as shown in the form.');}
  const team=key(get('team'));const teamCols=by('A.1');const selected=teamCols.filter(([,h])=>key(h).endsWith(' - '+team));
  if(selected.length&&!selected.some(([c])=>clean(g(r,c))))add(r,'Review','A.0 / A.1',show(get('team')),'The team-number field for the selected team type is blank.');
  if(selected.length&&teamCols.some(([c])=>!selected.some(([s])=>s===c)&&clean(g(r,c))))add(r,'Review','A.0 / A.1',show(get('team')),'A team number is entered for a different team type.');
  const area=key(get('area')),consts=by('B.2'), applicable=consts.filter(([,h])=>key(h).endsWith(' - '+area));
  if(applicable.length&&(!applicable.some(([c])=>clean(g(r,c)))||consts.some(([c])=>!applicable.some(([s])=>s===c)&&clean(g(r,c)))))add(r,'Review','B.1 / B.2',show(get('area')),'Check that the constituency is filled only for the chosen administrative area.');
  for(const f of ['C.3','E.4','E.5','F.7','G.9','G.11']){let sub=by(f+'.1');if(!sub.length)continue;let parent=key(g(r,first(f))),answers=sub.map(([c])=>clean(g(r,c))).filter(Boolean);
   if(parent==='yes'&&!answers.length)add(r,'Review',`${f} / ${f}.1`,'Yes; no detail','Verify the missing follow-up answer.');
   if(['no','n/a'].includes(parent)&&answers.length)add(r,'Review',`${f} / ${f}.1`,`${parent}; ${answers.join('; ')}`,'Follow-up detail is present although the parent response is No or N/A.');
  }
  const date=clean(g(r,title('date')));const observer=key(g(r,title('username'))) || (selected.length?key(g(r,selected[0][0])):'');
  group(exact,JSON.stringify(hs.map(([c])=>clean(g(r,c)))),r);
  const day=/^\d{4}-\d{2}-\d{2}/.exec(date)?.[0]||date;
  if(stationOK&&day&&observer&&a!==null&&d!==null)group(visits,JSON.stringify([station,day,observer,a,d]),r);
  if(stationOK){r.details=[area,key(get('name')),reg];group(stations,station,r);}
 }
 const exactPeers=new Map();for(const rs of exact.values())if(rs.length>1)for(const r of rs){exactPeers.set(r.n,new Set(rs.map(x=>x.n)));add(r,'Review','Duplicate',`Rows ${rs.map(x=>x.n).join(', ')}`,'Identical exported responses. Check whether a submission was repeated.');}
 for(const rs of visits.values())if(rs.length>1)for(const r of rs){const other=rs.filter(x=>x!==r&&!exactPeers.get(r.n)?.has(x.n));if(other.length)add(r,'Review','Possible duplicate',`Also row(s) ${other.map(x=>x.n).join(', ')}`,'Same station, observer, export date and visit times. Confirm whether these are corrections or separate entries.');}
 for(const rs of stations.values())if(rs.length>1)for(const [i,f] of ['B.1','B.3','D.1'].entries()){
  const usable=rs.filter(r=>r.details[i]!==null&&r.details[i]!=='');if(new Set(usable.map(r=>r.details[i])).size>1)for(const r of usable)add(r,'Review',f,show(g(r,first(f))),`This station number has conflicting values in rows ${usable.map(x=>x.n).join(', ')}. Verify the station details.`);
 }
 return flags.sort((a,b)=>a.row-b.row||a.severity.localeCompare(b.severity));
}

// A.1 is split by team type in Forms A–D; Campaign has one LTO team field.
function teamNumbers(book){
 const {by,get}=indexed(book), cols=by('A.1');
 return new Map(book.rows.map(r=>{
  if(book.form==='Campaign')return [r.n,clean(get(r,'A.1'))||'Not recorded'];
  const type=key(get(r,'A.0'));
  const filled=cols.map(([c,h])=>({team:clean(r.cells[c]),type:key(h).split(/\s*[-–—]\s*/).at(-1)})).filter(x=>x.team);
  if(!filled.length)return [r.n,'Not recorded'];
  if(filled.length===1&&filled[0].type===type)return [r.n,filled[0].team];
  return [r.n,`Verify: ${filled.map(x=>x.team).join(' / ')}`];
 }));
}
