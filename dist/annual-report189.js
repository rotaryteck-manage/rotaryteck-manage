'use strict';
// 年度紀錄 PDF。資料沿用主管的完整備份（/api/backup-state）與照片清單（/api/backup-photos），
// 全部在瀏覽器內整理，不寫入任何資料。順序：整理資料 → 排版 → 寫成 PDF。
const annualSections189={schedule:'工作排程與回報',leave:'請假',meeting:'週會紀錄',warehouse:'庫房收領料',plating:'電鍍管理',wire:'線材管理',pcb:'PCB 管理',qc:'品檢報告',cases:'案件結案'};
const annualFontUrl189='/annual/noto-sans-tc-400.v1.ttf.gz';

/* ---------- 1. 整理資料 ---------- */
function annualStamp189(value,dateOnly=false){const at=Date.parse(value||'');if(!Number.isFinite(at))return{day:'',time:''};const text=new Date(at+8*3600000).toISOString();return{day:text.slice(0,10),time:dateOnly&&/^\d{4}-\d{2}-\d{2}(T00:00:00\.000Z)?$/.test(value)?'':text.slice(11,16)};}
function annualParse189(value,fallback){try{return JSON.parse(value)??fallback;}catch{return fallback;}}
function annualList189(value){const parsed=annualParse189(value,null);return Array.isArray(parsed)?parsed.map(x=>typeof x==='object'&&x?x.name||'':String(x)).filter(Boolean):value?[String(value)]:[];}
function annualShort189(day){return Number(day.slice(5,7))+'/'+Number(day.slice(8,10));}
function annualSpan189(a,b){return!b||a===b?annualShort189(a):annualShort189(a)+'～'+annualShort189(b);}
function annualPcb189(ev){
 const d=annualParse189(ev.detail,null);if(!d||typeof d!=='object')return String(ev.detail||'');
 const person=d.person?(ev.type==='PCB收料'?'收料人：':'領料人：')+d.person:'';
 if(Array.isArray(d.changes))return[person,d.reason,...d.changes.map(c=>((d.items||[]).filter(i=>i.itemId===c.itemId).map(i=>i.label).join('、')||'PCB')+'：'+c.before+' → '+c.after+'（'+(c.delta>0?'+':'')+c.delta+'）')].filter(Boolean).join('\n');
 return[person,d.name,d.label,d.fixture,d.holder?'領用人：'+d.holder:'',d.location?'位置：'+d.location:'',d.note,d.reason,d.file,d.count?(ev.type==='新增照片'?'照片 '+d.count+' 張':'PCB '+d.count+' 項'):''].filter(Boolean).join('｜');
}
// backup：完整備份；photoItems：照片清單；回傳該年度每一筆紀錄與附錄。
function annualCollect189(backup,photoItems,year){
 const state=backup.state||{},tables=backup.tables||{},rows=name=>tables[name]||[],from=year+'-01-01',to=year+'-12-31';
 const records=[],owned=new Set(),available=new Map((photoItems||[]).map(p=>[p.key,p]));
 const add=(section,day,record)=>{
  const photos=(record.photos||[]).filter(p=>p.key);for(const p of photos)owned.add(p.key);
  const end=record.end&&record.end>day?record.end:day;if(!day||end<from||day>to)return null;
  const item={section,time:'',title:'',body:'',people:'',by:'',...record,photos,day,end,at:day<from?from:day};records.push(item);return item;
 };
 const join=list=>list.filter(Boolean).join('、');
 // 排程：每日、每週各自獨立，只有工作項目、內容、人員、日期都對得上才合併。
 const extraReports=new Map();for(const p of rows('schedule_report_photos').slice().sort((a,b)=>a.sort_index-b.sort_index)){if(!extraReports.has(p.report_id))extraReports.set(p.report_id,[]);extraReports.get(p.report_id).push({key:p.photo_key});}
 const extraMaterial=new Map();for(const p of rows('schedule_material_photos').slice().sort((a,b)=>a.sort_index-b.sort_index)){if(!extraMaterial.has(p.material_id))extraMaterial.set(p.material_id,[]);extraMaterial.get(p.material_id).push({key:p.photo_key,label:'料件照片'});}
 const employees=new Map(rows('employees').map(e=>[String(e.id),e.name]));
 const people=e=>{const old=annualList189(e.assignee),ids=annualParse189(e.assignee_ids,[]);return Array.isArray(ids)&&ids.length?join(ids.map((id,i)=>employees.get(String(id))||old[i]||'已離職人員 #'+id)):join(old);};
 const entries=rows('schedule_entries').slice().sort((a,b)=>a.day.localeCompare(b.day)||a.sort_index-b.sort_index||a.created_at.localeCompare(b.created_at));
 const sameWork=e=>JSON.stringify([e.title.trim(),join(annualList189(e.category)),people(e)]);
 const daily=new Map();
 for(const e of entries.filter(e=>e.kind==='daily')){
  const item=add('schedule',e.day,{kind:'每日排程',end:e.end_day,title:e.title,body:join(annualList189(e.category)),note:e.note,people:people(e),by:e.author_name,order:0});
  if(item){const key=sameWork(e);if(!daily.has(key))daily.set(key,[]);daily.get(key).push(item);}
 }
 let merged=0;
 for(const e of entries.filter(e=>e.kind==='weekly')){
  const match=(daily.get(sameWork(e))||[]).find(x=>x.day>=e.day&&x.end<=e.end_day&&!x.weekly);
  if(match){merged++;match.weekly=annualSpan189(e.day,e.end_day);if(e.note&&e.note!==match.note)match.weeklyNote=e.note;if(e.author_name!==match.by)match.weeklyBy=e.author_name;continue;}
  add('schedule',e.day,{kind:'每週排程',end:e.end_day,title:e.title,body:join(annualList189(e.category)),note:e.note,people:people(e),by:e.author_name,order:-1});
 }
 for(const n of rows('schedule_weekly_notes'))if(String(n.body||'').trim())add('schedule',n.week_start,{kind:'每週備註',body:n.body,by:n.author_name,order:-2});
 for(const r of rows('schedule_reports')){
  const title=join([r.work_title,join(annualList189(r.work_content))]);
  add('schedule',r.day,{kind:'工作回報',time:annualStamp189(r.created_at).time,title,body:r.body,people:r.author_name,photos:[...(r.photo_key?[{key:r.photo_key}]:[]),...(extraReports.get(r.id)||[])],order:1});
 }
 for(const l of rows('schedule_leave72')){const hours=Number(l.work_minutes)>0?'（共 '+Math.round(l.work_minutes/6)/10+' 小時）':'';
  add('leave',l.start_at.slice(0,10),{kind:'請假',end:l.end_at.slice(0,10),title:join(annualList189(l.people)),body:[l.reason,l.reason_note].filter(Boolean).join('：'),note:l.start_at.replace('T',' ')+' 至 '+l.end_at.replace('T',' ')+hours,by:l.author_name});}
 for(const m of rows('meetings117'))if(!m.deleted_at)add('meeting',m.day,{kind:'週會',time:m.time,title:m.place,people:join(annualList189(m.attendees)),by:m.author_name,
  body:annualParse189(m.notes,[]).map((n,i)=>(i+1)+'. '+(n.content||'')+(n.suggestion?'\n　建議：'+n.suggestion:'')).join('\n')});
 // 庫房
 const root=[...available.keys()].find(k=>/^images\/[^/]+\//.test(k))?.match(/^images\/[^/]+\//)[0]||'images/-/';
 const projects=[...(state.projects||[]).map(p=>({p,gone:''})),...(state.deletedProjects||[]).map(x=>({p:x.project,gone:'（已刪除的專案）'}))];
 const projectById=new Map(projects.map(x=>[encodeURIComponent(x.p.id),x]));
 for(const{p,gone}of projects)for(const log of p.materialLogs||[]){
  const{day,time}=annualStamp189(log.time,true),groups=new Map();
  for(const[bucket,fallback]of [['received','收料'],['issued','領料']])for(const item of log[bucket]||[]){const kind=bucket==='issued'&&item.category||fallback;if(!groups.has(kind))groups.set(kind,[]);groups.get(kind).push(item);}
  for(const[kind,items]of groups)add('warehouse',day,{kind,time,title:p.name+gone,body:items.map(i=>i.name+(i.spec?'（'+i.spec+'）':'')+' × '+i.qty).join('、'),people:log.actor,project:p.name,
   photos:items.filter(i=>i.photo?.id).map(i=>({key:root+'receipts/'+encodeURIComponent(i.photo.projectId||p.id)+'/'+i.photo.id,label:'料件照片'}))});
  if(log.correction){const part=[...(p.parts||[]),...(p.archivedParts||[]).map(x=>x.part)].find(x=>x.id===log.correction.partId),delta=Number(log.correction.delta)||0;add('warehouse',day,{kind:'數量更正',time,title:p.name+gone,body:(part?.name||'零件')+'：'+(delta>0?'+':'')+delta,people:log.actor,project:p.name});}
 }
 for(const e of entries.filter(e=>e.kind==='material'))add('warehouse',e.day,{kind:e.category||'料件',time:annualStamp189(e.created_at).time,title:e.project_name,body:e.title+' × '+e.quantity,note:e.note,people:e.author_name,project:e.project_name,
  photos:[{key:e.receipt_photo_key,label:'收據照片'},{key:e.item_photo_key,label:'料件照片'},...(extraMaterial.get(e.id)||[])]});
 // 只有上傳、沒有連到某筆收領料的照片，依「專案＋上傳日期＋人員」收成一筆。
 const loose=new Map(),gather=(section,group,record,photo)=>{const key=JSON.stringify([section,...group]);if(!loose.has(key))loose.set(key,{section,record,photos:[]});loose.get(key).photos.push(photo);};
 for(const photo of available.values()){
  const receipt=photo.key.match(/^images\/[^/]+\/receipts\/([^/]+)\//);if(!receipt||owned.has(photo.key))continue;
  const found=projectById.get(receipt[1]),{day,time}=annualStamp189(photo.created);if(!found)continue;
  gather('warehouse',[receipt[1],day,photo.actor],{day,kind:'收據照片',time,title:found.p.name+found.gone,people:photo.actor,project:found.p.name},{key:photo.key});
 }
 // 電鍍
 const platingPhotos=new Map();for(const photo of available.values()){const m=photo.key.match(/^images\/[^/]+\/plating\/([^/]+\/[^/]+)\//);if(m){if(!platingPhotos.has(m[1]))platingPhotos.set(m[1],[]);platingPhotos.get(m[1]).push({key:photo.key});}}
 const inspection={passed:'品檢通過',abnormal:'品檢異常',pending:'尚未品檢'};
 for(const p of state.platingProjects||[])for(const s of p.shipments||[]){
  const title=p.name+(p.archived?'（已刪除的專案）':'')+'　第 '+s.number+' 次送鍍',groups=(s.groups||[]).map(g=>g.sets+' 組：'+(g.rings||[]).map(r=>r.name+' × '+r.qty).join('、')).join('\n');
  const detail=['廠商：'+s.vendor,'寄出 '+s.sent,s.returned?'回貨 '+s.returned:'尚未回貨',s.returned?inspection[s.inspection]:'',s.welderName?'焊接：'+s.welderName:''].filter(Boolean).join('｜');
  add('plating',s.sent,{kind:'送鍍',title,body:detail+'\n'+groups,note:s.note,people:s.welderName||'',project:p.name,photos:platingPhotos.get(encodeURIComponent(p.id)+'/'+encodeURIComponent(s.id))||[]});
  if(s.returned&&s.returned.slice(0,7)!==s.sent.slice(0,7))add('plating',s.returned,{kind:'回貨',title,body:detail,note:s.note,people:s.welderName||'',project:p.name});
 }
 // 線材
 const types=new Map((state.wireTypes||[]).map(t=>[t.id,t])),reels=new Map(),ordinal=new Map();
 for(const r of state.wireReels||[]){const n=(ordinal.get(r.wireId)||0)+1;ordinal.set(r.wireId,n);reels.set(r.id,(types.get(r.wireId)?.name||'線材')+'　第 '+n+' 捆｜'+r.color);}
 const batches=new Map();
 for(const c of state.wireCuts||[]){const key=c.batchId||c.id;if(!batches.has(key))batches.set(key,{first:c,lines:[],photos:[]});const b=batches.get(key);b.lines.push((reels.get(c.reelId)||'線材')+'：'+c.length+' cm × '+c.quantity+' 條');if(c.photoId)b.photos.push({key:'wire-photos/'+c.photoId});}
 for(const{first,lines,photos}of batches.values()){const{day,time}=annualStamp189(first.time);add('wire',day,{kind:'裁線',time,title:first.projectName||'未填案名',body:lines.join('\n'),people:first.actor,project:first.projectName||'',photos});}
 const restock={low:'標記需補貨',order:'已叫貨',receive:'已入庫',undoOrder:'撤銷叫貨',undoReceive:'撤銷入庫'};
 for(const r of state.wireReels||[]){
  for(const p of r.photos||[]){const key='wire-photos/'+p.id;if(owned.has(key))continue;const{day,time}=annualStamp189(p.created);gather('wire',[r.id,day,p.actor],{day,kind:'線捆照片',time,title:reels.get(r.id),people:p.actor},{key});}
  for(const cycle of [...(r.restockHistory||[]),r.restock].filter(Boolean))for(const ev of cycle.events||[]){const{day,time}=annualStamp189(ev.time);add('wire',day,{kind:'補貨',time,title:reels.get(r.id),body:restock[ev.action]||ev.action,people:ev.actor});}
 }
 // PCB
 const pcbName=new Map(rows('pcb_projects171').map(p=>[p.id,p.name]));
 for(const ev of rows('pcb_events171')){const{day,time}=annualStamp189(ev.created_at);if(ev.type==='新增照片')continue;add('pcb',day,{kind:ev.type,time,title:pcbName.get(ev.project_id)||'已刪除的案件',body:annualPcb189(ev),people:ev.actor_name,project:pcbName.get(ev.project_id)||''});}
 const pcbLabel=new Map([...rows('pcb_links171').map(l=>['pcb:'+l.item_id,l.label]),...rows('pcb_fixtures171').map(f=>['fixture:'+f.id,'治具 '+f.name])]);
 for(const p of rows('pcb_photos171'))if(!p.deleted_at){if(owned.has(p.storage_key))continue;owned.add(p.storage_key);const{day,time}=annualStamp189(p.created_at),entity=p.entity_type+':'+p.entity_id;gather('pcb',[p.project_id,entity,day,p.actor_name],{day,kind:'新增照片',time,title:pcbName.get(p.project_id)||'已刪除的案件',body:pcbLabel.get(entity)||'',people:p.actor_name,project:pcbName.get(p.project_id)||''},{key:p.storage_key});}
 for(const{section,record,photos}of loose.values())add(section,record.day,{...record,photos});
 // 品檢：PDF 附件只列檔名
 const qcName=new Map(rows('qc_projects124').map(p=>[p.id,p.name+(p.deleted_at?'（已刪除的案件）':'')]));
 for(const u of rows('qc_uploads124')){
  const files=rows('qc_files124').filter(f=>f.upload_id===u.id).sort((a,b)=>a.position-b.position||a.order_no-b.order_no);
  add('qc',u.stamp.slice(0,10),{kind:'品檢報告',time:u.stamp.slice(11,16),title:qcName.get(u.project_id)||'',body:files.map(f=>f.original_name+(f.deleted_at?'（已刪除）':f.superseded_by?'（已換新版）':'')).join('\n'),note:u.note,people:u.author_name,project:qcName.get(u.project_id)||''});
 }
 for(const c of state.cases||[])if(c.actualClosedDate)add('cases',c.actualClosedDate,{kind:'結案',title:c.name+(c.batch?'　第 '+c.batch+' 批':''),body:[(c.quantity||1)+' 套',c.vendor?'廠商：'+c.vendor:'',c.closedDate?'預計完成日 '+c.closedDate:''].filter(Boolean).join('｜'),project:c.name});
 records.sort((a,b)=>a.at.localeCompare(b.at)||(a.order||0)-(b.order||0)||a.time.localeCompare(b.time));
 // 附錄
 const inYear=value=>{const{day}=annualStamp189(value);return day>=from&&day<=to;};
 const logs=(state.logs||[]).filter(l=>inYear(l.time)).sort((a,b)=>a.time.localeCompare(b.time)).map(l=>({...annualStamp189(l.time),actor:l.actor||'未記錄人員',action:l.action,location:l.location||'',detail:l.detail}));
 const texts=rows('schedule_text71').filter(t=>t.day>=from&&t.day<=to).sort((a,b)=>a.day.localeCompare(b.day)||a.created_at.localeCompare(b.created_at)).map(t=>({day:t.day,time:'',actor:t.actor,action:t.kind==='weekly'?'每週排程':'每日排程',location:'',detail:t.body}));
 const cases=(state.cases||[]).map(c=>[c.name,c.batch?'第 '+c.batch+' 批':'',String(c.quantity||1),c.vendor||'',c.closedDate||'',c.actualClosedDate||'',c.status]);
 const unplaced=[...available.values()].filter(p=>!owned.has(p.key)&&inYear(p.created)&&/^(schedule\/|schedule-material\/|wire-photos\/|pcb171\/|images\/[^/]+\/(receipts|plating|wire)\/)/.test(p.key)).sort((a,b)=>a.created.localeCompare(b.created)).map(p=>({...annualStamp189(p.created),actor:p.actor,name:p.name,key:p.key}));
 return{year,from,to,records,logs,texts,cases,unplaced,merged,pcbHidden:!tables.pcb_projects171};
}

/* ---------- 2. 字型與 PDF 寫入 ---------- */
function annualFont189(buffer){
 const view=new DataView(buffer),bytes=new Uint8Array(buffer),tables={};
 for(let i=0,n=view.getUint16(4);i<n;i++){const at=12+i*16;tables[String.fromCharCode(...bytes.subarray(at,at+4))]={offset:view.getUint32(at+8),length:view.getUint32(at+12)};}
 const unit=view.getUint16(tables.head.offset+18),longLoca=view.getInt16(tables.head.offset+50)===1,glyphs=view.getUint16(tables.maxp.offset+4),metrics=view.getUint16(tables.hhea.offset+34);
 const cmap=new Map(),start=tables.cmap.offset;let table=0;
 for(let i=0,n=view.getUint16(start+2);i<n;i++){const at=start+view.getUint32(start+8+i*8);if(view.getUint16(at)===12)table=at;}
 if(!table)throw Error('中文字型格式不正確');
 for(let i=0,n=view.getUint32(table+12);i<n;i++){const at=table+16+i*12,first=view.getUint32(at),last=view.getUint32(at+4),glyph=view.getUint32(at+8);for(let c=first;c<=last;c++)cmap.set(c,glyph+c-first);}
 const loca=i=>longLoca?view.getUint32(tables.loca.offset+i*4):view.getUint16(tables.loca.offset+i*2)*2;
 const width=g=>view.getUint16(tables.hmtx.offset+Math.min(g,metrics-1)*4)*1000/unit;
 // 只留用到的字，字的編號不變，所以其他表格可以直接沿用。
 function subset(used){
  const keep=new Set([0,...used]),queue=[...keep];
  while(queue.length){const g=queue.pop(),at=tables.glyf.offset+loca(g);if(loca(g)===loca(g+1)||view.getInt16(at)>=0)continue;let p=at+10,flags;do{flags=view.getUint16(p);const child=view.getUint16(p+2);if(!keep.has(child)){keep.add(child);queue.push(child);}p+=4+(flags&1?4:2)+(flags&8?2:flags&64?4:flags&128?8:0);}while(flags&32);}
  let size=0;const locaOut=new DataView(new ArrayBuffer((glyphs+1)*4)),parts=[];
  for(let g=0;g<glyphs;g++){locaOut.setUint32(g*4,size);if(keep.has(g)){const part=bytes.subarray(tables.glyf.offset+loca(g),tables.glyf.offset+loca(g+1));parts.push([size,part]);size+=part.length+3&~3;}}
  locaOut.setUint32(glyphs*4,size);const glyf=new Uint8Array(size);for(const[at,part]of parts)glyf.set(part,at);
  const head=bytes.slice(tables.head.offset,tables.head.offset+tables.head.length);new DataView(head.buffer).setInt16(50,1);
  const copy=name=>bytes.subarray(tables[name].offset,tables[name].offset+tables[name].length);
  const out=[['cmap',copy('cmap')],['glyf',glyf],['head',head],['hhea',copy('hhea')],['hmtx',copy('hmtx')],['loca',new Uint8Array(locaOut.buffer)],['maxp',copy('maxp')]];
  let offset=12+out.length*16;const total=out.reduce((n,[,d])=>n+(d.length+3&~3),offset),file=new Uint8Array(total),w=new DataView(file.buffer);
  w.setUint32(0,0x10000);w.setUint16(4,out.length);w.setUint16(6,64);w.setUint16(8,2);w.setUint16(10,out.length*16-64);
  out.forEach(([name,data],i)=>{const at=12+i*16;for(let k=0;k<4;k++)file[at+k]=name.charCodeAt(k);file.set(data,offset);let sum=0;for(let p=offset;p<offset+data.length;p+=4)sum=sum+w.getUint32(p)>>>0;w.setUint32(at+4,sum);w.setUint32(at+8,offset);w.setUint32(at+12,data.length);offset+=data.length+3&~3;});
  return file;
 }
 return{cmap,width,subset,ascent:view.getInt16(tables.hhea.offset+4)*1000/unit,descent:view.getInt16(tables.hhea.offset+6)*1000/unit};
}
async function annualDeflate189(data){return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());}
const annualHex189=text=>{let out='FEFF';for(let i=0;i<text.length;i++)out+=text.charCodeAt(i).toString(16).padStart(4,'0');return'<'+out+'>';};
// pages：[{ops:[字串],images:Set,links:[{rect,page,y}]}]；outline：[{title,page,y,children}]；images：[{data,width,height}]
async function annualWrite189({pages,outline,images,font,used,title}){
 const encoder=new TextEncoder(),parts=[],offsets=[];let size=0,count=0;
 const push=data=>{const d=typeof data==='string'?encoder.encode(data):data;parts.push(d);size+=d.length??d.size;},reserve=()=>++count,object=(id,body)=>{offsets[id]=size;push(id+' 0 obj\n'+body+'\nendobj\n');};
 const stream=(id,dict,data)=>{offsets[id]=size;push(id+' 0 obj\n<<'+dict+' /Length '+(data.length??data.size)+'>>\nstream\n');push(data);push('\nendstream\nendobj\n');};
 push('%PDF-1.7\n');push(new Uint8Array([37,226,227,207,211,10]));
 const catalog=reserve(),tree=reserve(),info=reserve(),fontId=reserve(),cid=reserve(),descriptor=reserve(),file=reserve(),unicode=reserve(),pageIds=pages.map(()=>reserve()),imageIds=images.map(()=>reserve());
 const fontFile=font.subset(used.keys()),name='/ANNUAL+NotoSansTC';
 object(fontId,'<</Type/Font/Subtype/Type0/BaseFont'+name+'/Encoding/Identity-H/DescendantFonts['+cid+' 0 R]/ToUnicode '+unicode+' 0 R>>');
 object(cid,'<</Type/Font/Subtype/CIDFontType2/BaseFont'+name+'/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor '+descriptor+' 0 R/CIDToGIDMap/Identity/DW 1000/W['+[...used.keys()].sort((a,b)=>a-b).map(g=>g+'['+Math.round(font.width(g))+']').join('')+']>>');
 object(descriptor,'<</Type/FontDescriptor/FontName'+name+'/Flags 4/FontBBox[-1000 -400 3000 1200]/ItalicAngle 0/Ascent '+Math.round(font.ascent)+'/Descent '+Math.round(font.descent)+'/CapHeight 733/StemV 80/FontFile2 '+file+' 0 R>>');
 stream(file,'/Filter/FlateDecode/Length1 '+fontFile.length,await annualDeflate189(fontFile));
 const map=[...used].map(([g,code])=>'<'+g.toString(16).padStart(4,'0')+'><'+[...String.fromCodePoint(code)].flatMap(c=>c.split('')).map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('')+'>');
 let chunks='';for(let i=0;i<map.length;i+=100){const part=map.slice(i,i+100);chunks+=part.length+' beginbfchar\n'+part.join('\n')+'\nendbfchar\n';}
 stream(unicode,'/Filter/FlateDecode',await annualDeflate189(encoder.encode('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Annual def /CMapType 2 def 1 begincodespacerange <0000><FFFF> endcodespacerange\n'+chunks+'endcmap CMapName currentdict /CMap defineresource pop end end')));
 images.forEach((image,i)=>stream(imageIds[i],'/Type/XObject/Subtype/Image/Width '+image.width+'/Height '+image.height+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode',image.data));
 for(const[i,page]of pages.entries()){
  const content=reserve(),links=page.links.filter(l=>pageIds[l.page]);
  stream(content,'/Filter/FlateDecode',await annualDeflate189(encoder.encode(page.ops.join('\n'))));
  object(pageIds[i],'<</Type/Page/Parent '+tree+' 0 R/MediaBox[0 0 595.28 841.89]/Resources<</Font<</F '+fontId+' 0 R>>/XObject<<'+[...page.images].map(n=>'/I'+n+' '+imageIds[n]+' 0 R').join('')+'>>>>/Contents '+content+' 0 R'+(links.length?'/Annots['+links.map(l=>'<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect['+l.rect.map(v=>v.toFixed(1)).join(' ')+']/Dest['+pageIds[l.page]+' 0 R/XYZ 0 '+l.y.toFixed(1)+' 0]>>').join('')+']':'')+'>>');
 }
 object(tree,'<</Type/Pages/Count '+pages.length+'/Kids['+pageIds.map(id=>id+' 0 R').join(' ')+']>>');
 const outlines=reserve(),writeOutline=(items,parent)=>{const ids=items.map(()=>reserve());items.forEach((item,i)=>{const kids=item.children?.length?writeOutline(item.children,ids[i]):null;object(ids[i],'<</Title'+annualHex189(item.title)+'/Parent '+parent+' 0 R/Dest['+pageIds[item.page]+' 0 R/XYZ 0 '+item.y.toFixed(1)+' 0]'+(i?'/Prev '+ids[i-1]+' 0 R':'')+(i<ids.length-1?'/Next '+ids[i+1]+' 0 R':'')+(kids?'/First '+kids[0]+' 0 R/Last '+kids.at(-1)+' 0 R/Count -'+kids.length:'')+'>>');});return ids;};
 const top=writeOutline(outline,outlines);object(outlines,'<</Type/Outlines/First '+top[0]+' 0 R/Last '+top.at(-1)+' 0 R/Count '+top.length+'>>');
 object(catalog,'<</Type/Catalog/Pages '+tree+' 0 R/Outlines '+outlines+' 0 R/PageMode/UseOutlines/Lang(zh-Hant-TW)>>');
 object(info,'<</Title'+annualHex189(title)+'>>');
 const xref=size;push('xref\n0 '+(count+1)+'\n0000000000 65535 f \n');for(let i=1;i<=count;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<</Size '+(count+1)+'/Root '+catalog+' 0 R/Info '+info+' 0 R>>\nstartxref\n'+xref+'\n%%EOF');
 return new Blob(parts,{type:'application/pdf'});
}

/* ---------- 3. 排版 ---------- */
// photos：key → {data,width,height}（已縮小的 JPEG），讀不到的為 null。
// glyphImage(char)：字型沒有的字（例如表情符號）改用小圖顯示。
async function annualBuild189(data,{font,photos=new Map(),company='擎正科技',maker='',madeAt='',glyphImage=null}){
 const W=595.28,H=841.89,M=42,RIGHT=W-M,BOTTOM=52,TEXT=M+76,green='0.137 0.306 0.235',ink='0.13 0.15 0.14',gray='0.42 0.46 0.44',pale='0.925 0.949 0.933',line='0.82 0.86 0.84';
 const used=new Map(),images=[],imageIndex=new Map(),widths=new Map();let pages=[],page,y,running='';
 // 字型沒有的字先轉成小圖。
 const missing=new Map(),clean=value=>String(value??'').replace(/\r\n?/g,'\n').replace(/\t/g,' ').replace(/[\u0000-\u0009\u000b-\u001f\u200b-\u200f\ufe0e\ufe0f\u2028\u2029]/g,'');
 const scan=text=>{for(const ch of clean(text))if(ch!=='\n'&&!font.cmap.has(ch.codePointAt(0)))missing.set(ch,null);};
 const walk=value=>{if(typeof value==='string')scan(value);else if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')Object.values(value).forEach(walk);};
 walk([data.records,data.logs,data.texts,data.cases,company,maker]);
 for(const ch of missing.keys()){const image=glyphImage?await glyphImage(ch):null;if(image){missing.set(ch,images.length);images.push(image);}}
 const charWidth=ch=>{let w=widths.get(ch);if(w===undefined){const g=font.cmap.get(ch.codePointAt(0));w=g===undefined?1000:font.width(g);widths.set(ch,w);}return w;};
 const measure=(text,size)=>{let n=0;for(const ch of text)n+=charWidth(ch);return n*size/1000;};
 const newPage=()=>{page={ops:[],images:new Set(),links:[],running};pages.push(page);y=H-M-14;};
 const draw=(text,x,at,size,{color=ink,bold=false}={})=>{
  const style=color+' rg '+(bold?color+' RG '+(size*0.032).toFixed(3)+' w 2 Tr':'0 Tr');let hex='',cursor=x,begin=x;
  const flush=()=>{if(hex)page.ops.push('BT '+style+' /F '+size+' Tf '+begin.toFixed(2)+' '+at.toFixed(2)+' Td <'+hex+'> Tj ET');hex='';};
  for(const ch of text){const code=ch.codePointAt(0),g=font.cmap.get(code)??(missing.get(ch)==null?font.cmap.get(0x25a1):undefined),w=charWidth(ch)*size/1000;
   if(g===undefined){flush();const n=missing.get(ch);page.images.add(n);page.ops.push('q '+size+' 0 0 '+size+' '+cursor.toFixed(2)+' '+(at-size*0.15).toFixed(2)+' cm /I'+n+' Do Q');cursor+=w;begin=cursor;continue;}
   if(!used.has(g))used.set(g,code);if(!hex)begin=cursor;hex+=g.toString(16).padStart(4,'0');cursor+=w;}
  flush();return cursor;
 };
 const rect=(x,at,w,h,color)=>page.ops.push(color+' rg '+x.toFixed(2)+' '+at.toFixed(2)+' '+w.toFixed(2)+' '+h.toFixed(2)+' re f');
 const rule=(x1,x2,at,color=line)=>page.ops.push(color+' RG 0.5 w '+x1.toFixed(2)+' '+at.toFixed(2)+' m '+x2.toFixed(2)+' '+at.toFixed(2)+' l S');
 // 換行：中文逐字、英數以詞為單位，太長的詞才切開；句尾標點不放行首。
 const wrap=(value,size,width)=>{
  const out=[],limit=width*1000/size-(width>100?600:0);
  for(const paragraph of clean(value).split('\n')){
   let row='',n=0;
   for(const token of paragraph.match(/[!-~]+| +|[^ -~]/gu)||[]){
    const w=[...token].reduce((sum,ch)=>sum+charWidth(ch),0);
    if(n+w<=limit||(/^[，。、；：！？）」』】％]$/.test(token)&&n+w<=limit+1000*0.6)){row+=token;n+=w;continue;}
    if(w<=limit){if(row)out.push(row.trimEnd());row=token.trimStart();n=row?w:0;continue;}
    for(const ch of token){const cw=charWidth(ch);if(n+cw>limit&&row){out.push(row);row='';n=0;}row+=ch;n+=cw;}
   }
   out.push(row.trimEnd());
  }
  while(out.length>1&&!out.at(-1))out.pop();return out;
 };
 const need=height=>{if(y-height<BOTTOM)newPage();};
 const paragraph=(value,x,size,width,options={})=>{const step=size*1.5;for(const row of wrap(value,size,width)){need(step);y-=step;draw(row,x,y+size*0.3,size,options);}};
 const here=(top=y)=>({page:pages.length-1,y:Math.min(H,top+10)});
 const table=(head,rows,cols,size=8.5,align=[])=>{
  const step=size*1.45,total=cols.reduce((a,b)=>a+b,0);
  const put=(cells,bold)=>{const lines=cells.map((c,i)=>wrap(c,size,cols[i]-8)),all=Math.max(...lines.map(l=>l.length));let k=0;if(!bold&&all<=6&&y-BOTTOM<all*step+6){newPage();put(head,true);}
   while(k<all){const room=Math.max(1,Math.floor((y-BOTTOM-8)/step)),take=Math.min(all-k,room);if(y-BOTTOM<step+8){newPage();put(head,true);continue;}
    const h=take*step+6;if(bold)rect(M,y-h,total,h,pale);let x=M;lines.forEach((l,i)=>{l.slice(k,k+take).forEach((t,r)=>draw(t,align[i]==='c'?x+(cols[i]-measure(t,size))/2:x+4,y-3-(r+1)*step+size*0.38,size,{bold,color:bold?green:ink}));x+=cols[i];});y-=h;rule(M,M+total,y);k+=take;
    if(k<all){newPage();put(head,true);}}};
  need(step*3+12);put(head,true);for(const r of rows)put(r,false);
 };
 const weekday=day=>'日一二三四五六'[new Date(day+'T00:00:00Z').getUTCDay()];
 const records=data.records,months=Array.from({length:12},(_,i)=>data.year+'-'+String(i+1).padStart(2,'0')),byMonth=new Map(months.map(m=>[m,records.filter(r=>r.at.startsWith(m))]));
 const toc=[],outline=[],failed=[];let placed=0;
 const photoRow=(list,x,width)=>{
  const columns=3,gap=8,cell=(width-gap*(columns-1))/columns,maxH=128;
  for(let i=0;i<list.length;i+=columns){
   const row=list.slice(i,i+columns).map(p=>{const image=photos.get(p.key);if(!image)return{p,w:cell,h:34};const scale=Math.min(cell/image.width,maxH/image.height,0.6);return{p,image,w:image.width*scale,h:image.height*scale};}),height=Math.max(...row.map(r=>r.h)),caption=row.some(r=>r.p.label)?11:0;
   need(height+caption+8);y-=6;
   row.forEach((r,n)=>{const left=x+n*(cell+gap);
    if(r.image){if(!imageIndex.has(r.p.key)){imageIndex.set(r.p.key,images.length);images.push(r.image);}const index=imageIndex.get(r.p.key);page.images.add(index);page.ops.push('q '+r.w.toFixed(2)+' 0 0 '+r.h.toFixed(2)+' '+left.toFixed(2)+' '+(y-r.h).toFixed(2)+' cm /I'+index+' Do Q');placed++;}
    else{rect(left,y-34,cell,34,pale);draw('照片讀取失敗',left+8,y-20,8,{color:gray});failed.push(r.p.key);}
    if(r.p.label)draw(r.p.label,left,y-r.h-9,7,{color:gray});});
   y-=height+caption+2;
  }
 };
 const record=r=>{
  const width=RIGHT-TEXT;need(r.photos.length?Math.min(330,60+13*wrap([r.title,r.body,r.note].filter(Boolean).join('\n'),9.5,width).length+(photos.get(r.photos[0].key)?128:34)):34);y-=5;
  // 左欄：類型與時間
  const kind=wrap(r.kind,8.5,64),top=y;kind.slice(0,2).forEach((t,i)=>draw(t,M+2,top-11-i*11,8.5,{bold:true,color:green}));if(r.time)draw(r.time,M+2,top-11-Math.min(kind.length,2)*11,8,{color:gray});
  const first=pages.length,span=r.end!==r.day?'（'+annualSpan189(r.day,r.end)+'）':'';
  if(r.title||span)paragraph((r.title||'')+span,TEXT,10,width,{bold:true});
  if(r.body)paragraph(r.body,TEXT,9.5,width);
  if(r.note)paragraph((r.section==='leave'?'':'備註：')+r.note,TEXT,9,width);
  if(r.weeklyNote)paragraph('每週排程備註：'+r.weeklyNote,TEXT,9,width);
  const meta=[r.people?'人員：'+r.people:'',r.by&&r.by!==r.people?'登記：'+r.by:'',r.weekly?'每週排程也有（'+r.weekly+'）'+(r.weeklyBy?'，登記：'+r.weeklyBy:''):''].filter(Boolean).join('　');
  if(meta)paragraph(meta,TEXT,8,width,{color:gray});
  if(pages.length===first)y=Math.min(y,top-14-Math.min(kind.length,2)*11-(r.time?3:-8));
  if(r.photos.length)photoRow(r.photos,TEXT,width);
  y-=5;rule(TEXT,RIGHT,y);
 };
 const chapter=(title,sub)=>{running=title;newPage();rect(M,y-30,RIGHT-M,38,green);draw(title,M+12,y-16,17,{bold:true,color:'1 1 1'});if(sub)draw(sub,RIGHT-12-measure(sub,9),y-14,9,{color:'1 1 1'});const spot=here(y+8);y-=40;return spot;};
 const body=()=>{
  for(const month of months){
   const list=byMonth.get(month);if(!list.length)continue;
   const number=Number(month.slice(5)),photosCount=list.reduce((n,r)=>n+r.photos.length,0),entry={title:number+' 月',children:[],count:list.length,...chapter(data.year+' 年 '+number+' 月','共 '+list.length+' 筆、照片 '+photosCount+' 張')};
   for(const[section,label]of Object.entries(annualSections189)){
    const items=list.filter(r=>r.section===section);if(!items.length)continue;
    need(90);y-=20;draw(label,M,y,13,{bold:true,color:green});draw(items.length+' 筆',M+measure(label,13)+8,y,8.5,{color:gray});entry.children.push({title:label,count:items.length,...here(y+8)});y-=6;rule(M,RIGHT,y,green);
    let day='';for(const r of items){if(r.at!==day){day=r.at;need(r.photos.length?230:62);y-=8;rect(M,y-15,RIGHT-M,16,pale);draw(annualShort189(day)+'（'+weekday(day)+'）',M+6,y-11,9.5,{bold:true});y-=16;}record(r);}
   }
   toc.push(entry);outline.push(entry);
  }
  const logHead=['日期時間','人員','動作','位置與內容'],logCols=[72,58,96,RIGHT-M-226],logRow=l=>[l.day+(l.time?' '+l.time:''),l.actor,l.action,[l.location,l.detail].filter(Boolean).join('｜')];
  const appendix=(title,sub,paint)=>{const entry={title,count:null,children:[],...chapter(title,sub)};paint();toc.push(entry);outline.push(entry);};
  if(data.cases.length)appendix('附錄：案件一覽',data.cases.length+' 案',()=>{paragraph('這裡是製作這份紀錄當天的案件狀態。',M,8.5,RIGHT-M,{color:gray});y-=6;table(['案件','批次','套數','廠商','預計完成日','實際結案日','狀態'],data.cases,[150,52,38,80,68,68,RIGHT-M-456]);});
  if(data.texts.length)appendix('附錄：排程文字紀錄',data.texts.length+' 筆',()=>table(logHead,data.texts.map(logRow),logCols,8));
  if(data.unplaced.length)appendix('附錄：其他照片',data.unplaced.length+' 張',()=>{paragraph('這些照片仍在網站上，但找不到對應的紀錄，依上傳日期排列。',M,8.5,RIGHT-M,{color:gray});for(let i=0;i<data.unplaced.length;i+=3)photoRow(data.unplaced.slice(i,i+3).map(p=>({key:p.key,label:[p.day,p.actor].filter(Boolean).join(' ')})),M,RIGHT-M);});
  if(data.logs.length)appendix('附錄：操作紀錄',data.logs.length+' 筆',()=>table(logHead,data.logs.map(logRow),logCols,8));
 };
 const front=offset=>{
  running='年度總覽';newPage();y-=26;draw(company,M,y,13,{color:gray});y-=34;draw(data.year+' 年度紀錄',M,y,28,{bold:true,color:green});y-=22;
  const totalPhotos=records.reduce((n,r)=>n+r.photos.length,0);draw(data.from.replaceAll('-','/')+' ～ '+data.to.replaceAll('-','/')+'　共 '+records.length+' 筆紀錄、'+totalPhotos+' 張照片',M,y,10);y-=15;draw([madeAt?'製作時間 '+madeAt:'',maker?'製作人 '+maker:''].filter(Boolean).join('　'),M,y,8.5,{color:gray});y-=10;rule(M,RIGHT,y,green);
  const heading=text=>{need(70);y-=26;draw(text,M,y,14,{bold:true,color:green});const spot=here(y+8);y-=8;return spot;};
  const spots=[{title:'年度總覽',page:pages.length-1,y:H}];
  heading('每月筆數');
  const keys=Object.keys(annualSections189),short={schedule:'排程回報',leave:'請假',meeting:'週會',warehouse:'庫房',plating:'電鍍',wire:'線材',pcb:'PCB',qc:'品檢',cases:'結案'},first=40,last=36,each=(RIGHT-M-first-last)/keys.length,counted=(list,name)=>[name,...keys.map(k=>String(list.filter(r=>r.section===k).length||'－')),String(list.reduce((n,r)=>n+r.photos.length,0)||'－')];
  table(['月份',...keys.map(k=>short[k]),'照片'],[...months.map(m=>counted(byMonth.get(m),Number(m.slice(5))+' 月')),counted(records,'合計')],[first,...keys.map(()=>each),last],8,Array(keys.length+2).fill('c'));
  const tally=(list,pick)=>{const counts=new Map();for(const r of list){const name=String(pick(r)||'').trim();if(name)counts.set(name,(counts.get(name)||0)+1);}return[...counts].sort((a,b)=>b[1]-a[1]);},show=(list,max)=>list.slice(0,max).map(([name,n])=>name+(n>1?'（'+n+'）':'')).join('、')+(list.length>max?'，另有 '+(list.length-max)+' 項':'');
  spots.push({title:'每月重點',...heading('每月重點')});
  for(const month of months){
   const list=byMonth.get(month);if(!list.length)continue;need(60);y-=6;draw(Number(month.slice(5))+' 月',M,y-11,11,{bold:true});
   const rows=[['案子',tally(list,r=>r.project),20],['排程工作',tally(list.filter(r=>/排程$/.test(r.kind)),r=>r.title),12],['結案',tally(list.filter(r=>r.section==='cases'),r=>r.title),20]];let any=false;
   for(const[label,items,max]of rows)if(items.length){any=true;const width=RIGHT-M-106;const lines=wrap(show(items,max),9,width);lines.forEach((t,i)=>{need(14);y-=13.5;if(!i)draw(label,M+48,y+2.5,9,{color:gray});draw(t,M+106,y+2.5,9);});}
   if(!any){y-=13.5;draw('共 '+list.length+' 筆紀錄',M+48,y+2.5,9,{color:gray});}
   y-=4;rule(M,RIGHT,y);
  }
  if(!records.length){y-=20;draw('這一年沒有紀錄。',M,y,10,{color:gray});}
  y-=4;paragraph('說明：案子名稱來自庫房、電鍍、線材、PCB、品檢與結案紀錄，括號是筆數；排程沒有連到案子，所以依工作項目另外統計。已永久刪除的資料與照片不會出現。'+(data.pcbHidden?'PCB 管理目前是施工中，你的帳號不能看，所以沒有列入。':'')+(data.merged?'每日與每週排程完全相同的 '+data.merged+' 筆只列一次，並註明「每週排程也有」。':'')+(failed.length?'有 '+new Set(failed).size+' 張照片讀取失敗，已在該筆標示。':''),M,8,RIGHT-M,{color:gray});
  running='目錄';newPage();draw('目錄',M,y-6,18,{bold:true,color:green});spots.push({title:'目錄',page:pages.length-1,y:H});y-=18;draw('點一下就會跳到那一頁',M,y-4,8,{color:gray});y-=12;
  const row=(item,indent,size,bold)=>{need(size*1.9);y-=size*1.9;const label=item.title+(item.count!=null?'　'+item.count+' 筆':''),no=String(item.page+offset+1);draw(label,M+indent,y+4,size,{bold,color:bold?green:ink});draw(no,RIGHT-measure(no,size),y+4,size,{bold,color:bold?green:ink});rule(M+indent,RIGHT,y);page.links.push({rect:[M,y,RIGHT,y+size*1.7],page:item.page+offset,y:item.y});};
  for(const item of toc){row(item,0,11,true);for(const child of item.children)row(child,18,9,false);}
  return spots;
 };
 body();const bodyPages=pages;pages=[];front(0);const offset=pages.length;pages=[];const spots=front(offset);
 const shift=item=>({...item,page:item.page+offset,children:item.children?.map(shift)});
 pages=[...pages,...bodyPages];
 pages.forEach((p,i)=>{page=p;rule(M,RIGHT,38);draw(company+' '+data.year+' 年度紀錄　'+p.running,M,26,7.5,{color:gray});const no=(i+1)+' / '+pages.length;draw(no,RIGHT-measure(no,7.5),26,7.5,{color:gray});});
 const blob=await annualWrite189({pages,outline:[...spots,...outline.map(shift)],images,font,used,title:company+' '+data.year+' 年度紀錄'});
 return{blob,pages:pages.length,photos:placed,failed:[...new Set(failed)],missing:[...missing.keys()]};
}

/* ---------- 4. 後台畫面 ---------- */
if(typeof document!=='undefined'&&typeof renderAdmin==='function'){
 let busy=false,ready=null;// 產生中或剛產生好的檔案，後台重新整理畫面後仍看得到
 let message='';
 const allowed=()=>currentUser?.role==='supervisor'&&canDo('admin.export');
 const thisYear=()=>Number(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'}).slice(0,4));
 const canvasJpeg=(canvas,quality)=>new Promise((resolve,reject)=>canvas.toBlob(async blob=>blob?resolve({data:blob,width:canvas.width,height:canvas.height}):reject(Error('照片轉換失敗')),'image/jpeg',quality));
 async function shrink(blob){
  const bitmap=await createImageBitmap(blob),scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();const out=await canvasJpeg(canvas,.72);canvas.width=canvas.height=0;return out;
 }
 async function glyph(ch){const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,64,64);c.fillStyle='#212624';c.font='52px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(ch,32,35);return canvasJpeg(canvas,.85);}
 async function readPhoto(key){for(let attempt=0;;attempt++)try{const r=await apiFetch('/api/backup-photos?key='+encodeURIComponent(key));if(r.status===404)return null;if(!r.ok)throw Error('照片讀取失敗');return await shrink(await r.blob());}catch(e){if(attempt)return null;await new Promise(done=>setTimeout(done,600));}}
 async function loadFont(){const r=await fetch(annualFontUrl189);if(!r.ok)throw Error('中文字型載入失敗，請重新整理後再試');return annualFont189(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}
 function paint(){const box=document.querySelector('.annual-report189');if(!box)return;box.querySelector('[data-annual-status189]').textContent=message;box.querySelector('button').disabled=busy;box.querySelector('select').disabled=busy;box.querySelector('button').textContent=busy?'製作中…':'製作年度紀錄 PDF';const link=box.querySelector('a');link.hidden=!ready;if(ready){link.href=ready.url;link.download=ready.name;link.textContent='下載 '+ready.name;}}
 const say=text=>{message=text;paint();};
 async function make(year){
  if(busy||!allowed())return;busy=true;if(ready)URL.revokeObjectURL(ready.url);ready=null;const leave=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',leave);
  try{
   if(typeof CompressionStream==='undefined'||typeof DecompressionStream==='undefined')throw Error('這個瀏覽器版本太舊，請更新後再試，或改用電腦的 Chrome');
   say('正在讀取資料…');const response=await apiFetch('/api/backup-state'),backup=await response.json();if(!response.ok)throw Error(backup.error||'資料讀取失敗');
   const list=await collectPhotoPages('/api/backup-photos?list=1'),data=annualCollect189(backup,list,year);
   if(!data.records.length&&!data.logs.length){say(year+' 年沒有紀錄，沒有製作檔案。');return;}
   const keys=[...new Set([...data.records.flatMap(r=>r.photos.map(p=>p.key)),...data.unplaced.map(p=>p.key)])],photos=new Map();let next=0,done=0;
   if(keys.length)say('正在整理照片 0 / '+keys.length);
   await Promise.all(Array.from({length:4},async()=>{while(next<keys.length){const key=keys[next++];photos.set(key,await readPhoto(key));done++;say('正在整理照片 '+done+' / '+keys.length);}}));
   say('正在排版…');const font=await loadFont(),now=new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
   const result=await annualBuild189(data,{font,photos,maker:currentUser.name,madeAt:now,glyphImage:glyph}),name='擎正_'+year+'年度紀錄.pdf';
   ready={url:URL.createObjectURL(result.blob),name};const size=result.blob.size/1048576;
   say('完成：'+result.pages+' 頁、照片 '+result.photos+' 張、'+(size<0.1?'不到 0.1':size.toFixed(1))+' MB。'+(result.failed.length?'有 '+result.failed.length+' 張照片讀取失敗，已在 PDF 內標示。':''));
   document.querySelector('.annual-report189 a')?.click();
  }catch(e){say('製作失敗：'+(e.message||'請重試'));}finally{busy=false;window.removeEventListener('beforeunload',leave);paint();}
 }
 const before=renderAdmin;renderAdmin=function(){
  before();if(!allowed()||document.querySelector('.annual-report189'))return;const backup=document.querySelector('[data-section-key="backup"]');if(!backup)return;
  const panel=document.createElement('section'),year=thisYear();panel.className='admin-card annual-report189';
  panel.innerHTML='<h2>年度紀錄 PDF</h2><p class="muted">把整年的排程、回報、請假、週會、庫房、電鍍、線材、PCB、品檢與照片整理成一份 PDF。只有主管看得到。照片多時要等幾分鐘，建議用電腦製作，過程中請不要關閉網頁。</p><div class="form-grid"><label class="field">年度<select name="annualYear">'+Array.from({length:Math.max(2,year-2024)},(_,i)=>year-i).map(y=>'<option value="'+y+'">'+y+' 年</option>').join('')+'</select></label></div><div class="admin-actions"><button type="button" class="primary">製作年度紀錄 PDF</button><a class="admin-back-button" hidden></a></div><p class="muted" role="status" data-annual-status189></p>';
  const first=backup.querySelector('.records-export-panel');if(first)first.before(panel);else backup.append(panel);
  // 一月通常是要做去年的紀錄
  const month=Number(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Taipei'}).slice(5,7));panel.querySelector('select').value=String(month===1?year-1:year);
  panel.querySelector('button').onclick=()=>make(Number(panel.querySelector('select').value));paint();
 };
}
if(typeof module!=='undefined')module.exports={annualCollect189,annualFont189,annualBuild189,annualPcb189};
