import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {scheduleApi} from '../worker/schedule.mjs';
import {builtinProfiles} from '../worker/wire-permissions.mjs';
const day='2026-12-01',other='2026-12-02',cap='schedule.daily.deleteDay',payload={kind:'delete_day',day,jobs:[['j',1]],reports:[['r','now',2]]};
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE schedule_entries(id,day,end_day,kind,revision);CREATE TABLE schedule_reports(id,day,updated_at,photo_key);CREATE TABLE schedule_report_photos(report_id,photo_key);CREATE TABLE schedule_leave72(day);CREATE TABLE retention_photo_jobs(job PRIMARY KEY);CREATE TABLE schedule_guard73(id PRIMARY KEY,valid INTEGER CHECK(valid=1));CREATE TABLE schedule_text71(id,kind,day,actor,body,created)");
 const ins=(sql,...v)=>db.prepare(sql).run(...v);
 for(const row of [['j',day,'daily'],['next',other,'daily'],['material',day,'material'],['week',day,'weekly']])ins('INSERT INTO schedule_entries VALUES(?,?,?,?,1)',row[0],row[1],row[1],row[2]);
 for(const [r,d] of [['r',day],['s',other]]){ins('INSERT INTO schedule_reports VALUES(?,?,?,?)',r,d,'now',r+'1');ins('INSERT INTO schedule_report_photos VALUES(?,?)',r,r+'2')}
 ins('INSERT INTO schedule_leave72 VALUES(?)',day);
 const DB={prepare:sql=>({bind:(...args)=>({sql,args})}),batch:async stmts=>{db.exec('BEGIN');try{for(const s of stmts)db.prepare(s.sql).run(...s.args);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};
 const call=(p=payload,permissions=['schedule.view',cap])=>scheduleApi(new Request('https://test/api/schedule',{method:'DELETE',headers:{origin:'https://test','content-type':'application/json'},body:JSON.stringify(p)}),{DB},{permissions,name:'主管'});
 return {db,call,rows:q=>db.prepare(q).all().map(x=>Object.values(x)[0])};
}
test('整日刪除只清除指定日工作與回報，兩種照片排入背景清理',async()=>{
 const f=fixture();assert.equal((await f.call()).status,200);
 assert.deepEqual(f.rows('SELECT id FROM schedule_entries'),['next','material','week']);assert.deepEqual(f.rows('SELECT id FROM schedule_reports'),['s']);assert.deepEqual(f.rows('SELECT photo_key FROM schedule_report_photos'),['s2']);assert.deepEqual(f.rows('SELECT day FROM schedule_leave72'),[day]);assert.deepEqual(f.rows('SELECT job FROM retention_photo_jobs ORDER BY job').map(j=>JSON.parse(j).key),['r1','r2']);assert.equal(f.rows('SELECT id FROM schedule_text71').length,1);
});
test('單筆刪除不能代替授權；新回報產生時整批取消',async()=>{
 const f=fixture();assert.equal((await f.call(payload,['schedule.view','schedule.daily.delete','schedule.report.deleteAll'])).status,403);
 f.db.prepare('INSERT INTO schedule_reports VALUES(?,?,?,?)').run('new',day,'later','new-photo');assert.equal((await f.call()).status,409);assert.deepEqual(f.rows('SELECT id FROM schedule_reports'),['r','s','new']);assert.deepEqual(f.rows('SELECT job FROM retention_photo_jobs'),[]);
});
test('只有主管預設取得整日刪除權限',()=>assert.deepEqual(builtinProfiles.filter(p=>p.permissions.includes(cap)).map(p=>p.id),['supervisor']));
