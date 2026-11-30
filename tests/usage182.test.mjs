import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {database} from './helpers/d1.mjs';
import {migrations85} from './helpers/migrations85.mjs';
import {notificationInboxApi88,cleanupStateCommits182,runScheduledEvent116} from '../worker/server.mjs';

function setup(){
 const {db,DB}=database();migrations85(db);
 const env={DB,SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test',SUPABASE_SECRET_KEY:'test'};
 db.prepare("INSERT INTO employees(id,account_user_id,email,name,role,status,created_at,updated_at,last_login_at) VALUES(1,'boss','boss@test.local','主管','supervisor','active','now','now',NULL)").run();
 return {db,env};
}
const inboxRequest=()=>new Request('https://local.test/api/notification-inbox',{headers:{Authorization:'Bearer boss'}});

test('18.2v inbox read hides rows past 7 days without deleting them; hourly cron still purges',async()=>{
 const {db,env}=setup(),original=globalThis.fetch;globalThis.fetch=async()=>Response.json({id:'boss',email:'boss@test.local'});
 const add=(id,at)=>db.prepare("INSERT INTO notification_inbox88(id,employee_id,category,title,message,target_url,source_key,created_at) VALUES(?,1,'c','t','m','/',?,?)").run(id,id,at);
 add('fresh',new Date(Date.now()-86400000).toISOString());add('old',new Date(Date.now()-8*86400000).toISOString());
 try{
  const data=await(await notificationInboxApi88(inboxRequest(),env)).json();
  assert.deepEqual(data.items.map(x=>x.id),['fresh']);assert.equal(data.unread,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM notification_inbox88').get().n,2,'GET no longer writes');
  const marked=await(await notificationInboxApi88(new Request('https://local.test/api/notification-inbox',{method:'PATCH',headers:{Authorization:'Bearer boss',Origin:'https://local.test','Content-Type':'application/json'},body:JSON.stringify({scope:'all'})}),env)).json();
  assert.equal(marked.unread,0);
  const tasks=[];await runScheduledEvent116({cron:'1 * * * *',scheduledTime:Date.now()},env,{waitUntil:t=>tasks.push(t)});await Promise.all(tasks);
  assert.deepEqual(db.prepare('SELECT id FROM notification_inbox88').all().map(r=>r.id),['fresh']);
 }finally{globalThis.fetch=original}
});

test('18.2v last login is written at most once per hour',async()=>{
 const {db,env}=setup(),original=globalThis.fetch;globalThis.fetch=async()=>Response.json({id:'boss',email:'boss@test.local'});
 const stamp=()=>db.prepare('SELECT last_login_at FROM employees WHERE id=1').get().last_login_at;
 try{
  await notificationInboxApi88(inboxRequest(),env);const first=stamp();assert.ok(first);
  await notificationInboxApi88(inboxRequest(),env);assert.equal(stamp(),first,'second call within the hour does not write');
  const old=new Date(Date.now()-2*3600000).toISOString();db.prepare('UPDATE employees SET last_login_at=? WHERE id=1').run(old);
  await notificationInboxApi88(inboxRequest(),env);assert.ok(stamp()>old,'stale timestamp is refreshed');
  db.prepare("UPDATE employees SET status='disabled' WHERE id=1").run();
  assert.equal((await notificationInboxApi88(inboxRequest(),env)).status,401,'disabling still takes effect immediately');
 }finally{globalThis.fetch=original}
});

test('18.2v save receipts older than 30 days are removed, newer ones kept',async()=>{
 const {db,env}=setup(),now=Date.parse('2026-12-31T00:00:00.000Z');
 const add=(id,at)=>db.prepare("INSERT INTO state_commits(request_id,signature,revision,result,created_at) VALUES(?,'s',1,'{}',?)").run(id,at);
 add('old','2026-11-01T00:00:00.000Z');add('new','2026-12-20T00:00:00.000Z');
 await cleanupStateCommits182(env,now);
 assert.deepEqual(db.prepare('SELECT request_id FROM state_commits').all().map(r=>r.request_id),['new']);
});

test('18.2v indexes serve today\'s work and hourly cleanups',()=>{
 const {db}=setup(),plan=sql=>db.prepare('EXPLAIN QUERY PLAN '+sql).all(...Array((sql.match(/\?/g)||[]).length).fill('2026-11-30')).map(r=>r.detail).join('\n');
 assert.match(plan("SELECT * FROM schedule_entries WHERE kind='daily' AND day<=? AND end_day>=?"),/schedule_entries_kind_end182/);
 assert.match(plan("DELETE FROM notification_runs125 WHERE status<>'running' AND created_at<?"),/notification_runs125_created182/);
 assert.match(plan('DELETE FROM state_commits WHERE created_at<?'),/state_commits_created182/);
});

test('18.2v badge polls every five minutes and refreshes on push, focus and visibility',()=>{
 const badge=fs.readFileSync('dist/enhancements-v112.js','utf8'),sw=fs.readFileSync('dist/sw.js','utf8');
 assert.match(badge,/setInterval\(refreshPersonalBadge112,300000\)/);assert.doesNotMatch(badge,/60000\)/);
 assert.match(badge,/visibilitychange/);assert.match(badge,/'focus'/);assert.match(badge,/inbox-changed182/);
 assert.match(sw,/notifyInboxChanged182\(\)\]\)/);assert.match(sw,/postMessage\(\{type:'inbox-changed182'\}\)/);
});

test('18.2v static files: content-hashed URLs are cached, everything else stays no-store',async()=>{
 // build.mjs rewrites the tracked bundle; restore it so a test run leaves no changes behind.
 const bundle='dist/server/index.js',before=fs.readFileSync(bundle);let source;
 try{execFileSync(process.execPath,['build.mjs']);source=fs.readFileSync(bundle,'utf8');fs.writeFileSync('dist/server/usage182-test.js',source);}finally{fs.writeFileSync(bundle,before)}
 const assets=JSON.parse(source.match(/const assets=(\{.*?\});\n/s)[1]),html=assets['/index.html'].body;
 for(const [, name,v] of html.matchAll(/(?:src|href)="([A-Za-z0-9_.-]+\.(?:js|css))\?v=([^"]+)"/g))assert.equal(v,assets['/'+name].hash,name);
 assert.doesNotMatch(html,/(?:src|href)="[A-Za-z0-9_.-]+\.(?:js|css)"/,'no unversioned local script or stylesheet');
 assert.match(html,/xlsx\.full\.min\.js\?v=[0-9a-f]{12}/);
 let worker;try{worker=await import('../dist/server/usage182-test.js');}finally{fs.rmSync('dist/server/usage182-test.js',{force:true})}
 const get=async url=>(await worker.default.fetch(new Request('https://local.test'+url),{},{})).headers.get('Cache-Control');
 assert.equal(await get('/app.js?v='+assets['/app.js'].hash),'public, max-age=31536000, immutable');
 assert.equal(await get('/app.js?v=71'),'no-store','old or wrong version is never cached');
 assert.equal(await get('/app.js'),'no-store');
 assert.equal(await get('/sw.js?v='+assets['/sw.js'].hash),'no-store','service worker is never long-cached');
});
