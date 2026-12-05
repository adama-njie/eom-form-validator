const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ctx=vm.createContext({});
for(const f of ['data/iec-2026.js','assets/xlsx-reader.js','assets/validation.js']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),ctx,{filename:f});
}
const run=s=>vm.runInContext(s,ctx);
const json=s=>JSON.parse(run(`JSON.stringify(${s})`));
test('IEC snapshot agrees with published unique stream and registration totals',()=>{
 assert.equal(run('IEC.size'),1773);
 assert.equal(run('IEC_2026_ROWS.length'),1773);
 assert.equal(run('IEC_2026_ROWS.reduce((n,row)=>n+row[4],0)'),1146474);
 assert.equal(run('IEC.has("3021410")'),true);
});
test('exact Stream match, normalized name, unknown valid-looking ID, wrong name, and no stream check on D',()=>{
 const book={form:'A',header:{A:'B.4 Polling station number',B:'B.3 Polling station name'},rows:[
  {n:3,cells:{A:'101011',B:'methodist pri. sch. ( Wesley Annex )'}},
  {n:4,cells:{A:'3021410',B:'Nemakunku'}},
  {n:5,cells:{A:'999999',B:'Unknown'}},
  {n:6,cells:{A:'103011',B:'Wrong school'}}]};
 ctx.demo=book;
 assert.deepEqual(json('validateIEC(demo).map(({row,severity,field})=>[row,severity,field])'),[[5,'Error','B.4 / IEC'],[6,'Review','B.3 / IEC']]);
 assert.deepEqual(json('validateIEC({...demo,form:"D"})'),[]);
});
test('midnight, noon, 24-hour clocks and Excel time fractions',()=>{
 assert.deepEqual(json('[clock("00:00 am"), clock("12:00 PM"),clock("12:00 AM"),clock("18:30"),clock(.5),clock("25:01")]'),[0,43200,0,66600,43200,null]);
});
test('collation permits a next-day departure and flags a reversed same-day visit',()=>{
 ctx.collation={form:'D',header:{A:'A.2 Day of arrival',B:'A.3 Time of arrival',C:'A.4 Day of departure',D:'A.5 Time of departure',E:'B.1 Collation centre area',F:'B.2 Collation centre location'},rows:[{n:3,cells:{A:'Saturday',B:'23:16',C:'Sunday',D:'15:13',E:'Area',F:'Centre'}},{n:4,cells:{A:'Saturday',B:'23:16',C:'Saturday',D:'15:13',E:'Area',F:'Centre'}}]};
 assert.deepEqual(json('otherAudit(collation,{limit:120,crowd:50}).map(({row,severity})=>[row,severity])'),[[4,'Error']]);
});
test('team numbers use A.0 and A.1, preserve padding, and do not guess',()=>{
 ctx.teams={form:'B',header:{A:'A.0 Team type',B:'A.1 Team number - STO',C:'A.1 Team number - LTO'},rows:[
  {n:3,cells:{A:'STO',B:'STO 0401'}},{n:4,cells:{A:'LTO',C:'LTO 06'}},{n:5,cells:{A:'LTO',B:'STO 0401'}},
  {n:6,cells:{A:'STO',B:'STO 0401',C:'LTO 06'}},{n:7,cells:{A:'LSTO'}}]};
 assert.deepEqual(json('[...teamNumbers(teams).values()]'),['STO 0401','LTO 06','Verify: STO 0401','Verify: STO 0401 / LTO 06','Not recorded']);
 ctx.campaign={form:'Campaign',header:{A:'A.1 LTO team'},rows:[{n:3,cells:{A:'LTO01'}}]};
 assert.deepEqual(json('[...teamNumbers(campaign).values()]'),['LTO01']);
});
