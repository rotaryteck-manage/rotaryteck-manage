import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {notificationPlan85,notificationRulesValid85} from '../worker/notifications85.mjs';
const migration=fs.readFileSync('drizzle/0046_notification_all179.sql','utf8');
const base={id:'r',type:'custom',name:'全員提醒',title:'提醒',message:'{人員}',time:'08:00',firstDays:0,repeatDays:0,startDate:'2026-11-30',target:'home',enabled:true,recipientMode:'all',recipientIds:[],createdAt:'2026-11-01T00:00:00Z',updatedAt:'2026-11-01T00:00:00Z'};
const people=[{id:1,name:'主管',enabled:1},{id:2,name:'員工',enabled:1},{id:3,name:'新員工',enabled:1},{id:4,name:'停用通知',enabled:0}];
const now='2026-11-30T10:30:00Z';
test('all-employees rules accept an empty saved list and include future people without changing the rule',()=>{
 notificationRulesValid85([base]);const saved=JSON.stringify(base);
 assert.deepEqual(notificationPlan85([base],{},[],[],people.slice(0,2),now).map(p=>p.employeeId),[1,2]);
 assert.deepEqual(notificationPlan85([base],{},[],[],people,now).map(p=>p.employeeId),[1,2,3]);assert.equal(JSON.stringify(base),saved);
 assert.deepEqual(notificationPlan85([{...base,recipientMode:'selected',recipientIds:['1']}],{},[],[],people,now).map(p=>p.employeeId),[1]);
 assert.throws(()=>notificationRulesValid85([{...base,recipientMode:'selected',recipientIds:[]}]),/格式/);
});
test('all-employees work reminders still require an assignment and report-check keeps deliberate manager selections',()=>{
 const entries=[{id:'job',title:'工作',kind:'daily',day:'2026-11-30',end_day:'2026-11-30',assignee_ids:'["3"]',category:'[]'}];
 const work={...base,type:'work',target:'work-record'};notificationRulesValid85([work]);
 assert.deepEqual(notificationPlan85([work],{},entries,[],people,now).map(p=>p.employeeId),[3]);
 const check={...base,type:'report-check',target:'work-report'};notificationRulesValid85([check]);assert.deepEqual(notificationPlan85([check],{},entries,[],people,now).map(p=>p.employeeId),[1,2,3]);
 assert.deepEqual(notificationPlan85([{...check,recipientMode:'selected',recipientIds:['1']}],{},entries,[],people,now).map(p=>p.employeeId),[1]);
 assert.throws(()=>notificationRulesValid85([{...base,type:'leave',target:'leave-record'}]),/固定/);
});
function fixture(rules){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE employees(id INTEGER,name TEXT,status TEXT,created_at TEXT);CREATE TABLE state_records(record_key TEXT PRIMARY KEY,body TEXT,revision INTEGER);CREATE TABLE state_storage_meta(singleton INTEGER PRIMARY KEY,revision INTEGER);INSERT INTO state_storage_meta VALUES(1,50)');for(const [id,date,status] of [[1,'2026-10-01','active'],[2,'2026-10-02','active'],[3,'2026-11-30','active'],[4,'2026-10-01','disabled']])db.prepare('INSERT INTO employees VALUES(?,?,?,?)').run(id,'P'+id,status,date);db.prepare('INSERT INTO state_records VALUES(?,?,7)').run('["root","notificationRules"]',JSON.stringify(rules));db.prepare('INSERT INTO state_records VALUES(?,?,9)').run('["projects","keep"]','{"name":"keep"}');return db}
const read=db=>JSON.parse(db.prepare('SELECT body FROM state_records WHERE record_key=?').get('["root","notificationRules"]').body);
test('upgrade converts historical full audiences, preserves ordering, disabled rules and partial selections, and is idempotent',()=>{
 const old={...base,recipientMode:'selected',recipientIds:['1','2']},partial={...old,id:'boss',recipientIds:['1']},excluded={...old,id:'exclude',updatedAt:'2026-11-30T01:00:00Z'},allCurrent={...old,id:'all-current',recipientIds:['1','2','3'],enabled:false},automatic={...old,id:'auto',recipientMode:'auto',recipientIds:[]};
 const db=fixture([old,partial,excluded,allCurrent,automatic]);db.exec(migration);const rules=read(db);
 assert.deepEqual(rules.map(r=>r.id),['r','boss','exclude','all-current','auto']);assert.equal(rules[0].recipientMode,'all');assert.deepEqual(rules[0].recipientIds,[]);assert.deepEqual(rules[1],partial);assert.deepEqual(rules[2],excluded);assert.equal(rules[3].recipientMode,'all');assert.equal(rules[3].enabled,false);assert.deepEqual(rules[4],automatic);
 assert.equal(db.prepare('SELECT revision FROM state_storage_meta').get().revision,51);assert.equal(db.prepare('SELECT revision FROM state_records WHERE record_key=?').get('["root","notificationRules"]').revision,8);assert.equal(db.prepare('SELECT body FROM state_records WHERE record_key=?').get('["projects","keep"]').body,'{"name":"keep"}');
 db.exec(migration);assert.deepEqual(read(db),rules);assert.equal(db.prepare('SELECT revision FROM state_storage_meta').get().revision,51);db.close();
});
test('upgrade leaves ambiguous old dates and a single former recipient unchanged',()=>{
 const ambiguous={...base,recipientMode:'selected',recipientIds:['1','2'],createdAt:'bad',updatedAt:'bad'};const db=fixture([ambiguous]);db.exec(migration);assert.deepEqual(read(db),[ambiguous]);db.exec("UPDATE employees SET status='disabled' WHERE id=2");const single={...base,recipientMode:'selected',recipientIds:['1']};db.prepare('UPDATE state_records SET body=? WHERE record_key=?').run(JSON.stringify([single]),'["root","notificationRules"]');db.exec(migration);assert.deepEqual(read(db),[single]);db.close();
});

test('durable material delivery includes a new ordinary employee in all mode and honors specific recipients and person opt-out',async()=>{
 const {database}=await import('./helpers/d1.mjs'),{migrations85}=await import('./helpers/migrations85.mjs'),{materialRun126}=await import('../worker/material126.mjs');
 const {db,DB}=database();migrations85(db);const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({checked:true});
 try{
  for(const p of people)db.prepare("INSERT INTO employees(id,email,name,role,status,created_at,updated_at) VALUES(?,?,?,'viewer','active','now','now')").run(p.id,p.id+'@test',p.name);
  db.exec("INSERT INTO notification_people(employee_id,enabled,updated_at) VALUES(4,0,'now')");
  let rule={...base,type:'material',target:'material-record',excludeActor:true},frozen=[];const services={state:async()=>({notificationRules:[rule]}),freeze:async(_env,plans)=>{frozen=plans}};
  for(const [id,mode,expected] of [['full','all',[2,3]],['partial','selected',[2]]]){
   rule={...rule,recipientMode:mode,recipientIds:mode==='selected'?['2']:[]};db.prepare("INSERT INTO schedule_entries(id,kind,day,end_day,title,category,created_at,updated_at) VALUES(?,'material','2026-11-30','2026-11-30','零件','收料','now','now')").run(id);db.prepare("INSERT INTO material_pending126 VALUES(?,1,'主管','pending','now')").run(id);
   const result=await materialRun126({DB,VAPID_PRIVATE_KEY:'test-only'}, {id},services);assert.equal(result.recipients,expected.length);assert.deepEqual(frozen.map(p=>p.employeeId),expected);assert.deepEqual(db.prepare('SELECT recipient_id FROM material_events126 WHERE material_id=? ORDER BY recipient_id').all(id).map(p=>p.recipient_id),expected);
  }
 }finally{globalThis.fetch=original;db.close()}
});
