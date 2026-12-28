import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {database} from './helpers/d1.mjs';
import {migrations85} from './helpers/migrations85.mjs';
import {pcbApi171} from '../worker/pcb171.mjs';
import {pcbCapabilities171,builtinProfiles} from '../worker/wire-permissions.mjs';
const actor={id:1,name:'登記主管',role:'supervisor',status:'active',permissions:Object.keys(pcbCapabilities171)};
const keeper={...actor,name:'倉管員',role:'warehouse',permissions:['pcb.view','pcb.manage','pcb.stock','pcb.fixture','pcb.photos']};
const jpg=(name='x.jpg')=>new File([new Uint8Array([255,216,255,0])],name,{type:'image/jpeg'});
function setup(){
 const {DB,db}=database();migrations85(db);db.exec('UPDATE pcb_access177 SET enabled=0');
 db.exec("INSERT INTO employees(id,email,name,role,status,created_at,updated_at) VALUES(1,'a@t','登記主管','supervisor','active','n','n'),(2,'b@t','王小明','viewer','active','n','n'),(3,'c@t','停用人','viewer','disabled','n','n'),(4,'d@t','陳大華','viewer','active','n','n');INSERT INTO app_employee_settings(employee_id,position) VALUES(4,0),(2,1),(1,2)");
 const objects=new Map(),env={DB,UPLOADS:{async put(k,s){objects.set(k,await new Response(s).arrayBuffer())},async get(k){return objects.has(k)?{body:objects.get(k)}:null},async delete(k){objects.delete(k)}}};
 const post=async(body,e=actor,query='',headers={'content-type':'application/json'})=>{const r=await pcbApi171(new Request('https://app.test/api/pcb'+query,{method:'POST',headers:{origin:'https://app.test',...headers},body}),env,e);return{status:r.status,...await r.json()}};
 const call=(input,e,query)=>post(JSON.stringify({requestId:crypto.randomUUID(),...input}),e,query);
 const withPhotos=(input,files,e)=>{const form=new FormData();form.set('input',JSON.stringify({requestId:crypto.randomUUID(),...input}));files.forEach(f=>form.append('photo',f));return post(form,e,'',{})};
 const get=async(query='',e=actor)=>{const r=await pcbApi171(new Request('https://app.test/api/pcb'+query),env,e);return{status:r.status,...await r.json()}};
 const project=async name=>(await call({action:'project',name,note:''})).id;
 const link=async(p,label,stock=20,extra={})=>{const r=await call({action:'link',projectId:p,label,stock,perSet:4,note:'',...extra});return(await get()).links.find(l=>l.id===r.id)};
 return{DB,db,env,objects,call,withPhotos,get,project,link};
}
test('people follow the saved employee order and are offered only to people who can record',async()=>{
 const f=setup();assert.deepEqual((await f.get()).people.map(p=>p.name),['陳大華','王小明','登記主管']);
 assert.equal((await f.get('',{...actor,permissions:['pcb.view','pcb.stock']})).people.length,3);assert.equal((await f.get('',{...actor,permissions:['pcb.view']})).people.length,0);
});
test('receipt and issue need an active person, stock-take does not',async()=>{
 const f=setup(),p=await f.project('案'),l=await f.link(p,'A'),base={projectId:p,linkId:l.id,stockRevision:l.stock_revision,quantity:5,reason:'組裝'};
 for(const personId of [undefined,'',3,99]){const r=await f.call({...base,action:'issue',personId});assert.equal(r.status,400);assert.equal(r.error,'請選擇領料人')}
 assert.equal((await f.call({...base,action:'receipt'})).error,'請選擇收料人');assert.equal((await f.get()).links[0].stock,20);
 assert.equal((await f.call({...base,action:'issue',personId:'2'},keeper)).status,200);
 const detail=JSON.parse(f.db.prepare("SELECT detail FROM pcb_events171 WHERE type='PCB領料'").get().detail);assert.equal(detail.person,'王小明');
 assert.equal((await f.call({...base,action:'adjust',stockRevision:2})).status,200);
});
test('a save with refresh returns the same data as a separate read and needs far fewer database waits',async()=>{
 const f=setup(),p=await f.project('案'),l=await f.link(p,'A');
 const r=await f.call({action:'issue',projectId:p,linkId:l.id,stockRevision:1,quantity:5,reason:'x',personId:2},actor,'?refresh=1&project='+p),{status,...read}=await f.get('?project='+p);
 assert.deepEqual(r.data,read);assert.equal(r.data.links[0].stock,15);
 const fresh=await f.call({action:'project',name:'新案',note:''},actor,'?refresh=1');assert.equal(fresh.dataProject,fresh.id);assert.equal(fresh.data.projects.length,2);
 assert.equal((await f.call({action:'issue',projectId:p,linkId:l.id,stockRevision:1,quantity:5,reason:'x',personId:2},actor,'?refresh=1')).data,undefined);
});
test('new PCB and fixture save with photos atomically, or without photos to be completed later',async()=>{
 const f=setup(),p=await f.project('案'),input={action:'link',projectId:p,label:'A',stock:1,perSet:1,note:'',requestId:'same'};
 assert.equal((await f.withPhotos(input,[jpg(),jpg('y.jpg')])).status,200);assert.equal((await f.withPhotos(input,[jpg(),jpg('y.jpg')])).status,200);
 let d=await f.get();assert.equal(d.links.length,1);assert.equal(d.photos.length,2);assert.equal(f.objects.size,2);assert.deepEqual(d.photographed,['pcb:'+d.links[0].item_id]);
 const dup=await f.withPhotos({...input,requestId:'dup'},[jpg()]);assert.equal(dup.status,409);assert.equal(f.objects.size,2);
 const fix=await f.withPhotos({action:'fixture',projectId:p,name:'治具',applies:[],location:'',note:''},[jpg()]);assert.equal(fix.status,200);assert.ok((await f.get()).photographed.includes('fixture:'+fix.id));
 assert.equal((await f.call({action:'fixture',projectId:p,name:'沒照片',applies:[],location:'',note:''})).status,200);
 assert.equal((await f.withPhotos({...input,label:'B',requestId:'no-cap'},[jpg()],{...actor,permissions:['pcb.view','pcb.manage']})).status,403);
 assert.equal((await f.withPhotos({...input,label:'B',requestId:'bad'},[new File(['bad'],'x.jpg',{type:'image/jpeg'})])).status,400);
 assert.equal((await f.withPhotos({action:'project',name:'z',note:''},[jpg()])).status,400);
});
test('photo reminders keep covering every case while one case is open',async()=>{
 const f=setup(),p=await f.project('甲'),q=await f.project('乙');await f.link(p,'A');await f.withPhotos({action:'link',projectId:q,label:'B',stock:1,perSet:1,note:''},[jpg()]);
 const d=await f.get('?project='+p);assert.equal(d.photos.length,0);assert.equal(d.photographed.length,1);
});
test('cases can opt out of fixtures and older open pages keep the setting',async()=>{
 const f=setup(),p=await f.project('案');await f.call({action:'project',id:p,revision:1,name:'案',note:'',noFixture:true});assert.equal((await f.get()).projects[0].no_fixture,1);
 await f.call({action:'project',id:p,revision:2,name:'改名',note:''});assert.equal((await f.get()).projects[0].no_fixture,1);
 await f.call({action:'project',id:p,revision:3,name:'改名',note:'',noFixture:false});assert.equal((await f.get()).projects[0].no_fixture,0);
});
test('records search by case, PCB, person, date and range for every PCB viewer',async()=>{
 const f=setup(),p=await f.project('6058'),q=await f.project('UEA網路'),a=await f.link(p,'A板'),b=await f.link(q,'B板');
 await f.call({action:'issue',projectId:p,linkId:a.id,stockRevision:1,quantity:2,reason:'組裝',personId:2});
 await f.call({action:'receipt',projectId:q,linkId:b.id,stockRevision:1,quantity:3,reason:'到貨',personId:4},keeper);
 f.db.exec("UPDATE pcb_events171 SET created_at='2026-12-27T17:30:00.000Z' WHERE type='PCB領料';UPDATE pcb_events171 SET created_at='2026-11-05T03:00:00.000Z' WHERE type='PCB收料'");
 f.db.prepare("INSERT INTO pcb_events171 VALUES('old',?,'PCB領料','{\"reason\":\"舊\",\"items\":[],\"changes\":[]}','1','登記主管','2025-01-02T03:00:00.000Z')").run(p);
 const viewer={...actor,role:'viewer',permissions:['pcb.view']},find=async(params)=>{const d=await f.get('?'+new URLSearchParams({records:'1',...params}),viewer);assert.equal(d.status,200);return d.items.map(x=>x.type+x.project_name)};
 const issue='PCB領料6058',receipt='PCB收料UEA網路';
 assert.equal((await find({})).length,3);assert.deepEqual(await find({project:q}),[receipt]);
 assert.deepEqual(await find({q:'uea'}),[receipt]);assert.deepEqual(await find({q:'王小明'}),[issue]);assert.deepEqual(await find({q:'倉管員'}),[receipt]);assert.deepEqual(await find({q:'a板'}),[issue]);
 // 台灣時間 12/28 01:30
 for(const q of ['12/28','2026/12/28','2026-12-28','12月28日','2026-12'])assert.deepEqual(await find({q}),[issue],q);
 assert.deepEqual(await find({q:'12/27'}),[]);assert.deepEqual(await find({q:'11月'}),[receipt]);assert.deepEqual(await find({q:'王小明 11月'}),[]);assert.deepEqual(await find({q:'王小明 12/28'}),[issue]);
 assert.deepEqual(await find({from:'2026-11-05',to:'2026-11-05'}),[receipt]);assert.deepEqual(await find({kind:'治具'}),[]);assert.deepEqual(await find({q:'%'}),[]);
 assert.equal((await f.get('?records=1&from=bad')).status,400);assert.equal((await f.get('?records=1',{...viewer,permissions:[]})).status,403);
});
test('delete is supervisor-only, blocks stock and borrowed fixtures, and keeps records',async()=>{
 const f=setup(),p=await f.project('案'),l=await f.link(p,'A',5),del={action:'delete_link',projectId:p,id:l.id,revision:1};
 assert.equal((await f.call(del,keeper)).status,403);assert.match((await f.call(del)).error,/還有 5 片/);
 await f.call({action:'issue',projectId:p,linkId:l.id,stockRevision:1,quantity:5,reason:'用完',personId:2});assert.equal((await f.call(del)).status,200);assert.equal((await f.get()).links.length,0);
 assert.ok(await f.link(p,'A',0));
 const id=(await f.withPhotos({action:'fixture',projectId:p,name:'!',applies:[],location:'',note:''},[jpg()])).id;
 await f.call({action:'take',projectId:p,id,revision:1,holderId:2});
 assert.equal((await f.call({action:'delete_fixture',projectId:p,id,revision:2})).status,409);
 const rev=(await f.get()).projects[0].revision;assert.match((await f.call({action:'delete_project',projectId:p,revision:rev})).error,/治具領用中/);
 await f.call({action:'return',projectId:p,id,revision:2});assert.equal((await f.call({action:'delete_fixture',projectId:p,id,revision:3})).status,200);assert.equal((await f.get()).photos.length,0);
 assert.equal((await f.call({action:'delete_project',projectId:p,revision:rev},actor,'?refresh=1')).data.projects.length,0);
 const records=(await f.get('?records=1')).items;assert.equal(records.length,3);assert.ok(records.every(x=>x.project_name==='案'&&x.project_deleted===1));
 assert.ok(await f.project('案'));
});
test('deleting one user of shared stock leaves the stock and its photo with the other case',async()=>{
 const f=setup(),p=await f.project('甲'),q=await f.project('乙');await f.withPhotos({action:'link',projectId:p,label:'A',stock:9,perSet:1,note:''},[jpg()]);const a=(await f.get()).links[0];await f.link(q,'B',0,{sharedItemId:a.item_id});
 const own=await f.link(p,'C',3),rev=()=>f.db.prepare('SELECT revision FROM pcb_projects171 WHERE id=?').get(p).revision;
 assert.match((await f.call({action:'delete_project',projectId:p,revision:rev()})).error,/還有PCB庫存/);
 await f.call({action:'adjust',projectId:p,linkId:own.id,stockRevision:1,quantity:0,reason:'清'});assert.equal((await f.call({action:'delete_project',projectId:p,revision:rev()})).status,200);
 const d=await f.get('?project='+q);assert.equal(d.links.length,1);assert.equal(d.links[0].stock,9);assert.equal(d.links[0].source_count,1);assert.equal(d.photos.length,1);
 assert.equal((await pcbApi171(new Request('https://app.test/api/pcb?photo='+d.photos[0].id),f.env,actor)).status,200);
});
test('migration grants 倉管 operation and 一般員工 viewing without touching other profiles',()=>{
 const {db}=database();db.exec("CREATE TABLE app_permission_profiles(id TEXT PRIMARY KEY,name TEXT NOT NULL,permissions TEXT NOT NULL);INSERT INTO app_permission_profiles VALUES('warehouse','倉管','[\"cases.view\",\"pcb.view\"]'),('viewer','員工','[]'),('custom','自訂','[]')");migrations85(db);
 const get=id=>JSON.parse(db.prepare('SELECT permissions FROM app_permission_profiles WHERE id=?').get(id).permissions);
 assert.deepEqual(get('warehouse'),['cases.view','pcb.view','pcb.manage','pcb.stock','pcb.fixture','pcb.photos']);assert.deepEqual(get('viewer'),['pcb.view']);assert.deepEqual(get('custom'),[]);
 const pcb=id=>builtinProfiles.find(p=>p.id===id).permissions.filter(k=>k.startsWith('pcb.')).sort();assert.deepEqual(pcb('viewer'),['pcb.view']);assert.deepEqual(pcb('warehouse'),['pcb.fixture','pcb.manage','pcb.photos','pcb.stock','pcb.view']);
});
