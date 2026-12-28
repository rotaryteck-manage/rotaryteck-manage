import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers/d1.mjs';
import {migrations85} from './helpers/migrations85.mjs';
import {meetingApiWithServices117} from '../worker/server.mjs';
function fixture(){
 const {db,DB}=database();migrations85(db);
 for(const [id,name,role] of [[1,'主管','supervisor'],[2,'員工','viewer']])db.prepare('INSERT INTO employees(id,account_user_id,email,name,role,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(id,'user'+id,id+'@test.local',name,role,'active','now','now');
 const tasks=[],ctx={waitUntil:task=>tasks.push(task)},boss={id:1,name:'主管',status:'active',role:'supervisor',permissions:['schedule.view']},viewer={id:2,name:'員工',status:'active',role:'viewer',permissions:['schedule.view']};
 const call=(query='',input=null,employee=boss)=>meetingApiWithServices117(new Request('https://test.local/api/meetings'+query,{method:input?'POST':'GET',headers:{origin:'https://test.local','Content-Type':'application/json'},...(input?{body:JSON.stringify(input)}:{})}),{DB},employee,ctx);
 const input=(id,day)=>({id,requestId:crypto.randomUUID(),revision:0,day,time:'09:00',place:'會議室',attendeeIds:[1,2],notes:[{content:'內容',suggestion:'建議'}]});
 return{db,call,input,viewer,tasks};
}
test('18.6v same-day lookup lists only live meetings on that day and never writes or notifies',async()=>{
 const f=fixture();for(const [id,day] of [['a','2026-10-12'],['b','2026-10-12'],['c','2026-10-13']])assert.equal((await f.call('',f.input(id,day))).status,200);await Promise.all(f.tasks);
 f.db.prepare("UPDATE meetings117 SET deleted_at='now' WHERE id='b'").run();
 const count=()=>f.db.prepare('SELECT (SELECT COUNT(*) FROM meetings117) m,(SELECT COUNT(*) FROM meeting_events117) e,(SELECT COUNT(*) FROM notification_inbox88) i').get(),before=count();
 const data=await (await f.call('?day=2026-10-12')).json();assert.deepEqual(data.items.map(x=>x.id),['a']);assert.equal(data.items[0].time,'09:00');
 assert.deepEqual((await (await f.call('?day=2026-10-14')).json()).items,[]);assert.deepEqual(count(),before);
});
test('18.6v same-day lookup rejects invalid dates and staff accounts',async()=>{
 const f=fixture();assert.equal((await f.call('?day=')).status,400);assert.equal((await f.call('?day=2026-02-30')).status,400);assert.equal((await f.call('?day=2026-10-12',null,f.viewer)).status,403);
});
