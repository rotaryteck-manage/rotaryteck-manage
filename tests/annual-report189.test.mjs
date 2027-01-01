import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const context=vm.createContext({module:{exports:{}},TextEncoder,Blob,Response,CompressionStream,Uint8Array,DataView,ArrayBuffer,Math,Map,Set});
vm.runInContext(read('dist/annual-report189.js'),context);
const {annualCollect189,annualFont189,annualBuild189}=context.module.exports;
const gz=fs.readFileSync(new URL('../static/annual/noto-sans-tc-400.v1.ttf.gz',import.meta.url)),raw=zlib.gunzipSync(gz),font=annualFont189(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
const entry=(kind,day,end_day,extra={})=>({id:kind+day+(extra.title||''),kind,day,end_day,title:'組裝',assignee:'["王小明"]',assignee_ids:'[]',category:'["檢驗"]',note:'',author_name:'主管',created_at:day,sort_index:0,quantity:0,...extra});
const plain=value=>JSON.parse(JSON.stringify(value));
const backup=(tables={},state={})=>({state:{projects:[],...state},tables:{pcb_projects171:[],...tables}});
test('only the chosen year is kept and ranges crossing New Year stay in both years',()=>{
 const data=backup({schedule_entries:[entry('daily','2025-12-31','2025-12-31',{title:'去年'}),entry('weekly','2025-12-29','2026-01-02',{title:'跨年'}),entry('daily','2027-01-01','2027-01-01',{title:'明年'})]});
 const y=annualCollect189(data,[],2026).records;assert.deepEqual(plain(y.map(r=>[r.title,r.at])),[['跨年','2026-01-01']]);
 assert.deepEqual(plain(annualCollect189(data,[],2025).records.map(r=>r.title)),['跨年','去年']);
});
test('daily and weekly entries merge only when item, content, people and dates all match, and nothing is lost',()=>{
 const d=annualCollect189(backup({schedule_entries:[entry('daily','2026-03-03','2026-03-03'),entry('weekly','2026-03-02','2026-03-06',{note:'週備註'}),entry('weekly','2026-03-02','2026-03-06',{title:'組裝 '+'B'}),entry('weekly','2026-03-09','2026-03-13')]}),[],2026);
 assert.equal(d.merged,1);assert.equal(d.records.length,3);const daily=d.records.find(r=>r.kind==='每日排程');assert.equal(daily.weekly,'3/2～3/6');assert.equal(daily.weeklyNote,'週備註');
});
test('photos are attached to their own record, loose receipts are grouped and unmatched ones listed',()=>{
 const photo=(key,created='2026-05-05T01:00:00.000Z',actor='王小明')=>({key,created,actor}),root='images/abc/';
 const d=annualCollect189(backup({schedule_reports:[{id:'r',day:'2026-05-05',body:'x',photo_key:'schedule/r/1',author_name:'王小明',created_at:'2026-05-05T01:00:00.000Z',work_title:'',work_content:''}],schedule_report_photos:[{report_id:'r',photo_key:'schedule/r/2',sort_index:0}]},
  {projects:[{id:'p 1',name:'甲案',parts:[],materialLogs:[{time:'2026-05-05T17:00:00.000Z',actor:'王小明',received:[{name:'環片',qty:3,photo:{projectId:'p 1',id:'i'}}],issued:[]}]}]}),
  [photo('schedule/r/1'),photo('schedule/r/2'),photo(root+'receipts/p%201/i'),photo(root+'receipts/p%201/a'),photo(root+'receipts/p%201/b'),photo('schedule/gone/1'),photo(root+'logo'),photo('thumbnails/schedule/r/1')],2026);
 assert.deepEqual(plain(d.records.map(r=>[r.kind,r.at,r.photos.map(p=>p.key)])),[['收據照片','2026-05-05',[root+'receipts/p%201/a',root+'receipts/p%201/b']],['工作回報','2026-05-05',['schedule/r/1','schedule/r/2']],['收料','2026-05-06',[root+'receipts/p%201/i']]]);
 assert.deepEqual(plain(d.unplaced.map(p=>p.key)),['schedule/gone/1']);
});
test('the PDF is well formed, marks unreadable photos and survives unusual text',async()=>{
 const d=annualCollect189(backup({schedule_reports:[{id:'r',day:'2026-05-05',body:'長文'.repeat(4000)+'👍 (a\\b) 这',photo_key:'schedule/r/1',author_name:'王',created_at:'2026-05-05T01:00:00.000Z',work_title:'',work_content:''}]},{logs:[{id:'l',time:'2026-05-05T01:00:00.000Z',actor:'王',action:'新增',detail:'x'}]}),[],2026);
 const result=await annualBuild189(d,{font}),bytes=Buffer.from(await result.blob.arrayBuffer()),text=bytes.toString('latin1');
 assert.deepEqual(plain(result.failed),['schedule/r/1']);assert.ok(result.pages>5);assert.equal((text.match(/\/Type\/Page\//g)||[]).length,result.pages);
 const start=Number(text.match(/startxref\n(\d+)/)[1]);assert.equal(text.slice(start,start+4),'xref');
 const offsets=text.slice(start).match(/^\d{10} 00000 n $/gm).map(l=>Number(l.slice(0,10)));offsets.forEach((o,i)=>assert.ok(text.startsWith((i+1)+' 0 obj',o)));
});
test('the panel is for supervisors, the font is a static file and no write request is made',()=>{
 const js=read('dist/annual-report189.js');assert.match(js,/role==='supervisor'&&canDo\('admin\.export'\)/);assert.doesNotMatch(js,/method:|persist\(|addAudit\(/);
 assert.equal(JSON.parse(read('wrangler.jsonc')).assets.directory,'./static');assert.deepEqual(fs.readdirSync(new URL('../static',import.meta.url)).sort(),['_headers','annual']);
});
