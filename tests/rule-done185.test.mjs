import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createECDH,randomBytes} from 'node:crypto';
import webpush from 'web-push';
import {database} from './helpers/d1.mjs';
import {migrations85} from './helpers/migrations85.mjs';
import {runtime125} from './helpers/runtime125.mjs';
import {runScheduledEvent116} from '../worker/server.mjs';
function fixture(count=7){
 const {db,DB}=database();migrations85(db);const now=Date.now(),stamp=new Date(now).toISOString(),day=new Date(now).toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'}),keys=webpush.generateVAPIDKeys(),env={DB,VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:'mailto:test@local.test'};
 const rule={id:'work125',enabled:true,type:'work',category:'工作排程',name:'工作',title:'工作提醒',message:'{人員}：{工作清單}',time:'00:00',firstDays:0,repeatDays:0,target:'work-record',recipientMode:'auto',recipientIds:[]};
 db.prepare('INSERT INTO company_state(company_id,body,revision,updated_at) VALUES(?,?,0,?)').run('warehouse-main',JSON.stringify({notificationRules:[rule]}),stamp);
 for(let id=1;id<=count;id++){
  db.prepare("INSERT INTO employees(id,account_user_id,email,name,role,status,created_at,updated_at) VALUES(?,?,?,?,'viewer','active',?,?)").run(id,'u'+id,id+'@local.test','人員'+id,stamp,stamp);
  db.prepare("INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision,assignee_ids,sort_index) VALUES(?,'daily',?,?,'本日工作','','','','[]',0,'','1','主管',?,?,0,?,0)").run('job'+id,day,day,stamp,stamp,JSON.stringify([id]));
  device(db,id,'d'+id,stamp);
 }
 return{db,env,now,stamp,day,rule};
}
function device(db,id,name,stamp){const ec=createECDH('prime256v1');ec.generateKeys();db.prepare('INSERT INTO push_subscriptions(id,employee_id,endpoint,p256dh,auth,device_label,user_agent,enabled,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(name,id,'https://fcm.googleapis.com/'+name,ec.getPublicKey().toString('base64url'),randomBytes(16).toString('base64url'),'手機','test',1,stamp,stamp,stamp)}
async function tick(f,r,now=f.now){await runScheduledEvent116({cron:'*/3 * * * *',scheduledTime:now},f.env,r.ctx);await r.drain()}
const done=f=>f.db.prepare('SELECT completed_at FROM notification_rule_run921 WHERE rule_id=? AND day=?').get(f.rule.id,f.day)?.completed_at;
test('18.5v marks a daily rule done once every frozen device has it, then never resends',async()=>{
 const f=fixture(2),r=runtime125(f.env);try{
  await tick(f,r);assert.equal(r.counts().pushes,2);
  await tick(f,r,f.now+180000);assert.ok(done(f),'completed_at is set after the full check passes');
  device(f.db,1,'late-device',f.stamp);
  await tick(f,r,f.now+360000);await tick(f,r,f.now+540000);assert.equal(r.counts().pushes,2);
 }finally{r.restore()}
});
test('18.5v keeps checking while a device has not received it, and the retry still delivers',async()=>{
 const f=fixture(1);device(f.db,1,'failed-device',f.stamp);let bad=0;const r=runtime125(f.env,async url=>String(url).endsWith('failed-device')&&bad++===0?new Response('temporary',{status:503}):new Response(null,{status:201}));try{
  await tick(f,r);assert.equal(done(f)||'','');
  await tick(f,r,f.now+180000);assert.equal(f.db.prepare("SELECT COUNT(*) n FROM notification_deliveries WHERE status='sent'").get().n,2);assert.equal(r.counts().pushes,3);
  await tick(f,r,f.now+360000);assert.ok(done(f));assert.equal(r.counts().pushes,3);
 }finally{r.restore()}
});
test('18.5v closure notices of past days are cleared hourly, not on every 3-minute tick',()=>{
 const server=fs.readFileSync(new URL('../worker/server.mjs',import.meta.url),'utf8');
 const closure=server.slice(server.indexOf('async function runClosureRules90'),server.indexOf('const checks=new Map()',server.indexOf('async function runClosureRules90')));
 assert.doesNotMatch(closure,/DELETE FROM notification_inbox88/);
 assert.match(server.slice(server.indexOf('async function cleanupStaleClosure901')),/^async function cleanupStaleClosure901[^\n]*DELETE FROM notification_inbox88 WHERE category='停班提醒'/);
 assert.match(server,/function cleanupNotificationInbox89[\s\S]{0,300}cleanupStaleClosure901\(env,now\)/);
 assert.match(fs.readFileSync(new URL('../drizzle/0050_rule_done185.sql',import.meta.url),'utf8'),/ADD COLUMN completed_at/);
});
