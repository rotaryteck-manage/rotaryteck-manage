import {leaveMinutes124} from './leave-duration124.mjs';
function schedulePhotoJobs85(env,keys){return keys.filter(Boolean).map(key=>env.DB.prepare('INSERT OR IGNORE INTO retention_photo_jobs(job) VALUES(?)').bind(JSON.stringify({key})));}
async function scheduleDiscardPhotos85(env,keys){
 for(const key of keys.filter(Boolean))try{await env.UPLOADS?.delete(key);await env.DB.prepare('DELETE FROM retention_photo_jobs WHERE job=?').bind(JSON.stringify({key})).run();}catch{try{await env.DB.prepare('INSERT OR IGNORE INTO retention_photo_jobs(job) VALUES(?)').bind(JSON.stringify({key})).run();}catch{console.error('photo cleanup deferred; database unavailable');}}
}
// Each guard is checked inside the same D1 transaction as the mutations.
async function scheduleCommit85(env,statements,expected=[]){
 const token=crypto.randomUUID();
 const guards=expected.map((e,i)=>env.DB.prepare(`INSERT INTO schedule_write_guards(id,valid) VALUES (?,COALESCE((SELECT revision=? AND kind=? FROM schedule_entries WHERE id=?),?))`).bind(token+':'+i,e.revision,e.kind,e.id,e.revision===0?1:0));
 try{await env.DB.batch([...guards,...statements,...expected.map((_,i)=>env.DB.prepare('DELETE FROM schedule_write_guards WHERE id=?').bind(token+':'+i))]);}
 catch(error){if(/schedule_write_guards|CHECK constraint|UNIQUE constraint.*schedule_entries/i.test(String(error.message)))throw Object.assign(Error('排程已由他人修改，請重新載入'),{status:409});throw error;}
}
async function schedulePeople85(env,assignee){
 const names=JSON.parse(assignee),rows=await env.DB.prepare("SELECT id,name FROM employees WHERE status='active'").all();
 if(!Array.isArray(names)||!names.length||names.length>50||new Set(names).size!==names.length)throw Error('請選擇有效的人員');
 return names.map(name=>{const matches=rows.results.filter(p=>p.name===name);if(matches.length!==1)throw Error('人員名單已更新或有同名，請主管確認名單後重新開啟');return String(matches[0].id)});
}
const scheduleJSON=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const scheduleDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const scheduleText=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const scheduleAllowed=(employee,cap)=>employee.permissions?.includes(cap)===true;
const schedulePhotoLimit67=800*1024;
const scheduleDefaults60={items:['組裝','測試','品檢','收料','寄出','其他'],contents:['準備','執行','檢查','完成','其他']};
async function scheduleOptions60(env){await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_options (id INTEGER PRIMARY KEY CHECK(id=1),items TEXT NOT NULL,contents TEXT NOT NULL)').run();const row=await env.DB.prepare('SELECT items,contents FROM schedule_options WHERE id=1').first();return row?{items:JSON.parse(row.items),contents:JSON.parse(row.contents)}:scheduleDefaults60;}
async function scheduleOptionsRead60(env){
 try{const row=await env.DB.prepare('SELECT items,contents FROM schedule_options WHERE id=1').first();return row?{items:JSON.parse(row.items),contents:JSON.parse(row.contents)}:scheduleDefaults60;}
 catch(error){if(!/no such table.*schedule_options/i.test(String(error)))throw error;return scheduleOptions60(env)}
}
async function scheduleLeavesRead72(env,from,to){
 const query=()=>env.DB.prepare('SELECT * FROM schedule_leave72 WHERE start_at<? AND end_at>? ORDER BY start_at,id').bind(to+'T23:59:59',from+'T00:00').all();
 try{return await query()}
 catch(error){if(!/no such table.*schedule_leave72/i.test(String(error)))throw error;await scheduleLeaveTable72(env);return query()}
}
async function scheduleApiCore71(request,env,employee){
 try{
  const url=new URL(request.url),method=request.method;
  if(method==='GET'&&url.searchParams.get('view')==='options'){
   if(!scheduleAllowed(employee,'schedule.options'))return scheduleJSON({error:'沒有管理工作選單的權限'},403);
   return scheduleJSON(await scheduleOptions60(env));
  }
  if(!scheduleAllowed(employee,'schedule.view'))return scheduleJSON({error:'沒有查看工作排程的權限'},403);
  if(method==='GET'&&url.searchParams.get('view')==='dedupe')return scheduleDedupe73(request,env,employee);
  if(method==='GET'&&url.searchParams.get('view')==='palette')return schedulePalette73(request,env,employee);
  if(method==='GET'&&url.searchParams.get('view')==='text')return scheduleExtra71(request,env,employee,null);
  if(method==='GET'){
   const from=url.searchParams.get('from'),to=url.searchParams.get('to');if(!scheduleDate(from)||!scheduleDate(to)||to<from||Date.parse(to)-Date.parse(from)>370*86400000)return scheduleJSON({error:'日期範圍不正確'},400);
   // These independent reads can run together instead of waiting for four
   // separate round trips before the calendar can be assembled.
   const [rows,reports,people,weeklyNotes]=await Promise.all([
    env.DB.prepare('SELECT id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,project_name,author_id,author_name,created_at,updated_at,revision,sort_index,assignee_ids,receipt_photo_key,receipt_photo_name,item_photo_key,item_photo_name FROM schedule_entries WHERE day<=? AND end_day>=? ORDER BY day,id').bind(to,from).all(),
    env.DB.prepare('SELECT id,entry_id,day,body,photo_key,photo_name,author_id,author_name,created_at,updated_at,work_title,work_content FROM schedule_reports WHERE day BETWEEN ? AND ? ORDER BY created_at,id').bind(from,to).all(),
    env.DB.prepare("SELECT e.id,e.name,e.status FROM employees e LEFT JOIN app_employee_settings x ON x.employee_id=e.id ORDER BY COALESCE(x.position,e.id),e.id").all(),
    env.DB.prepare('SELECT week_start,body,updated_at,author_name FROM schedule_weekly_notes WHERE week_start BETWEEN ? AND ? ORDER BY week_start').bind(from,to).all()
   ]);
   // Count photos only for records in the requested calendar range. The old
   // unfiltered GROUP BY scanned every photo in the database on every reload.
   const [reportPhotoCounts,materialPhotoCounts,leaves,options]=await Promise.all([
    reports.results.length?env.DB.prepare('SELECT p.report_id,COUNT(*) AS extra_count FROM schedule_report_photos p JOIN schedule_reports r ON r.id=p.report_id WHERE r.day BETWEEN ? AND ? GROUP BY p.report_id').bind(from,to).all():{results:[]},
    rows.results.some(e=>e.kind==='material')?env.DB.prepare("SELECT p.material_id,COUNT(*) AS extra_count FROM schedule_material_photos p JOIN schedule_entries e ON e.id=p.material_id WHERE e.kind='material' AND e.day BETWEEN ? AND ? GROUP BY p.material_id").bind(from,to).all():{results:[]},
    scheduleLeavesRead72(env,from,to),scheduleOptionsRead60(env)
   ]),reportPhotoCountMap=new Map(reportPhotoCounts.results.map(x=>[x.report_id,Number(x.extra_count)||0])),materialPhotoCountMap=new Map(materialPhotoCounts.results.map(x=>[x.material_id,Number(x.extra_count)||0]));
   return scheduleJSON({leaves:(scheduleAllowed(employee,'schedule.leave.view')?leaves.results:[]).map(e=>({...e,people:JSON.parse(e.people)})),entries:rows.results.map(e=>({  ...e,  assignee:e.assignee_ids&&e.assignee_ids!=='[]'?JSON.stringify(JSON.parse(e.assignee_ids).map((id,index)=>people.results.find(p=>String(p.id)===String(id))?.name||JSON.parse(e.assignee||'[]')[index]||('已離職人員 #'+id))):e.assignee,photo_count:e.kind==='material'   ?(e.item_photo_key?1:0)+(materialPhotoCountMap.get(e.id)||0)   :0 })),weeklyNotes:weeklyNotes.results,people:people.results.filter(p=>p.status==='active').map(p=>({id:p.id,name:p.name})),options,reports:reports.results.map(r=>({...r,photo_key:r.photo_key?'present':'',photo_count:(r.photo_key?1:0)+(reportPhotoCountMap.get(r.id)||0)}))});
  }
  if(request.headers.get('origin')!==url.origin)return scheduleJSON({error:'來源驗證失敗'},403);
  if(method!=='POST'&&method!=='DELETE')return scheduleJSON({error:'不支援的操作'},405);
  const size=Number(request.headers.get('content-length')||0);if(size>300000)return scheduleJSON({error:'資料過大'},413);
  if(!request.headers.get('content-type')?.includes('application/json'))return scheduleJSON({error:'格式不正確'},415);
  const input=await request.json();if(JSON.stringify(input).length>300000)return scheduleJSON({error:'資料過大'},413);
  const now=new Date().toISOString(),kind=input.kind;
  if(kind==='delete_day')return deleteDay180(request,env,employee,input);
  if(kind==='palette')return schedulePalette73(request,env,employee,input);
  if(kind==='dedupe_week')return scheduleDedupe73(request,env,employee,input);
  if(kind==='leave')return scheduleLeave72(request,env,employee,input);
  if(kind==='copy_daily')return scheduleCopyDaily124(request,env,employee,input);
  if(['copy_week','reset_week','text_delete'].includes(kind))return scheduleExtra71(request,env,employee,input);
  if(kind==='options'){
   if(method!=='POST'||!scheduleAllowed(employee,'schedule.options'))return scheduleJSON({error:'沒有管理工作選單的權限'},403);
   const valid=list=>Array.isArray(list)&&list.length<=100&&list.every(v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=80)&&new Set(list).size===list.length;
   if(!valid(input.items)||!valid(input.contents))return scheduleJSON({error:'選項不可空白、重複或超過 80 字'},400);
   await scheduleOptions60(env);await env.DB.prepare('INSERT INTO schedule_options(id,items,contents) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET items=excluded.items,contents=excluded.contents').bind(JSON.stringify(input.items),JSON.stringify(input.contents)).run();return scheduleJSON({saved:true});
  }
  if(kind==='batch'){
   if(method!=='POST'||!Array.isArray(input.entries)||!Array.isArray(input.deletions||[])||input.entries.length+(input.deletions||[]).length<1||input.entries.length+(input.deletions||[]).length>200||input.entries.length>20)return scheduleJSON({error:'每次最多20項工作及180項刪除'},400);
   if(input.entries.some(item=>!scheduleAllowed(employee,'schedule.'+item.kind+(item.revision?'.edit':'.create'))))return scheduleJSON({error:'沒有新增或編輯此排程的權限'},403);
   const ids=new Set(),people=await env.DB.prepare("SELECT name FROM employees WHERE status='active'").all(),active=new Set(people.results.map(x=>x.name)),configured=new Set((await scheduleOptions60(env)).items),statements=[],expected=[];
   for(const item of input.entries){const cap=item.kind==='weekly'?'schedule.weekly':item.kind==='daily'?'schedule.daily':'';if(!cap||!scheduleAllowed(employee,cap+(item.revision?'.edit':'.create'))||!scheduleText(item.id,80)||ids.has(item.id)||!scheduleDate(item.day)||!scheduleDate(item.endDay)||item.endDay<item.day||Date.parse(item.endDay)-Date.parse(item.day)>31*86400000||item.kind==='daily'&&item.day!==item.endDay||!scheduleText(item.title,160)||typeof item.note!=='string'||item.note.length>1000||!/^#[0-9a-fA-F]{6}$/.test(item.color)||!Number.isInteger(item.revision)||item.revision<0||item.sortIndex!==undefined&&(!Number.isInteger(item.sortIndex)||item.sortIndex<0||item.sortIndex>1000000))return scheduleJSON({error:'第 '+(statements.length+1)+' 項工作不完整'},400);ids.add(item.id);
    let assignees,contents;try{assignees=JSON.parse(item.assignee);contents=JSON.parse(item.category)}catch{return scheduleJSON({error:'請勾選工作內容及人員'},400)}
    if(!Array.isArray(assignees)||!assignees.length||assignees.length>50||new Set(assignees).size!==assignees.length||!assignees.every(x=>active.has(x))||!Array.isArray(contents)||!contents.length||contents.length>100||!contents.every(x=>typeof x==='string'&&x.trim()&&x.length<=80))return scheduleJSON({error:'工作人員或內容選擇不正確'},400);
    const old=await env.DB.prepare('SELECT revision,kind,title FROM schedule_entries WHERE id=?').bind(item.id).first();if(old&&old.kind!==item.kind)return scheduleJSON({error:'排程類型不符'},400);if((old?.revision||0)!==item.revision)return scheduleJSON({error:'排程已由他人修改，請重新載入'},409);if(!configured.has(item.title)&&(!old||old.title!==item.title))return scheduleJSON({error:'工作項目已停用或不在後台選單中，請重新選擇'},400);
    expected.push({id:item.id,kind:item.kind,revision:item.revision});const personIds=await schedulePeople85(env,item.assignee);
    statements.push(old?env.DB.prepare('UPDATE schedule_entries SET kind=?,day=?,end_day=?,title=?,assignee=?,color=?,note=?,category=?,sort_index=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=?').bind(item.kind,item.day,item.endDay,item.title,item.assignee,item.color,item.note,item.category,item.sortIndex||0,now,item.id,item.revision):env.DB.prepare('INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision,sort_index) VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,1,?)').bind(item.id,item.kind,item.day,item.endDay,item.title,item.assignee,item.color,item.note,item.category,'',String(employee.id),employee.name,now,now,item.sortIndex||0));statements.push(env.DB.prepare('UPDATE schedule_entries SET assignee_ids=? WHERE id=?').bind(JSON.stringify(personIds),item.id));
   }for(const removal of input.deletions||[]){
    if(!scheduleText(removal.id,80)||ids.has(removal.id)||!Number.isInteger(removal.revision)||removal.revision<1)return scheduleJSON({error:'刪除工作資料不正確'},400);
    ids.add(removal.id);const old=await env.DB.prepare('SELECT revision,kind FROM schedule_entries WHERE id=?').bind(removal.id).first();
    if(!old||!['weekly','daily'].includes(old.kind))return scheduleJSON({error:'找不到工作'},404);
    if(!scheduleAllowed(employee,'schedule.'+old.kind+'.delete'))return scheduleJSON({error:'沒有刪除此排程的權限'},403);
    if(old.revision!==removal.revision)return scheduleJSON({error:'排程已由他人修改，請重新載入'},409);
    expected.push({id:removal.id,kind:old.kind,revision:removal.revision});statements.push(env.DB.prepare('DELETE FROM schedule_entries WHERE id=? AND revision=? AND kind=?').bind(removal.id,removal.revision,old.kind));
   }await scheduleCommit85(env,statements,expected);return scheduleJSON({saved:true,count:expected.length});
  }
  if(kind==='weekly_note'){
   if(method!=='POST'||!scheduleAllowed(employee,'schedule.note'))return scheduleJSON({error:'沒有修改每週備註的權限'},403);
   if(!scheduleDate(input.weekStart)||new Date(input.weekStart+'T00:00:00Z').getUTCDay()!==1||typeof input.body!=='string'||input.body.length>2000)return scheduleJSON({error:'備註日期或內容不正確'},400);
   const body=input.body.trim();if(body)await env.DB.prepare('INSERT INTO schedule_weekly_notes(week_start,body,updated_at,author_id,author_name) VALUES(?,?,?,?,?) ON CONFLICT(week_start) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at,author_id=excluded.author_id,author_name=excluded.author_name').bind(input.weekStart,body,now,String(employee.id),employee.name).run();
   else await env.DB.prepare('DELETE FROM schedule_weekly_notes WHERE week_start=?').bind(input.weekStart).run();return scheduleJSON({saved:true});
  }
  if(kind==='material'){
   if(!scheduleAllowed(employee,'schedule.material.'+(method==='DELETE'?'delete':input.revision?'edit':'create')))return scheduleJSON({error:'沒有每日物料登錄權限'},403);
   if(method==='DELETE'){
 const old=await env.DB.prepare(
  "SELECT revision,receipt_photo_key,item_photo_key FROM schedule_entries WHERE id=? AND kind='material'"
 ).bind(input.id).first();

 if(!old){
  return scheduleJSON({error:'找不到物料紀錄'},404);
 }

 if(old.revision!==input.revision){
  return scheduleJSON({error:'紀錄已由他人修改，請重新載入'},409);
 }

 const extraPhotos=await env.DB.prepare(
  "SELECT photo_key FROM schedule_material_photos WHERE material_id=?"
 ).bind(input.id).all();

 const photoKeys=[old.receipt_photo_key,old.item_photo_key,...extraPhotos.results.map(p=>p.photo_key)].filter(Boolean);
 await scheduleCommit85(env,[env.DB.prepare("DELETE FROM schedule_entries WHERE id=? AND kind='material' AND revision=?").bind(input.id,input.revision),env.DB.prepare('DELETE FROM schedule_material_photos WHERE material_id=?').bind(input.id),...schedulePhotoJobs85(env,photoKeys)],[{id:input.id,kind:'material',revision:input.revision}]);
 await scheduleDiscardPhotos85(env,photoKeys);

 return scheduleJSON({deleted:true});
}
   if(!scheduleText(input.id,80)||!scheduleDate(input.day)||!scheduleText(input.title,160)||!['收料','出貨','送貨'].includes(input.category)||!Number.isSafeInteger(input.quantity)||input.quantity<1||input.quantity>1000000||typeof input.note!=='string'||input.note.length>1000||!Number.isInteger(input.revision)||input.revision<0)return scheduleJSON({error:'請填寫物料日期、品項、數量與類型'},400);
   const old=await env.DB.prepare('SELECT revision,kind FROM schedule_entries WHERE id=?').bind(input.id).first();if(old&&old.kind!==kind)return scheduleJSON({error:'紀錄類型不符'},400);if((old?.revision||0)!==input.revision)return scheduleJSON({error:'紀錄已由他人修改，請重新載入'},409);
   if(old){const result=await env.DB.prepare("UPDATE schedule_entries SET day=?,end_day=?,title=?,category=?,quantity=?,note=?,updated_at=?,revision=revision+1 WHERE id=? AND kind='material' AND revision=?").bind(input.day,input.day,input.title.trim(),input.category,input.quantity,input.note.trim(),now,input.id,input.revision).run();if(result.meta?.changes!==1)return scheduleJSON({error:'紀錄已由他人修改，請重新載入'},409);}
   else await env.DB.prepare("INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision) VALUES (?,'material',?,? ,?,'','#4e8069',?,?,?,'',?,?,?,?,1)").bind(input.id,input.day,input.day,input.title.trim(),input.note.trim(),input.category,input.quantity,String(employee.id),employee.name,now,now).run();return scheduleJSON({saved:true});
  }
  if(kind==='report'){
   if(method==='POST'){
    if(typeof input.previousBody!=='string')return scheduleJSON({error:'新增回報需上傳工作照片'},400);
    const old=await env.DB.prepare('SELECT * FROM schedule_reports WHERE id=?').bind(input.id).first();
    if(!old)return scheduleJSON({error:'找不到工作回報'},404);
    if(!scheduleAllowed(employee,'schedule.report.editAll')&&!(old.author_id===String(employee.id)&&scheduleAllowed(employee,'schedule.report.editOwn')))return scheduleJSON({error:'沒有修改此回報的權限'},403);
    if(!scheduleText(input.body,3000))return scheduleJSON({error:'請填寫回報內容'},400);
    if(input.previousBody!==old.body)return scheduleJSON({error:'回報已更新，請重新開啟'},409);
    const result=await env.DB.prepare('UPDATE schedule_reports SET body=?,updated_at=? WHERE id=? AND body=?').bind(input.body.trim(),now,old.id,old.body).run();
    return result.meta?.changes?scheduleJSON({saved:true}):scheduleJSON({error:'回報已更新，請重新開啟'},409);
   }
   if(method==='DELETE'){
    const old=await env.DB.prepare('SELECT * FROM schedule_reports WHERE id=?').bind(input.id).first();
    if(!old)return scheduleJSON({error:'找不到回報'},404);
    if(!scheduleAllowed(employee,'schedule.report.deleteAll')&&!(old.author_id===String(employee.id)&&scheduleAllowed(employee,'schedule.report.deleteOwn')))return scheduleJSON({error:'只能刪除自己的回報'},403);
    const extra=await env.DB.prepare('SELECT photo_key FROM schedule_report_photos WHERE report_id=?').bind(old.id).all();
    const keys=[old.photo_key,...extra.results.map(p=>p.photo_key)].filter(Boolean);await env.DB.batch([env.DB.prepare('DELETE FROM schedule_report_photos WHERE report_id=?').bind(old.id),env.DB.prepare('DELETE FROM schedule_reports WHERE id=? AND author_id=?').bind(old.id,old.author_id),...schedulePhotoJobs85(env,keys)]);
    await scheduleDiscardPhotos85(env,keys);
    return scheduleJSON({deleted:true});
   }
   return scheduleJSON({error:'請選擇安排給自己的工作，並上傳工作照片'},400);
  }
  if(!['weekly','daily','special'].includes(kind))return scheduleJSON({error:'排程類型不正確'},400);
  const capability=kind==='weekly'?'schedule.weekly':'schedule.daily';if(!scheduleAllowed(employee,capability+(method==='DELETE'?'.delete':input.revision?'.edit':'.create')))return scheduleJSON({error:'沒有此排程的修改權限'},403);
  if(method==='DELETE'){const old=await env.DB.prepare('SELECT id,revision,kind FROM schedule_entries WHERE id=?').bind(input.id).first();if(!old)return scheduleJSON({error:'找不到項目'},404);if(old.kind!==kind)return scheduleJSON({error:'排程類型不符'},400);if(old.revision!==input.revision)return scheduleJSON({error:'排程已被他人修改，請重新載入'},409);await scheduleCommit85(env,[env.DB.prepare('DELETE FROM schedule_entries WHERE id=? AND revision=?').bind(input.id,input.revision)],[{id:input.id,revision:input.revision,kind}]);return scheduleJSON({deleted:true});}
  if(input.sortIndex!==undefined&&(!Number.isInteger(input.sortIndex)||input.sortIndex<0||input.sortIndex>1000000))return scheduleJSON({error:'工作順序不正確'},400);
  if(!scheduleText(input.id,80)||!scheduleDate(input.day)||!scheduleDate(input.endDay)||input.endDay<input.day||Date.parse(input.endDay)-Date.parse(input.day)>31*86400000||!scheduleText(input.title,160)||typeof input.assignee!=='string'||input.assignee.length>2000||typeof input.note!=='string'||input.note.length>1000||!/^#[0-9a-fA-F]{6}$/.test(input.color))return scheduleJSON({error:'請檢查排程日期與內容'},400);
  const old=await env.DB.prepare('SELECT revision,kind,title FROM schedule_entries WHERE id=?').bind(input.id).first();if(old&&old.kind!==kind)return scheduleJSON({error:'排程類型不符'},400);if((old?.revision||0)!==input.revision)return scheduleJSON({error:'排程已被他人修改，請重新載入'},409);
  if(['weekly','daily'].includes(kind)&&!(await scheduleOptions60(env)).items.includes(input.title)&&(!old||old.title!==input.title))return scheduleJSON({error:'工作項目已停用或不在後台選單中，請重新選擇'},400);
  
  if(kind==='weekly'){let selected;try{selected=JSON.parse(input.assignee);}catch{selected=null;}if(!Array.isArray(selected)||!selected.length||selected.length>50||new Set(selected).size!==selected.length||!selected.every(n=>typeof n==='string'&&n.length<81))return scheduleJSON({error:'請選擇至少一位負責人'},400);const valid=await env.DB.prepare("SELECT name FROM employees WHERE status='active'").all();if(!selected.every(n=>valid.results.some(p=>p.name===n)))return scheduleJSON({error:'負責人名單已更新，請重新開啟安排'},409);}
  if(kind==='daily'&&input.category){let names;try{names=JSON.parse(input.assignee)}catch{names=null}if(!Array.isArray(names)||!names.length||!names.every(n=>typeof n==='string'))return scheduleJSON({error:'請選擇每日工作的人員'},400)}
  if(input.category){let contents;try{contents=JSON.parse(input.category)}catch{contents=null}if(!Array.isArray(contents)||!contents.length||contents.length>100||!contents.every(x=>typeof x==='string'&&x.trim()&&x.length<=80))return scheduleJSON({error:'請選擇有效的工作內容'},400)}
  if(kind==='daily'&&input.day!==input.endDay)return scheduleJSON({error:'每日排程只能安排單日'},400);
  const write=old?env.DB.prepare('UPDATE schedule_entries SET kind=?,day=?,end_day=?,title=?,assignee=?,color=?,note=?,category=?,sort_index=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=?').bind(kind,input.day,input.endDay,input.title.trim(),input.assignee.trim(),input.color,input.note.trim(),input.category||'',input.sortIndex||0,now,input.id,input.revision):env.DB.prepare('INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision,sort_index) VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,1,?)').bind(input.id,kind,input.day,input.endDay,input.title.trim(),input.assignee.trim(),input.color,input.note.trim(),input.category||'', '',String(employee.id),employee.name,now,now,input.sortIndex||0);
  const identities=['weekly','daily'].includes(kind)?await schedulePeople85(env,input.assignee):[];await scheduleCommit85(env,[write,env.DB.prepare('UPDATE schedule_entries SET assignee_ids=? WHERE id=?').bind(JSON.stringify(identities),input.id)],[{id:input.id,kind,revision:input.revision}]);
  return scheduleJSON({saved:true});
 }catch(e){return scheduleJSON({error:e.message||'排程操作失敗'},e.status||400);}
}
export async function schedulePhotoApi(request,env,employee){
 try{
  const url=new URL(request.url);
  const mode=url.searchParams.get('export');
  if(mode==='1'?!scheduleAllowed(employee,'records.export'):!scheduleAllowed(employee,'schedule.view')||(mode==='schedule'&&!scheduleAllowed(employee,'schedule.download')))return scheduleJSON({error:'沒有查看權限'},403);

  const id=url.searchParams.get('id');
  const index=Number(url.searchParams.get('index')||0);
  if(!id||!Number.isInteger(index)||index<0||index>9)return scheduleJSON({error:'照片編號不正確'},400);

  const row=await env.DB.prepare('SELECT photo_key FROM schedule_reports WHERE id=?').bind(id).first();
  if(!row)return scheduleJSON({error:'找不到回報'},404);

  let key='';
  if(index===0){
   key=row.photo_key||'';
  }else{
   const extra=await env.DB.prepare('SELECT photo_key FROM schedule_report_photos WHERE report_id=? ORDER BY sort_index,id LIMIT 1 OFFSET ?').bind(id,index-1).first();
   key=extra?.photo_key||'';
  }

  if(!key)return scheduleJSON({error:'找不到照片'},404);

  const file=await env.UPLOADS?.get(key);
  if(!file)return scheduleJSON({error:'找不到照片'},404);

  return new Response(file.body,{headers:{
   'Content-Type':file.httpMetadata?.contentType||'image/jpeg',
   'Cache-Control':mode==='schedule'?'private, no-store':'private, max-age=300',
   'X-Content-Type-Options':'nosniff'
  }});
 }catch(e){
  return scheduleJSON({error:e.message||'照片讀取失敗'},400);
 }
}
async function schedulePhotoUploadCore71(request,env,employee){
 try{if(!scheduleAllowed(employee,'schedule.view'))return scheduleJSON({error:'沒有查看權限'},403);if(request.headers.get('origin')!==new URL(request.url).origin)return scheduleJSON({error:'來源驗證失敗'},403);
  if(Number(request.headers.get('content-length')||0)>9000000)return scheduleJSON({error:'一次最多上傳 10 張照片，每張不可超過 800 KB'},413);
  const form=await request.formData(),id=String(form.get('id')||''),photos=form.getAll('photo');
if(!photos.length||photos.length>10||!env.UPLOADS||photos.some(photo=>!(photo instanceof File)||!['image/jpeg','image/png','image/webp'].includes(photo.type)||photo.size>schedulePhotoLimit67||photo.size===0))return scheduleJSON({error:'請選擇 1～10 張照片，每張須為小於 800 KB 的 JPG、PNG 或 WebP'},400);
if(form.get('mode')==='create'){
  if(!scheduleAllowed(employee,'schedule.report'))return scheduleJSON({error:'沒有回報權限'},403);
  const day=String(form.get('day')||''),body=String(form.get('body')||'').trim(),entryId=String(form.get('entryId')||'');
  const unassigned=form.get('unassigned')==='1',title=String(form.get('title')||'').trim();
  if(!scheduleText(id,80)||!scheduleDate(day)||!scheduleText(body,3000)||
     (unassigned?(entryId||!scheduleText(title,80)):!scheduleText(entryId,80)))
   return scheduleJSON({error:'請填寫日期、工作與回報內容'},400);
  const assignedSQL=`SELECT 1 FROM schedule_entries e
    WHERE e.kind='daily' AND e.day<=? AND e.end_day>=? AND CASE
      WHEN e.assignee_ids<>'' AND e.assignee_ids<>'[]' THEN EXISTS(SELECT 1 FROM json_each(e.assignee_ids) WHERE value=?)
      ELSE EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(e.assignee) THEN e.assignee ELSE json_array(e.assignee) END) WHERE value=?)
    END`;
  const assignmentArgs=[day,day,String(employee.id),employee.name];
  const hasAssignment=()=>env.DB.prepare(assignedSQL+' LIMIT 1').bind(...assignmentArgs).first();
  let entry;
  if(unassigned){
   if(await hasAssignment())return scheduleJSON({error:'當天已有指派工作，請重新開啟回報並選擇工作項目'},409);
   if(!(await scheduleOptionsRead60(env)).items.includes(title))return scheduleJSON({error:'這個工作項目已更新，請重新開啟回報再選擇'},409);
   entry={title,category:''};
  }else{
   entry=await env.DB.prepare("SELECT kind,day,end_day,assignee,assignee_ids,title,category FROM schedule_entries WHERE id=?").bind(entryId).first();let people=[];try{people=JSON.parse(entry?.assignee||'[]')}catch{}
   if(entry?.kind!=='daily'||day<entry.day||day>entry.end_day||!Array.isArray(people)||!(entry.assignee_ids&&entry.assignee_ids!=='[]'?JSON.parse(entry.assignee_ids).includes(String(employee.id)):people.includes(employee.name)&&(await env.DB.prepare("SELECT COUNT(*) AS n FROM employees WHERE name=? AND status='active'").bind(employee.name).first()).n===1))return scheduleJSON({error:'只能回報當天安排給自己的工作'},403);
  }

  const stored=[];
  try{
    for(let i=0;i<photos.length;i++){
      const photo=photos[i],key='schedule/'+id+'/'+crypto.randomUUID();
      await env.UPLOADS.put(key,photo.stream(),{httpMetadata:{contentType:photo.type}});
      stored.push({id:crypto.randomUUID(),key,name:String(photo.name).slice(0,200),sortIndex:i});
    }

    const first=stored[0];
    const now=new Date().toISOString();
    const statements=[
      env.DB.prepare('INSERT INTO schedule_reports(id,entry_id,day,body,photo_key,photo_name,author_id,author_name,created_at,updated_at,work_title,work_content) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,entryId,day,body,first.key,first.name,String(employee.id),employee.name,now,now,entry.title,entry.category),
      ...stored.slice(1).map(p=>env.DB.prepare('INSERT INTO schedule_report_photos(id,report_id,photo_key,photo_name,sort_index,created_at) VALUES (?,?,?,?,?,?)').bind(p.id,id,p.key,p.name,p.sortIndex,now))
    ];
    // Recheck inside the transaction in case work was assigned during photo upload.
    if(unassigned){
     const guard=crypto.randomUUID();
     statements.unshift(
      env.DB.prepare('INSERT INTO schedule_write_guards(id,valid) VALUES (?,NOT EXISTS('+assignedSQL+'))').bind(guard,...assignmentArgs),
      env.DB.prepare('DELETE FROM schedule_write_guards WHERE id=?').bind(guard)
     );
    }
    await env.DB.batch(statements);
    return scheduleJSON({saved:true,photoCount:stored.length});
  }catch(e){
    await scheduleDiscardPhotos85(env,stored.map(p=>p.key));
    if(unassigned&&/CHECK constraint/i.test(String(e.message))&&await hasAssignment())
     return scheduleJSON({error:'當天已有指派工作，請重新開啟回報並選擇工作項目'},409);
    throw e;
  }
}
 const row=await env.DB.prepare('SELECT * FROM schedule_reports WHERE id=?').bind(id).first();
if(!row||!scheduleAllowed(employee,'schedule.report.editAll')&&!(row.author_id===String(employee.id)&&scheduleAllowed(employee,'schedule.report.editOwn')))return scheduleJSON({error:'只能修改自己的回報'},403);

const oldExtra=await env.DB.prepare('SELECT photo_key FROM schedule_report_photos WHERE report_id=?').bind(id).all();
const stored=[];
try{
  for(let i=0;i<photos.length;i++){
    const photo=photos[i],key='schedule/'+id+'/'+crypto.randomUUID();
    await env.UPLOADS.put(key,photo.stream(),{httpMetadata:{contentType:photo.type}});
    stored.push({id:crypto.randomUUID(),key,name:String(photo.name).slice(0,200),sortIndex:i});
  }

  const first=stored[0],now=new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('UPDATE schedule_reports SET photo_key=?,photo_name=?,updated_at=? WHERE id=?').bind(first.key,first.name,now,id),
    env.DB.prepare('DELETE FROM schedule_report_photos WHERE report_id=?').bind(id),
    ...stored.slice(1).map(p=>env.DB.prepare('INSERT INTO schedule_report_photos(id,report_id,photo_key,photo_name,sort_index,created_at) VALUES (?,?,?,?,?,?)').bind(p.id,id,p.key,p.name,p.sortIndex,now))
  ]);

  const oldKeys=[row.photo_key,...oldExtra.results.map(p=>p.photo_key)].filter(Boolean);
  await Promise.allSettled(oldKeys.map(key=>env.UPLOADS.delete(key)));
  return scheduleJSON({saved:true,photoCount:stored.length});
}catch(e){
  await scheduleDiscardPhotos85(env,stored.map(p=>p.key));
  throw e;
}
 }catch(e){return scheduleJSON({error:e.message||'照片上傳失敗'},400);}
}
export async function scheduleMaterialPhotoApi(request,env,employee){
 try{
  const url=new URL(request.url);
  const exporting=url.searchParams.get('export')==='1';

  if(
   request.method!=='GET'||
   !scheduleAllowed(employee,exporting?'records.export':'schedule.view')
  ){
   return scheduleJSON({error:'沒有查看照片的權限'},403);
  }

  const kind=url.searchParams.get('type');
  const id=String(url.searchParams.get('id')||'');
  const index=Math.max(0,Number(url.searchParams.get('index')||0));

  if(!['receipt','item'].includes(kind)){
   return scheduleJSON({error:'照片類型不正確'},400);
  }

  let key='';

  if(kind==='receipt'){
   const row=await env.DB.prepare(
    "SELECT receipt_photo_key FROM schedule_entries WHERE id=? AND kind='material'"
   ).bind(id).first();

   key=row?.receipt_photo_key||'';
  }else if(index===0){
   const row=await env.DB.prepare(
    "SELECT item_photo_key FROM schedule_entries WHERE id=? AND kind='material'"
   ).bind(id).first();

   key=row?.item_photo_key||'';
  }else{
   const result=await env.DB.prepare(
    "SELECT photo_key FROM schedule_material_photos WHERE material_id=? ORDER BY sort_index,id LIMIT 1 OFFSET ?"
   ).bind(id,index-1).first();

   key=result?.photo_key||'';
  }

  if(!key){
   return scheduleJSON({error:'找不到照片'},404);
  }

  const file=await env.UPLOADS?.get(key);

  if(!file){
   return scheduleJSON({error:'找不到照片'},404);
  }

  return new Response(file.body,{
   headers:{
    'Content-Type':file.httpMetadata?.contentType||'image/jpeg',
    'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff'
   }
  });
 }catch(e){
  return scheduleJSON({error:e.message||'照片讀取失敗'},400);
 }
}

async function scheduleMaterialUploadCore71(request,env,employee){
 const stored=[];

 try{
  if(
   request.method!=='POST'||
   !scheduleAllowed(employee,'schedule.view')
  ){
   return scheduleJSON({error:'沒有每日料件登錄權限'},403);
  }

  if(request.headers.get('origin')!==new URL(request.url).origin){
   return scheduleJSON({error:'來源驗證失敗'},403);
  }

  if(Number(request.headers.get('content-length')||0)>9000000){
   return scheduleJSON({
    error:'一次最多10張照片，每張照片不可超過800 KB'
   },413);
  }

  const form=await request.formData();
  const id=String(form.get('id')||'');
  const day=String(form.get('day')||'');
  const title=String(form.get('title')||'').trim();
  const projectName=String(form.get('projectName')||'').trim();
  const category=String(form.get('category')||'');
  const quantity=Number(form.get('quantity'));
  const revision=Number(form.get('revision'));
  const note=String(form.get('note')||'');

  if(
   !scheduleText(id,80)||
   !scheduleDate(day)||
   !scheduleText(title,160)||
   !scheduleText(projectName,160)||
   !['收料','出貨','送貨'].includes(category)||
   !Number.isSafeInteger(quantity)||
   quantity<1||
   quantity>1000000||
   !Number.isInteger(revision)||
   revision<0||
   note.length>1000
  ){
   return scheduleJSON({
    error:'請檢查案件名稱、料件日期、類型、名稱和數量'
   },400);
  }

  const old=await env.DB.prepare(
   "SELECT kind,revision,author_id,author_name,receipt_photo_key,receipt_photo_name,item_photo_key,item_photo_name FROM schedule_entries WHERE id=?"
  ).bind(id).first();

  if(old&&old.kind!=='material'){
   return scheduleJSON({error:'紀錄類型不符'},400);
  }

  if(!scheduleAllowed(employee,'schedule.material.'+(old?'edit':'create'))){
   return scheduleJSON({error:'沒有料件操作權限'},403);
  }

  if((old?.revision||0)!==revision){
   return scheduleJSON({error:'紀錄已由他人修改，請重新載入'},409);
  }

  let authorId=old?.author_id||String(employee.id);
  let authorName=old?.author_name||employee.name;

  const requested=String(form.get('authorId')||'');

  if(requested&&requested!==authorId){
   if(!scheduleAllowed(employee,'schedule.material.author')){
    return scheduleJSON({error:'沒有修改登記人的權限'},403);
   }

   const person=await env.DB.prepare(
    "SELECT id,name FROM employees WHERE id=? AND status='active'"
   ).bind(requested).first();

   if(!person){
    return scheduleJSON({error:'登記人已停用或不存在'},400);
   }

   authorId=String(person.id);
   authorName=person.name;
  }

  const receiptUpload=form.get('receiptPhoto');const receiptFiles=receiptUpload instanceof File&&receiptUpload.size?[receiptUpload]:[];
  const incoming=[...form.getAll('photo'),...form.getAll('itemPhoto')].filter(file=>file instanceof File&&file.size);

  if(incoming.length+receiptFiles.length>10){
   return scheduleJSON({error:'料件照片一次最多10張'},400);
  }

  for(const file of [...incoming,...receiptFiles]){
   if(
    !['image/jpeg','image/png','image/webp'].includes(file.type)||
    file.size>schedulePhotoLimit67||
    !env.UPLOADS
   ){
    return scheduleJSON({
     error:'每張照片需為小於800 KB的 JPG、PNG 或 WebP'
    },400);
   }
  }

  const oldExtra=old
   ?await env.DB.prepare(
     "SELECT photo_key FROM schedule_material_photos WHERE material_id=?"
    ).bind(id).all()
   :{results:[]};

  let receiptKey=old?.receipt_photo_key||'',receiptName=old?.receipt_photo_name||'';
  if(receiptFiles.length){const receipt=receiptFiles[0];receiptKey='schedule-material/'+id+'/receipt/'+crypto.randomUUID();receiptName=receipt.name.slice(0,200);await env.UPLOADS.put(receiptKey,receipt.stream(),{httpMetadata:{contentType:receipt.type}});stored.push(receiptKey);}
  let itemKey=old?.item_photo_key||'';
  let itemName=old?.item_photo_name||'';

  const newPhotos=[];

  if(incoming.length){
   for(let i=0;i<incoming.length;i++){
    const photo=incoming[i];
    const key='schedule-material/'+id+'/item/'+crypto.randomUUID();

    await env.UPLOADS.put(
     key,
     photo.stream(),
     {httpMetadata:{contentType:photo.type}}
    );

    stored.push(key);

    newPhotos.push({
     id:crypto.randomUUID(),
     key,
     name:String(photo.name||'photo.jpg').slice(0,200),
     sortIndex:i
    });
   }

   itemKey=newPhotos[0].key;
   itemName=newPhotos[0].name;
  }

  const now=new Date().toISOString();

  const mainWrite=old?env.DB.prepare(
    "UPDATE schedule_entries SET author_id=?,author_name=?,day=?,end_day=?,title=?,project_name=?,category=?,quantity=?,note=?,receipt_photo_key=?,receipt_photo_name=?,item_photo_key=?,item_photo_name=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND kind='material'"
   ).bind(
    authorId,
    authorName,
    day,
    day,
    title,
    projectName,
    category,
    quantity,
    note,
    receiptKey,
    receiptName,
    itemKey,
    itemName,
    now,
    id,
    revision
   ):env.DB.prepare(
    "INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,project_name,author_id,author_name,created_at,updated_at,revision,receipt_photo_key,receipt_photo_name,item_photo_key,item_photo_name) VALUES (?,'material',?,?,?,'','#4e8069',?,?,?,'',?,?,?,?,?,1,?,?,?,?)"
   ).bind(
    id,
    day,
    day,
    title,
    note,
    category,
    quantity,
    projectName,
    authorId,
    authorName,
    now,
    now,
    receiptKey,
    receiptName,
    itemKey,
    itemName
   );

  const statements=[mainWrite,...(incoming.length?[
    env.DB.prepare(
     "DELETE FROM schedule_material_photos WHERE material_id=?"
    ).bind(id),
    ...newPhotos.slice(1).map(photo=>
     env.DB.prepare(
      "INSERT INTO schedule_material_photos(id,material_id,photo_key,photo_name,sort_index,created_at) VALUES (?,?,?,?,?,?)"
     ).bind(
      photo.id,
      id,
      photo.key,
      photo.name,
      photo.sortIndex,
      now
     )
    )
   ]:[])];
  const oldKeys=[...(receiptFiles.length?[old?.receipt_photo_key]:[]),...(incoming.length?[old?.item_photo_key]:[]),...(incoming.length?(oldExtra.results||[]).map(photo=>photo.photo_key):[])].filter(Boolean);
  statements.push(...schedulePhotoJobs85(env,oldKeys));
  if(!old&&env.materialRuntime126)statements.push(env.DB.prepare("INSERT OR IGNORE INTO material_pending126(material_id,actor_id,actor_name,status,created_at) VALUES(?,?,?,'pending',?)").bind(id,employee.id,employee.name,now));
  await scheduleCommit85(env,statements,[{id,kind:'material',revision}]);
  const discard=scheduleDiscardPhotos85(env,oldKeys);if(env.deferMaterialCleanup126)env.deferMaterialCleanup126(discard);else await discard;

  return scheduleJSON({
   saved:true,
   ...(env.materialRuntime126?{item:await env.DB.prepare("SELECT *,((CASE WHEN item_photo_key<>'' THEN 1 ELSE 0 END)+(SELECT COUNT(*) FROM schedule_material_photos p WHERE p.material_id=schedule_entries.id)) AS photo_count FROM schedule_entries WHERE id=?").bind(id).first(),created:!old}:{}),
   photoCount:incoming.length||undefined
  });

 }catch(e){
  await scheduleDiscardPhotos85(env,stored);

  return scheduleJSON({
   error:e.message||'料件照片上傳失敗'
  },e.status||400);
 }
}
const scheduleReadable71=x=>{try{const a=JSON.parse(x);return Array.isArray(a)?a.join('、'):String(x||'')}catch{return String(x||'')}};
const scheduleShift71=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
async function scheduleTables71(env){
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_copies71 (week TEXT PRIMARY KEY,created_at TEXT NOT NULL)').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_text71 (id TEXT PRIMARY KEY,kind TEXT NOT NULL,day TEXT NOT NULL,actor TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL)').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_text_refs71 (id TEXT PRIMARY KEY)').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_hidden_text71 (id TEXT PRIMARY KEY)').run();
}
async function scheduleExtra71(request,env,employee,input){
 const url=new URL(request.url),method=request.method;
 if(!scheduleAllowed(employee,'schedule.view'))return scheduleJSON({error:'沒有查看工作排程的權限'},403);
 
 await scheduleTables71(env);
 if(method==='GET'){
  if(!scheduleAllowed(employee,'schedule.text.'+url.searchParams.get('kind')))return scheduleJSON({error:'沒有查看此文字紀錄的權限'},403);
  const from=url.searchParams.get('from'),to=url.searchParams.get('to'),kind=url.searchParams.get('kind');
  if(!scheduleDate(from)||!scheduleDate(to)||to<from||Date.parse(to)-Date.parse(from)>370*86400000||!['daily','weekly'].includes(kind))return scheduleJSON({error:'日期或類型不正確'},400);
  const rows=await env.DB.prepare('SELECT * FROM schedule_text71 WHERE kind=? AND day BETWEEN ? AND ? ORDER BY created_at DESC,id').bind(kind,from,to).all();
  const entries=await env.DB.prepare("SELECT * FROM schedule_entries WHERE (kind=? OR (?='daily' AND kind='material')) AND day<=? AND end_day>=? AND NOT EXISTS(SELECT 1 FROM schedule_text_refs71 r WHERE r.id=schedule_entries.id) ORDER BY day DESC,id").bind(kind,kind,to,from).all();
  const reports=kind==='daily'?await env.DB.prepare('SELECT * FROM schedule_reports WHERE day BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM schedule_text_refs71 r WHERE r.id=schedule_reports.id)').bind(from,to).all():{results:[]};
  const hidden=await env.DB.prepare('SELECT id FROM schedule_hidden_text71').all();const excluded=new Set(hidden.results.map(e=>e.id));
  return scheduleJSON({items:[...rows.results,...reports.results.map(e=>({id:'report:'+e.id,kind:'daily',day:e.day,actor:e.author_name,created_at:e.created_at,body:'工作回報｜'+e.body})),...entries.results.map(e=>({id:'entry:'+e.id,kind:e.kind,day:e.day,actor:e.author_name,created_at:e.created_at,body:(e.kind==='material'?'料件紀錄｜':'排程｜')+e.day+' 至 '+e.end_day+'｜【'+e.title+'】｜'+e.category+'｜'+e.assignee}))].filter(e=>!excluded.has(e.id))});
 }
 if(request.headers.get('origin')!==url.origin)return scheduleJSON({error:'來源驗證失敗'},403);
 if(input.kind==='text_delete'){
  if(!scheduleAllowed(employee,'schedule.text.delete'))return scheduleJSON({error:'沒有刪除文字紀錄的權限'},403);
  if(method!=='DELETE'||!scheduleText(input.id,120))return scheduleJSON({error:'紀錄編號不正確'},400);
  await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO schedule_hidden_text71(id) VALUES(?)').bind(input.id),env.DB.prepare('DELETE FROM schedule_text71 WHERE id=?').bind(input.id)]);return scheduleJSON({deleted:true});
 }
 if(method!=='POST'||!scheduleAllowed(employee,input.kind==='copy_week'?'schedule.copy':'schedule.reset'))return scheduleJSON({error:'沒有每週排程權限'},403);
 const week=input.weekStart,end=scheduleDate(week)?scheduleShift71(week,6):'';
 if(!scheduleDate(week)||new Date(week+'T00:00:00Z').getUTCDay()!==1)return scheduleJSON({error:'請選擇正確的週別'},400);
 const now=new Date().toISOString(),statements=[];
 if(input.kind==='copy_week'){
  const source=scheduleShift71(week,-7),last=scheduleShift71(week,-1);
  const copyNote=()=>env.DB.prepare("INSERT INTO schedule_weekly_notes(week_start,body,updated_at,author_id,author_name) SELECT ?,body,?,?,? FROM schedule_weekly_notes WHERE week_start=? AND length(trim(body))>0 ON CONFLICT(week_start) DO NOTHING").bind(week,now,String(employee.id),employee.name,source);
  const noteWasCopied=result=>Number(result?.meta?.changes||0)>0;
  const alreadyCopied=async()=>scheduleJSON({saved:true,count:0,already:true,noteCopied:noteWasCopied(await copyNote().run())});
  if(await env.DB.prepare('SELECT week FROM schedule_copies71 WHERE week=?').bind(week).first())return alreadyCopied();
  const rows=await env.DB.prepare("SELECT * FROM schedule_entries WHERE kind='weekly' AND day<=? AND end_day>=? ORDER BY day,id").bind(last,source).all();
  if(!rows.results.length){
   if(noteWasCopied(await copyNote().run()))return scheduleJSON({saved:true,count:0,already:false,noteCopied:true});
   return scheduleJSON({error:'上週沒有可複製的安排'},400);
  }
  statements.push(env.DB.prepare('INSERT INTO schedule_copies71(week,created_at) VALUES(?,?)').bind(week,now),copyNote());
  const target=await env.DB.prepare("SELECT * FROM schedule_entries WHERE kind='weekly' AND day>=? AND end_day<=?").bind(week,end).all();
  const projected=rows.results.map(e=>({...e,day:scheduleShift71(e.day<source?source:e.day,7),end_day:scheduleShift71(e.end_day>last?last:e.end_day,7)}));
  const missing=scheduleUnique73(projected,target.results).kept;
  for(const e of missing)statements.push(env.DB.prepare("INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision,sort_index,assignee_ids) VALUES(?,'weekly',?,?,?,?,?,?,?,0,'',?,?,?,?,1,?,?)").bind(crypto.randomUUID(),e.day,e.end_day,e.title,e.assignee,e.color,e.note,e.category,String(employee.id),employee.name,now,now,e.sort_index||0,e.assignee_ids||'[]'));
  statements.push(env.DB.prepare('INSERT INTO schedule_text71 VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'weekly',week,employee.name,'複製上週排程｜新增 '+missing.length+' 項',now));
  if(missing.length&&env.audit117)statements.push(...env.audit117({id:crypto.randomUUID(),time:now,actor:employee.name,action:'複製每週排程',category:'weekly',location:'工作排程 > 每週排程',target:week,detail:'複製上週｜新增 '+missing.length+' 項｜'+JSON.stringify(missing)}));
  let results;try{results=await env.DB.batch(statements)}catch(e){if(await env.DB.prepare('SELECT week FROM schedule_copies71 WHERE week=?').bind(week).first())return alreadyCopied();throw e}return scheduleJSON({saved:true,count:missing.length,already:missing.length===0,noteCopied:noteWasCopied(results[1])});
 }
 // SQL-only range splitting is atomic, preserving the dates outside the selected week.
 const resetAuditBefore117=env.audit117?await env.DB.prepare("SELECT * FROM schedule_entries WHERE kind='weekly' AND day<=? AND end_day>=?").bind(end,week).all():null;
 statements.push(env.DB.prepare("INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision,sort_index,assignee_ids) SELECT lower(hex(randomblob(16))),kind,?,end_day,title,assignee,color,note,category,quantity,project_id,author_id,author_name,created_at,?,1,sort_index,assignee_ids FROM schedule_entries WHERE kind='weekly' AND day<? AND end_day>?").bind(scheduleShift71(end,1),now,week,end));
 statements.push(env.DB.prepare("DELETE FROM schedule_entries WHERE kind='weekly' AND day>=? AND end_day<=?").bind(week,end));
 statements.push(env.DB.prepare("UPDATE schedule_entries SET end_day=?,revision=revision+1,updated_at=? WHERE kind='weekly' AND day<? AND end_day>=?").bind(scheduleShift71(week,-1),now,week,week));
 statements.push(env.DB.prepare("UPDATE schedule_entries SET day=?,revision=revision+1,updated_at=? WHERE kind='weekly' AND day BETWEEN ? AND ? AND end_day>?").bind(scheduleShift71(end,1),now,week,end,end));
 statements.push(env.DB.prepare('DELETE FROM schedule_weekly_notes WHERE week_start=?').bind(week));
 statements.push(env.DB.prepare('DELETE FROM schedule_copies71 WHERE week=?').bind(week));
 statements.push(env.DB.prepare('INSERT INTO schedule_text71 VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'weekly',week,employee.name,'重置本週排程｜'+week+' 至 '+end,now));
 if(env.audit117)statements.push(...env.audit117({id:crypto.randomUUID(),time:now,actor:employee.name,action:'重置每週排程',category:'weekly',location:'工作排程 > 每週排程',target:week,detail:'重置 '+week+' 至 '+end+'｜原安排：'+JSON.stringify(resetAuditBefore117?.results||[])}));
 await env.DB.batch(statements);return scheduleJSON({saved:true});
}

// Add text history in the same D1 transaction as the data change.
async function scheduleAudited71(request,env,employee,handler){
 if(request.method==='GET')return handler(request,env,employee);
 let input={};try{const copy=request.clone();if(request.headers.get('content-type')?.includes('application/json'))input=await copy.json();else{const f=await copy.formData();for(const key of ['id','day','title','category','quantity','projectName','authorId','body','entryId'])input[key]=String(f.get(key)||'');input.kind='daily'}}catch{return handler(request,env,employee)}
 if(['delete_day','copy_daily','copy_week','reset_week','text_delete','options','leave','palette','dedupe_week'].includes(input.kind))return handler(request,env,employee);
 await scheduleTables71(env);
 const ids=[input.id,...(input.entries||[]).map(e=>e.id),...(input.deletions||[]).map(e=>e.id)].filter(Boolean),before=[];
 for(const id of ids){const old=await env.DB.prepare('SELECT * FROM schedule_entries WHERE id=?').bind(id).first();if(old)before.push(old)}
 const kind=input.kind==='weekly'||input.kind==='weekly_note'||input.entries?.some(e=>e.kind==='weekly')||before.some(e=>e.kind==='weekly')?'weekly':'daily';
 const day=input.day||input.weekStart||input.entries?.[0]?.day||before[0]?.day||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'});
 const label=request.method==='DELETE'?'刪除':before.length?'修改':'新增';
 const summary=(input.entries||[input]).filter(x=>x.title||x.body).map(e=>[e.title?'【'+e.title+'】':'',scheduleReadable71(e.category),scheduleReadable71(e.assignee),e.body||'',e.day?'日期 '+e.day:'',e.note||'',e.quantity?'數量 '+e.quantity:'',e.projectName||''].filter(Boolean).join('｜')).join('；');
 const body=label+'紀錄｜'+(summary||before.map(e=>e.title).join('、')||input.kind)+(input.deletions?.length?'｜移除 '+input.deletions.length+' 項':'')+(before.length?'｜修改前：'+before.map(e=>[e.day,e.title,e.category,e.quantity||'',e.author_name].join(' / ')).join('；'):'');
 const log=id=>env.DB.prepare('INSERT INTO schedule_text71 SELECT ?,?,?,?,?,? WHERE changes()>0').bind(id,kind,day,employee.name,body,new Date().toISOString());
 const logs=()=>{const id=crypto.randomUUID(),time=new Date().toISOString(),detail=body+'｜原資料：'+JSON.stringify(before)+'｜儲存內容：'+JSON.stringify(input);return[log(id),...ids.map(id=>env.DB.prepare('INSERT OR IGNORE INTO schedule_text_refs71(id) VALUES(?)').bind(id)),...(env.audit117?.({id:crypto.randomUUID(),time,actor:employee.name,action:label+(kind==='weekly'?'每週排程':'每日排程'),category:kind,location:'工作排程 > '+(kind==='weekly'?'每週排程':'每日排程'),target:day,detail},id)||[])]};
 const wrap=stmt=>({_native71:stmt,bind(...args){return wrap(stmt.bind(...args))},first:()=>stmt.first(),all:()=>stmt.all(),async run(){const results=await env.DB.batch([stmt,...logs()]);return results[0]}});
 const DB={prepare(sql){const stmt=env.DB.prepare(sql);return /^(INSERT|UPDATE|DELETE)\s/i.test(sql)&&/schedule_(entries|reports|weekly_notes)\b/i.test(sql)?wrap(stmt):stmt},batch:statements=>env.DB.batch([...statements.map(s=>s._native71||s),...logs()])};
 return handler(request,{...env,DB},employee);
}

export async function scheduleApi(request,env,employee){try{return await scheduleAudited71(request,env,employee,scheduleApiCore71)}catch(e){return scheduleJSON({error:e.message||"操作失敗"},400)}}

export async function scheduleMaterialUpload(request,env,employee){try{return await scheduleAudited71(request,env,employee,scheduleMaterialUploadCore71)}catch(e){return scheduleJSON({error:e.message||"操作失敗"},400)}}

export async function schedulePhotoUpload(request,env,employee){try{return await scheduleAudited71(request,env,employee,schedulePhotoUploadCore71)}catch(e){return scheduleJSON({error:e.message||"操作失敗"},400)}}

// Local wall times are entered and displayed in Asia/Taipei; end is exclusive.
async function scheduleLeaveTable72(env){await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_leave72 (id TEXT PRIMARY KEY,start_at TEXT NOT NULL,end_at TEXT NOT NULL,people TEXT NOT NULL,reason TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,author_name TEXT NOT NULL,updated_at TEXT NOT NULL)').run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS leave_notification_records102 (leave_id TEXT PRIMARY KEY,created_at TEXT NOT NULL)').run();
 const columns=await env.DB.prepare('PRAGMA table_info(schedule_leave72)').all();
 if(!columns.results.some(c=>c.name==='reason_note')){try{await env.DB.prepare("ALTER TABLE schedule_leave72 ADD COLUMN reason_note TEXT NOT NULL DEFAULT ''").run()}catch(e){const latest=await env.DB.prepare('PRAGMA table_info(schedule_leave72)').all();if(!latest.results.some(c=>c.name==='reason_note'))throw e;}}
}
function leaveTime72(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)&&scheduleDate(value.slice(0,10))&&Number(value.slice(11,13))<24&&Number(value.slice(14))<60;}
async function scheduleLeave72(request,env,employee,input){
 if(!scheduleAllowed(employee,'schedule.leave.'+(request.method==='DELETE'?'delete':input.revision?'edit':'create')))return scheduleJSON({error:'沒有此請假操作的權限'},403);
 if(!scheduleText(input.id,80)||!Number.isInteger(input.revision)||input.revision<0)return scheduleJSON({error:'請假資料不正確'},400);
 await scheduleLeaveTable72(env);await scheduleTables71(env);
 const old=await env.DB.prepare('SELECT * FROM schedule_leave72 WHERE id=?').bind(input.id).first();
 if(request.method==='DELETE'&&!old)return scheduleJSON({error:'找不到請假紀錄'},404);
 let people;
 if(request.method==='POST'){
  input.reasonNote=input.reason==='其他'&&typeof input.reasonNote==='string'?input.reasonNote.trim():'';
  if(input.reason==='其他'&&(!input.reasonNote||input.reasonNote.length>200))return scheduleJSON({error:'請填寫其他原因（最多 200 字）'},400);
  if(!leaveTime72(input.start)||!leaveTime72(input.end)||input.end<=input.start||Date.parse(input.end+'+08:00')-Date.parse(input.start+'+08:00')>366*86400000||!['事假','病假','公假','特休','其他'].includes(input.reason)||!Array.isArray(input.people)||!input.people.length||input.people.length>100||new Set(input.people).size!==input.people.length)return scheduleJSON({error:'請選擇人員、原因及正確的起訖時間（最長一年）'},400);
  const rows=await env.DB.prepare("SELECT id,name FROM employees WHERE status='active'").all(),active=new Map(rows.results.map(x=>[String(x.id),x]));
  if(!input.people.every(id=>typeof id==='string'&&active.has(id)))return scheduleJSON({error:'人員名單已更新，請重新開啟表單'},409);
  people=input.people.map(id=>({id,name:active.get(id).name}));
  if(old&&input.revision===0&&old.start_at===input.start&&old.end_at===input.end&&old.reason===input.reason&&(old.reason_note||'')===input.reasonNote&&old.people===JSON.stringify(people))return scheduleJSON({saved:true,already:true});
 }
 if((old?.revision||0)!==input.revision)return scheduleJSON({error:'請假紀錄已由他人修改，請重新載入'},409);
 const now=new Date().toISOString(),deleting=request.method==='DELETE';
 let duration=null;
 if(!deleting){
  const overlaps=await env.DB.prepare("SELECT l.people FROM schedule_leave72 l WHERE l.id<>? AND l.start_at<? AND l.end_at>?").bind(input.id,input.end,input.start).all();
  const blocked=new Set(overlaps.results.flatMap(l=>JSON.parse(l.people).map(p=>String(p.id))));
  const conflicts=people.filter(p=>blocked.has(p.id));if(conflicts.length)return scheduleJSON({error:conflicts.map(p=>p.name).join('、')+'已有重疊請假，這次所有人均未登記'},409);
  const calendar=env.leaveCalendar124?await env.leaveCalendar124(input.start,input.end):{};
  duration=leaveMinutes124(input.start,input.end,calendar);if(!duration)return scheduleJSON({error:'選擇的期間沒有工作時數，請確認日期時間'},400);
 }
 const stmt=deleting?env.DB.prepare('DELETE FROM schedule_leave72 WHERE id=? AND revision=?').bind(input.id,input.revision):old?env.DB.prepare('UPDATE schedule_leave72 SET start_at=?,end_at=?,people=?,reason=?,reason_note=?,revision=revision+1,author_name=?,updated_at=? WHERE id=? AND revision=?').bind(input.start,input.end,JSON.stringify(people),input.reason,input.reasonNote,employee.name,now,input.id,input.revision):env.DB.prepare('INSERT OR IGNORE INTO schedule_leave72(id,start_at,end_at,people,reason,reason_note,revision,author_name,updated_at) VALUES(?,?,?,?,?,?,1,?,?)').bind(input.id,input.start,input.end,JSON.stringify(people),input.reason,input.reasonNote,employee.name,now);
 const target=deleting?{start:old.start_at,end:old.end_at,people:JSON.parse(old.people),reason:old.reason,reasonNote:old.reason_note}:{...input,people};
 const body=(deleting?'刪除':old?'修改':'新增')+'請假｜'+target.people.map(x=>x.name).join('、')+'｜'+target.start.replace('T',' ')+' 至 '+target.end.replace('T',' ')+'｜'+target.reason+(target.reason==='其他'&&target.reasonNote?'：'+target.reasonNote:'');
 const token124=crypto.randomUUID(),statements=[];
 if(!deleting)statements.push(env.DB.prepare("INSERT INTO schedule_leave_guards124 VALUES(?,CASE WHEN NOT EXISTS(SELECT 1 FROM schedule_leave72 l,json_each(l.people) person WHERE l.id<>? AND l.start_at<? AND l.end_at>? AND CAST(json_extract(person.value,'$.id') AS TEXT) IN (SELECT value FROM json_each(?))) AND COALESCE((SELECT revision FROM schedule_leave72 WHERE id=?),0)=? THEN 1 ELSE 0 END)").bind(token124,input.id,input.end,input.start,JSON.stringify(input.people),input.id,input.revision));
 statements.push(stmt,env.DB.prepare('INSERT INTO schedule_text71 SELECT ?,?,?,?,?,? WHERE changes()>0').bind(crypto.randomUUID(),'daily',target.start.slice(0,10),employee.name,body,now));
 if(!old&&!deleting)statements.push(env.DB.prepare('INSERT OR IGNORE INTO leave_notification_records102(leave_id,created_at) SELECT ?,? WHERE changes()>0').bind(input.id,now));
 if(!deleting)statements.push(env.DB.prepare('UPDATE schedule_leave72 SET work_minutes=? WHERE id=?').bind(duration,input.id),env.DB.prepare('DELETE FROM schedule_leave_guards124 WHERE id=?').bind(token124));
 let results;try{results=await env.DB.batch(statements)}catch(error){if(/schedule_leave_guards124|CHECK constraint/.test(String(error)))return scheduleJSON({error:'請假資料已更新或有重疊，這次所有人均未登記，請重新檢查'},409);throw error;}
 if(!results[deleting?0:1].meta?.changes)return scheduleJSON({error:'資料已變更或完成登記，請重新載入'},409);
 const item=deleting?null:{...(old||{}),id:input.id,start_at:input.start,end_at:input.end,people,reason:input.reason,reason_note:input.reasonNote,revision:input.revision+1,author_name:employee.name,updated_at:now,work_minutes:duration};
 return scheduleJSON({saved:true,deleted:deleting,item});
}

async function scheduleCopyDaily124(request,env,employee,input){
 if(request.method!=='POST'||!scheduleAllowed(employee,'schedule.daily.copy')||!scheduleAllowed(employee,'schedule.daily.create'))return scheduleJSON({error:'沒有複製每日排程權限'},403);
 if(!scheduleDate(input.source)||!scheduleDate(input.target)||input.source===input.target||!scheduleText(input.id,80))return scheduleJSON({error:'請選擇不同的有效目標日期'},400);
 const prior=await env.DB.prepare('SELECT * FROM schedule_copy_requests124 WHERE id=?').bind(input.id).first();if(prior){if(prior.source_day!==input.source||prior.target_day!==input.target)return scheduleJSON({error:'複製要求不符'},409);return scheduleJSON({...JSON.parse(prior.result),already:true});}
 const source=(await env.DB.prepare("SELECT * FROM schedule_entries WHERE kind='daily' AND day<=? AND end_day>=? ORDER BY sort_index,created_at,id").bind(input.source,input.source).all()).results;
 if(!source.length)return scheduleJSON({error:'來源日期沒有工作排程'},400);
 const target=await env.DB.prepare("SELECT id FROM schedule_entries WHERE kind='daily' AND day<=? AND end_day>=? LIMIT 1").bind(input.target,input.target).first();if(target)return scheduleJSON({error:'目標日期已有工作排程，不能複製'},409);
 await scheduleTables71(env);const now=new Date().toISOString(),token=crypto.randomUUID(),result={saved:true,count:source.length,target:input.target},statements=[env.DB.prepare("INSERT INTO schedule_guard73 VALUES(?,CASE WHEN NOT EXISTS(SELECT 1 FROM schedule_entries WHERE kind='daily' AND day<=? AND end_day>=?) AND (SELECT COUNT(*) FROM schedule_entries WHERE kind='daily' AND day<=? AND end_day>=?)=? THEN 1 ELSE 0 END)").bind(token,input.target,input.target,input.source,input.source,source.length)];
 for(const row of source){statements.push(env.DB.prepare('UPDATE schedule_guard73 SET valid=CASE WHEN EXISTS(SELECT 1 FROM schedule_entries WHERE id=? AND revision=?) THEN 1 ELSE 0 END WHERE id=?').bind(row.id,row.revision,token));statements.push(env.DB.prepare("INSERT INTO schedule_entries(id,kind,day,end_day,title,assignee,assignee_ids,color,note,category,quantity,project_id,author_id,author_name,created_at,updated_at,revision,sort_index) VALUES(?,'daily',?,?,?,?,?,?,?,?,0,?,?,?,?,?,1,?)").bind(crypto.randomUUID(),input.target,input.target,row.title,row.assignee,row.assignee_ids||'[]',row.color,row.note,row.category,row.project_id||'',String(employee.id),employee.name,now,now,row.sort_index||0));}
 statements.push(env.DB.prepare('INSERT INTO schedule_text71 VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'daily',input.target,employee.name,'複製排程｜'+input.source+' → '+input.target+'｜'+source.length+' 項工作（不含回報）',now),env.DB.prepare('INSERT INTO schedule_copy_requests124 VALUES(?,?,?,?)').bind(input.id,input.source,input.target,JSON.stringify(result)),env.DB.prepare('DELETE FROM schedule_guard73 WHERE id=?').bind(token));
 if(env.audit117)statements.push(...env.audit117({id:crypto.randomUUID(),time:now,actor:employee.name,action:'複製每日排程',category:'daily',location:'工作排程 > 每日排程',target:input.target,detail:input.source+' → '+input.target+'｜'+source.length+' 項工作（不含回報）'}));
 try{await env.DB.batch(statements)}catch(error){if(/CHECK constraint|UNIQUE constraint/.test(String(error)))return scheduleJSON({error:'來源或目標排程已變動，未複製，請重新開啟'},409);throw error;}return scheduleJSON(result);
}

function scheduleNames73(e){try{const v=JSON.parse(e.assignee);if(Array.isArray(v))return [...new Set(v.filter(n=>typeof n==='string'&&n))]}catch{}return e.assignee?[e.assignee]:[];}
function scheduleSignature73(e){let content=e.category;try{const v=JSON.parse(content);if(Array.isArray(v))content=JSON.stringify([...new Set(v)].sort())}catch{}return JSON.stringify([e.day,e.end_day,e.title,content,e.color?.toLowerCase(),e.note||'',e.project_id||'',e.quantity||0]);}
// Deduplicate assignments, not entire multi-person records. Different dates/notes/colours remain distinct.
export function scheduleUnique73(rows,existing=[]){
 const seen=new Set(),kept=[],changes=[];
 const keys=e=>(scheduleNames73(e).length?scheduleNames73(e):['']).map(n=>JSON.stringify([scheduleSignature73(e),n]));
 for(const e of existing)for(const key of keys(e))seen.add(key);
 for(const e of rows){const names=scheduleNames73(e),all=names.length?names:[''],remaining=all.filter(n=>!seen.has(JSON.stringify([scheduleSignature73(e),n])));for(const n of remaining)seen.add(JSON.stringify([scheduleSignature73(e),n]));
  if(remaining.length){let identities=[];try{const oldIds=JSON.parse(e.assignee_ids||'[]');identities=remaining.map(n=>oldIds[names.indexOf(n)]).filter(Boolean)}catch{}const next={...e,assignee:names.length?JSON.stringify(remaining):'',assignee_ids:JSON.stringify(identities)};kept.push(next);if(remaining.length!==all.length)changes.push({before:e,after:next,removed:all.filter(n=>!remaining.includes(n))});}
  else changes.push({before:e,after:null,removed:all});
 }return{kept,changes};
}
async function scheduleSnapshot73(rows){const bytes=new TextEncoder().encode(JSON.stringify(rows));return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function scheduleDedupe73(request,env,employee,input=null){
 if(!scheduleAllowed(employee,'schedule.dedupe'))return scheduleJSON({error:'沒有整理重複排程的權限'},403);
 const url=new URL(request.url),week=input?.weekStart||url.searchParams.get('weekStart');if(!scheduleDate(week)||new Date(week+'T00:00Z').getUTCDay()!==1)return scheduleJSON({error:'請選擇正確週別'},400);const end=scheduleShift71(week,6);
 const result=await env.DB.prepare("SELECT * FROM schedule_entries WHERE kind='weekly' AND day>=? AND end_day<=? ORDER BY created_at,id").bind(week,end).all(),rows=result.results;
 const plan=scheduleUnique73(rows),token=await scheduleSnapshot73(rows),preview=plan.changes.map(c=>({id:c.before.id,title:c.before.title,day:c.before.day,endDay:c.before.end_day,people:c.removed,action:c.after?'移除重複指派':'移除重複工作'}));
 if(request.method==='GET')return scheduleJSON({token,weekStart:week,items:preview,removedRows:plan.changes.filter(c=>!c.after).length,assignments:plan.changes.reduce((n,c)=>n+c.removed.length,0)});
 if(request.method!=='POST'||request.headers.get('origin')!==url.origin)return scheduleJSON({error:'不支援的操作'},403);
 if(input.token!==token)return scheduleJSON({error:'排程已變動，請重新預覽後確認'},409);
 if(!plan.changes.length)return scheduleJSON({saved:true,count:0});
 await scheduleTables71(env);await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_guard73(id TEXT PRIMARY KEY,valid INTEGER NOT NULL CHECK(valid=1))').run();
 const id=crypto.randomUUID(),now=new Date().toISOString(),statements=[];
 // All guards and changes run in one transaction: any concurrent edit aborts the entire cleanup.
 statements.push(env.DB.prepare("INSERT INTO schedule_guard73 VALUES(?,CASE WHEN (SELECT count(*) FROM schedule_entries WHERE kind='weekly' AND day>=? AND end_day<=?)=? THEN 1 ELSE 0 END)").bind(id,week,end,rows.length));
 for(const e of rows)statements.push(env.DB.prepare('UPDATE schedule_guard73 SET valid=CASE WHEN EXISTS(SELECT 1 FROM schedule_entries WHERE id=? AND revision=?) THEN 1 ELSE 0 END WHERE id=?').bind(e.id,e.revision,id));
 for(const c of plan.changes){if(c.after)statements.push(env.DB.prepare('UPDATE schedule_entries SET assignee=?,assignee_ids=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?').bind(c.after.assignee,c.after.assignee_ids||'[]',now,c.before.id,c.before.revision));else statements.push(env.DB.prepare('DELETE FROM schedule_entries WHERE id=? AND revision=?').bind(c.before.id,c.before.revision));}
 statements.push(env.DB.prepare('INSERT INTO schedule_text71 VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),'weekly',week,employee.name,'整理重複排程｜'+week+' 至 '+end+'｜'+preview.map(c=>c.action+'：'+c.title+'／'+c.people.join('、')).join('；'),now));
 statements.push(env.DB.prepare('DELETE FROM schedule_guard73 WHERE id=?').bind(id));
 try{await env.DB.batch(statements)}catch(e){if(String(e.message).includes('CHECK'))return scheduleJSON({error:'排程已由他人更新，請重新預覽'},409);throw e}
 return scheduleJSON({saved:true,count:plan.changes.length});
}
const paletteDefaults73=['#ffd0d0','#ffe2cf','#fff5b3','#dbedcd','#cdebdc','#cdeaff','#d8ddfa','#e8d5ef','#d4d4d4','#ffffff'];
async function schedulePalette73(request,env,employee,input=null){
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS schedule_palette73(id INTEGER PRIMARY KEY CHECK(id=1),colors TEXT NOT NULL,revision INTEGER NOT NULL)').run();
 const row=await env.DB.prepare('SELECT colors,revision FROM schedule_palette73 WHERE id=1').first();
 if(request.method==='GET')return scheduleJSON({colors:row?JSON.parse(row.colors):paletteDefaults73,revision:row?.revision||0});
 if(request.method!=='POST'||!scheduleAllowed(employee,'schedule.palette'))return scheduleJSON({error:'沒有設定共用色票的權限'},403);
 if(!Array.isArray(input.colors)||input.colors.length!==10||!input.colors.every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))||!Number.isInteger(input.revision)||input.revision<0)return scheduleJSON({error:'請設定 10 格有效顏色'},400);
 if((row?.revision||0)!==input.revision)return scheduleJSON({error:'共用色票已更新，請重新開啟設定'},409);
 const colors=JSON.stringify(input.colors.map(x=>x.toLowerCase())),r=row?await env.DB.prepare('UPDATE schedule_palette73 SET colors=?,revision=revision+1 WHERE id=1 AND revision=?').bind(colors,input.revision).run():await env.DB.prepare('INSERT OR IGNORE INTO schedule_palette73 VALUES(1,?,1)').bind(colors).run();
 if(!r.meta?.changes)return scheduleJSON({error:'共用色票已更新，請重新開啟設定'},409);return scheduleJSON({saved:true,colors:JSON.parse(colors),revision:input.revision+1});
}

async function deleteDay180(request,env,employee,input){
 const reply=(body,status)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
 if(request.method!=='DELETE')return reply({error:'請使用刪除操作'},405);
 if(!['schedule.view','schedule.daily.deleteDay'].every(p=>employee.permissions?.includes(p)))return reply({error:'沒有整日刪除權限'},403);
 const {day,jobs,reports}=input;
 const validRows=(rows,n)=>Array.isArray(rows)&&rows.every(r=>Array.isArray(r)&&r.length===n&&typeof r[0]==='string')&&new Set(rows.map(r=>r[0])).size===rows.length;
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||!validRows(jobs,2)||!validRows(reports,3)||!jobs.length&&!reports.length)return reply({error:'日期或確認內容無效'},400);
 const db=env.DB,guard=crypto.randomUUID(),photoKeys="SELECT photo_key FROM schedule_reports WHERE day=? UNION SELECT p.photo_key FROM schedule_report_photos p JOIN schedule_reports r ON r.id=p.report_id WHERE r.day=?";
 const jobRows="SELECT id,revision FROM schedule_entries WHERE kind='daily' AND day=? AND end_day=?";
 const reportRows="SELECT id,updated_at,(CASE WHEN COALESCE(photo_key,'')='' THEN 0 ELSE 1 END)+(SELECT COUNT(*) FROM schedule_report_photos p WHERE p.report_id=r.id) FROM schedule_reports r WHERE day=?";
 const expected=(n)=>'SELECT '+Array.from({length:n},(_,i)=>"json_extract(value,'$["+i+"]')").join(',')+' FROM json_each(?)';
 const unchanged=(q,n)=>'NOT EXISTS('+q+' EXCEPT '+expected(n)+') AND NOT EXISTS('+expected(n)+' EXCEPT '+q+')';
 const j=JSON.stringify(jobs),r=JSON.stringify(reports),now=new Date().toISOString(),log=crypto.randomUUID(),detail='整日刪除｜排程 '+jobs.length+' 項、工作回報 '+reports.length+' 筆、照片 '+reports.reduce((a,b)=>a+Number(b[2]),0)+' 張';
 try{await db.batch([
  db.prepare('INSERT INTO schedule_guard73 VALUES(?,('+unchanged(jobRows,2)+') AND ('+unchanged(reportRows,3)+'))').bind(guard,day,day,j,j,day,day,day,r,r,day),
  db.prepare("INSERT OR IGNORE INTO retention_photo_jobs(job) SELECT json_object('key',photo_key) FROM ("+photoKeys+") WHERE COALESCE(photo_key,'')<>''").bind(day,day),
  db.prepare('DELETE FROM schedule_report_photos WHERE report_id IN (SELECT id FROM schedule_reports WHERE day=?)').bind(day),
  db.prepare('DELETE FROM schedule_reports WHERE day=?').bind(day),
  db.prepare("DELETE FROM schedule_entries WHERE kind='daily' AND day=? AND end_day=?").bind(day,day),
  db.prepare('INSERT INTO schedule_text71 VALUES(?,?,?,?,?,?)').bind(log,'daily',day,employee.name,detail,now),
  ...(env.audit117?.({id:crypto.randomUUID(),time:now,actor:employee.name,action:'整日刪除',category:'daily',location:'工作排程 > 每日排程',target:day,detail},log)||[]),
  db.prepare('DELETE FROM schedule_guard73 WHERE id=?').bind(guard)
 ]);}catch(e){if(/CHECK constraint|schedule_guard73.*valid/i.test(String(e)))return reply({error:'當天資料已變更，請重新開啟工作紀錄再確認。'},409);throw e}
 return reply({deleted:true},200);
}
