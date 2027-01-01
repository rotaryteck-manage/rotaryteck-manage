'use strict';
// 年度紀錄 PDF。資料沿用主管的完整備份（/api/backup-state）與照片清單（/api/backup-photos），
// 全部在瀏覽器內整理，不寫入任何資料。順序：整理資料 → 排版 → 寫成 PDF。
const annualSections189={leave:'請假',warehouse:'庫房收領料',wire:'線材管理',summary:'工作回報－重點',schedule:'工作排程',meeting:'週會－重點',plating:'電鍍管理',pcb:'PCB 管理',qc:'品檢報告',cases:'案件結案',report:'工作回報－留言與照片',meetingFull:'週會－全文'};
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
// 週會筆記沒有標題欄位：取第一行，遇到句號或冒號就停，最多 20 字，有省略就加「…」。
function annualHeadline189(text){const full=String(text||'').trim(),line=full.split(/\r?\n/)[0].trim(),cut=line.split(/[。！？；：]|:(?!\d)/)[0].trim()||line,chars=[...cut],head=chars.slice(0,20).join('');return head+(chars.length>20||(cut===line&&line!==full)?'…':'');}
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
 for(const e of entries.filter(e=>e.kind==='daily'||e.kind==='weekly'))add('schedule',e.day,{kind:e.kind==='daily'?'每日排程':'每週排程',end:e.end_day,title:e.title.trim(),body:join(annualList189(e.category)),note:e.note,people:people(e),by:e.author_name});
 for(const n of rows('schedule_weekly_notes'))if(String(n.body||'').trim())add('schedule',n.week_start,{kind:'每週備註',body:n.body,by:n.author_name});
 for(const r of rows('schedule_reports')){
  add('report',r.day,{kind:'工作回報',time:annualStamp189(r.created_at).time,title:String(r.work_title||'').trim(),content:join(annualList189(r.work_content)),body:r.body,people:r.author_name,photos:[...(r.photo_key?[{key:r.photo_key}]:[]),...(extraReports.get(r.id)||[])],});
 }
 for(const l of rows('schedule_leave72')){const hours=Number(l.work_minutes)>0?'（共 '+Math.round(l.work_minutes/6)/10+' 小時）':'';
  add('leave',l.start_at.slice(0,10),{kind:'請假',end:l.end_at.slice(0,10),title:join(annualList189(l.people)),body:[l.reason,l.reason_note].filter(Boolean).join('：'),note:hours,by:l.author_name,start:l.start_at,finish:l.end_at,names:annualList189(l.people),reason:l.reason,reasonNote:l.reason_note||'',minutes:Number(l.work_minutes)||0});}
 for(const m of rows('meetings117'))if(!m.deleted_at)add('meeting',m.day,{kind:'週會',time:m.time,title:m.place,people:join(annualList189(m.attendees)),by:m.author_name,
  notes:annualParse189(m.notes,[]).map(n=>({content:String(n.content||'').trim(),suggestion:String(n.suggestion||'').trim()}))});
 // 庫房
 const root=[...available.keys()].find(k=>/^images\/[^/]+\//.test(k))?.match(/^images\/[^/]+\//)[0]||'images/-/';
 const projects=[...(state.projects||[]).map(p=>({p,gone:''})),...(state.deletedProjects||[]).map(x=>({p:x.project,gone:'（已刪除的專案）'}))];
 const projectById=new Map(projects.map(x=>[encodeURIComponent(x.p.id),x]));
 for(const{p,gone}of projects)for(const log of p.materialLogs||[]){
  const{day,time}=annualStamp189(log.time,true),groups=new Map();
  for(const[bucket,fallback]of [['received','收料'],['issued','領料']])for(const item of log[bucket]||[]){const kind=bucket==='issued'&&item.category||fallback;if(!groups.has(kind))groups.set(kind,[]);groups.get(kind).push(item);}
  for(const[kind,items]of groups)add('warehouse',day,{kind,time,title:p.name+gone,body:items.map(i=>i.name+(i.spec?'（'+i.spec+'）':'')+' × '+i.qty).join('、'),people:log.actor,project:p.name+gone,items:items.map(i=>({name:i.name+(i.spec?'（'+i.spec+'）':''),qty:i.qty})),
   photos:items.filter(i=>i.photo?.id).map(i=>({key:root+'receipts/'+encodeURIComponent(i.photo.projectId||p.id)+'/'+i.photo.id,label:'料件照片'}))});
  if(log.correction){const part=[...(p.parts||[]),...(p.archivedParts||[]).map(x=>x.part)].find(x=>x.id===log.correction.partId),delta=Number(log.correction.delta)||0;add('warehouse',day,{kind:'數量更正',time,title:p.name+gone,body:(part?.name||'零件')+'：'+(delta>0?'+':'')+delta,people:log.actor,project:p.name+gone,items:[{name:part?.name||'零件',qty:delta}]});}
 }
 for(const e of entries.filter(e=>e.kind==='material'))add('warehouse',e.day,{kind:e.category||'料件',time:annualStamp189(e.created_at).time,title:e.project_name,body:e.title+' × '+e.quantity,note:e.note,people:e.author_name,project:e.project_name,items:[{name:e.title,qty:e.quantity}],
  photos:[{key:e.receipt_photo_key,label:'收據照片'},{key:e.item_photo_key,label:'料件照片'},...(extraMaterial.get(e.id)||[])]});
 // 只有上傳、沒有連到某筆收領料的照片，依「專案＋上傳日期＋人員」收成一筆。
 const loose=new Map(),gather=(section,group,record,photo)=>{const key=JSON.stringify([section,...group]);if(!loose.has(key))loose.set(key,{section,record,photos:[]});loose.get(key).photos.push(photo);};
 for(const photo of available.values()){
  const receipt=photo.key.match(/^images\/[^/]+\/receipts\/([^/]+)\//);if(!receipt||owned.has(photo.key))continue;
  const found=projectById.get(receipt[1]),{day,time}=annualStamp189(photo.created);if(!found)continue;
  gather('warehouse',[receipt[1],day,photo.actor],{day,kind:'收據照片',time,title:found.p.name+found.gone,people:photo.actor,project:found.p.name+found.gone},{key:photo.key});
 }
 // 電鍍
 const platingPhotos=new Map();for(const photo of available.values()){const m=photo.key.match(/^images\/[^/]+\/plating\/([^/]+\/[^/]+)\//);if(m){if(!platingPhotos.has(m[1]))platingPhotos.set(m[1],[]);platingPhotos.get(m[1]).push({key:photo.key});}}
 const inspection={passed:'品檢通過',abnormal:'品檢異常',pending:'尚未品檢'};
 for(const p of state.platingProjects||[])for(const s of p.shipments||[]){
  const title=p.name+(p.archived?'（已刪除的專案）':'')+'　第 '+s.number+' 次送鍍',groups=(s.groups||[]).map(g=>g.sets+' 組：'+(g.rings||[]).map(r=>r.name+' × '+r.qty).join('、')).join('\n');
  const detail=['廠商：'+s.vendor,'寄出 '+s.sent,s.returned?'回貨 '+s.returned:'尚未回貨',s.returned?inspection[s.inspection]:'',s.welderName?'焊接：'+s.welderName:''].filter(Boolean).join('｜');
  add('plating',s.sent,{kind:'送鍍',title,body:detail+'\n'+groups,note:s.note,people:s.welderName||'',project:p.name,shipment:{...s,groups},photos:platingPhotos.get(encodeURIComponent(p.id)+'/'+encodeURIComponent(s.id))||[]});
  if(s.returned&&s.returned.slice(0,7)!==s.sent.slice(0,7))add('plating',s.returned,{kind:'回貨',title,body:detail,note:s.note,people:s.welderName||'',project:p.name,shipment:{...s,groups}});
 }
 // 線材
 const types=new Map((state.wireTypes||[]).map(t=>[t.id,t])),reels=new Map(),ordinal=new Map();
 for(const r of state.wireReels||[]){const n=(ordinal.get(r.wireId)||0)+1;ordinal.set(r.wireId,n);reels.set(r.id,(types.get(r.wireId)?.name||'線材')+'　第 '+n+' 捆｜'+r.color);}
 const reelById=new Map((state.wireReels||[]).map(r=>[r.id,r])),batches=new Map();
 for(const c of state.wireCuts||[]){const key=c.batchId||c.id;if(!batches.has(key))batches.set(key,{first:c,lines:[],cuts:[],photos:[]});const b=batches.get(key);b.lines.push((reels.get(c.reelId)||'線材')+'：'+c.length+' cm × '+c.quantity+' 條');const reel=reelById.get(c.reelId);b.cuts.push({type:types.get(reel?.wireId)?.name||'線材',color:reel?.color||'',length:c.length,quantity:c.quantity});if(c.photoId)b.photos.push({key:'wire-photos/'+c.photoId});}
 for(const{first,lines,cuts,photos}of batches.values()){const{day,time}=annualStamp189(first.time);add('wire',day,{kind:'裁線',time,title:first.projectName||'未填案名',body:lines.join('\n'),people:first.actor,project:first.projectName||'',cuts,photos});}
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
 records.sort((a,b)=>a.at.localeCompare(b.at)||a.time.localeCompare(b.time));
 // 附錄
 const inYear=value=>{const{day}=annualStamp189(value);return day>=from&&day<=to;};
 const logs=(state.logs||[]).filter(l=>inYear(l.time)).sort((a,b)=>a.time.localeCompare(b.time)).map(l=>({...annualStamp189(l.time),actor:l.actor||'未記錄人員',action:l.action,location:l.location||'',detail:l.detail}));
 const texts=rows('schedule_text71').filter(t=>t.day>=from&&t.day<=to).sort((a,b)=>a.day.localeCompare(b.day)||a.created_at.localeCompare(b.created_at)).map(t=>({day:t.day,time:'',actor:t.actor,action:t.kind==='weekly'?'每週排程':'每日排程',location:'',detail:t.body}));
 const cases=(state.cases||[]).map(c=>[c.name,c.batch?'第 '+c.batch+' 批':'',String(c.quantity||1),c.vendor||'',c.closedDate||'',c.actualClosedDate||'',c.status]);
 const unplaced=[...available.values()].filter(p=>!owned.has(p.key)&&inYear(p.created)&&/^(schedule\/|schedule-material\/|wire-photos\/|pcb171\/|images\/[^/]+\/(receipts|plating|wire)\/)/.test(p.key)).sort((a,b)=>a.created.localeCompare(b.created)).map(p=>({...annualStamp189(p.created),actor:p.actor,name:p.name,key:p.key}));
 return{year,from,to,records,logs,texts,cases,unplaced,pcbHidden:!tables.pcb_projects171};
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
 const W=595.28,H=841.89,M=42,RIGHT=W-M,BOTTOM=52,green='0.137 0.306 0.235',ink='0.13 0.15 0.14',gray='0.42 0.46 0.44',pale='0.925 0.949 0.933',line='0.82 0.86 0.84';
 const used=new Map(),spots=new Map(),fulls=[],images=[],imageIndex=new Map(),widths=new Map();let pages=[],page,y,running='';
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
    if(n+w<=limit||(/^[，。、；：！？）」』】％]$/.test(token)&&n+w<=limit+1000)){row+=token;n+=w;continue;}
    const tail=/^[，。、；：！？）」』】％]$/.test(token)&&row.match(/[^，。、；：！？）」』】％][，。、；：！？）」』】％]*$/u);
    if(tail&&tail.index){out.push(row.slice(0,tail.index).trimEnd());row=tail[0]+token;n=[...row].reduce((sum,ch)=>sum+charWidth(ch),0);continue;}
    if(w<=limit){if(row)out.push(row.trimEnd());row=token.trimStart();n=row?w:0;continue;}
    for(const ch of token){const cw=charWidth(ch);if(n+cw>limit&&row){out.push(row);row='';n=0;}row+=ch;n+=cw;}
   }
   out.push(row.trimEnd());
  }
  while(out.length>1&&!out.at(-1))out.pop();return out;
 };
 // 原文有換行就是一段；段與段之間多留一點空，才看得出來不是自動折行。原文沒換行就維持一整段。
 const split=(value,size,width)=>clean(value).split('\n').reduce((out,text)=>{if(!text.trim()){if(out.length)out.gap=7;return out;}wrap(text.trimEnd(),size,width).forEach((row,i)=>out.push({text:row,gap:!i&&out.length?out.gap||3.5:0}));out.gap=0;return out;},[]);
 const need=height=>{if(y-height<BOTTOM)newPage();};
 const paragraph=(value,x,size,width,options={})=>{const step=size*1.5;for(const row of wrap(value,size,width)){need(step);y-=step;draw(row,x,y+size*0.3,size,options);}};
 const here=(top=y)=>({page:pages.length-1,y:Math.min(H,top+10)});
 // 備註放在該列下面、用整頁寬度：左邊日期、右邊內容，一天一段。超過兩行只放前兩行，全文在附錄，點「看全文」跳過去。
 const noteBlock=(notes,size,total,next)=>{
  const step=size*1.45,soft='0.30 0.36 0.33',left=M+14,column=Math.max(...notes.map(n=>measure(n.label,size)))+8,narrow=column<=112,x=left+(narrow?column:0),width=M+total-10-x;
  notes.forEach((n,i)=>{
   const lines=split(n.text,size,width),long=lines.length>2,shown=lines.slice(0,2),tall=(narrow?0:step)+shown.reduce((h,l)=>h+step+l.gap,0)+(i?4:0);
   if(y-tall<BOTTOM)next();if(i)y-=4;
   if(!narrow){y-=step;draw(n.label,left,y+size*0.3,size,{color:green,bold:true});}
   const button='看全文',w=measure(button,size)+12;let top=y;
   shown.forEach((l,k)=>{y-=step+l.gap;if(!k&&narrow)draw(n.label,left,y+size*0.3,size,{color:green,bold:true});
    if(!long||!k)return void draw(l.text,x,y+size*0.3,size,{color:soft});
    let text=l.text;while(text&&measure(text+'…',size)>width-w-6)text=[...text].slice(0,-1).join('');
    const end=draw(text.replace(/[，。、；：]$/u,'')+'…',x,y+size*0.3,size,{color:soft})+6;rect(end,y-1,w,step,pale);draw(button,end+6,y+size*0.3,size,{color:green,bold:true});
    const full={...n,section:running},from={};spots.set(from,here(top));full.from=from;fulls.push(full);page.links.push({rect:[end-4,y-5,end+w+4,y+step+3],ref:full});});
  });
  y-=5;rule(M,M+total,y);
 };
 const table=(head,rows,cols,size=8.5,align=[],refs=[])=>{
  const step=size*1.45,total=cols.reduce((a,b)=>a+b,0);
  const put=(cells,bold,ref)=>{const lines=cells.map((c,i)=>wrap(c,size,cols[i]-8)),all=Math.max(...lines.map(l=>l.length));let k=0;if(!bold&&all<=6&&y-BOTTOM<all*step+6+(cells.notes?.length?step*2+6:0)){newPage();put(head,true);}
   while(k<all){const room=Math.max(1,Math.floor((y-BOTTOM-8)/step)),take=Math.min(all-k,room);if(y-BOTTOM<step+8){newPage();put(head,true);continue;}
    const h=take*step+6;if(bold)rect(M,y-h,total,h,pale);let x=M;lines.forEach((l,i)=>{l.slice(k,k+take).forEach((t,r)=>draw(t,align[i]==='c'?x+(cols[i]-measure(t,size))/2:x+4,y-3-(r+1)*step+size*0.38,size,{bold:bold||ref&&!i,color:bold||ref&&!i?green:ink}));x+=cols[i];});if(ref)page.links.push({rect:[M,y-h,M+cols[0],y],ref});y-=h;k+=take;if(k<all||!cells.notes?.length)rule(M,M+total,y);
    if(k<all){newPage();put(head,true);}}
   if(cells.notes?.length)noteBlock(cells.notes,size,total,()=>{newPage();put(head,true);});};
  need(step*3+12);put(head,true);rows.forEach((r,i)=>put(r,false,refs[i]));
 };
 const weekday=day=>'日一二三四五六'[new Date(day+'T00:00:00Z').getUTCDay()];
 const records=data.records,months=Array.from({length:12},(_,i)=>data.year+'-'+String(i+1).padStart(2,'0'));
 const source=section=>({summary:'report',meetingFull:'meeting'})[section]||section,toc=new Map(),extras=[],outline=[],failed=[];let placed=0;
 const number=month=>Number(month.slice(5)),short=annualShort189,unique=list=>[...new Set(list.filter(Boolean))],sum=(list,pick)=>list.reduce((n,x)=>n+(Number(pick(x))||0),0);
 const group=(list,pick)=>{const map=new Map();for(const x of list){const key=pick(x);if(!map.has(key))map.set(key,[]);map.get(key).push(x);}return map;};
 const hours=minutes=>minutes?Math.round(minutes/6)/10+' 小時':'未記錄';
 const oneLine=(text,size,width)=>{if(measure(text,size)<=width)return text;let out='';for(const ch of text){if(measure(out+ch+'…',size)>width)break;out+=ch;}return out+'…';};
 const photoRow=(list,x,width,columns=5,maxH=84)=>{
  const gap=6,cell=(width-gap*(columns-1))/columns;
  for(let i=0;i<list.length;i+=columns){
   const row=list.slice(i,i+columns).map(p=>{const image=photos.get(p.key);if(!image)return{p,w:cell,h:30};const scale=Math.min(cell/image.width,maxH/image.height,0.6);return{p,image,w:image.width*scale,h:image.height*scale};}),height=Math.max(...row.map(r=>r.h)),caption=row.some(r=>r.p.label)?10:0;
   need(height+caption+8);y-=5;
   row.forEach((r,n)=>{const left=x+n*(cell+gap);
    if(r.image){if(!imageIndex.has(r.p.key)){imageIndex.set(r.p.key,images.length);images.push(r.image);}const index=imageIndex.get(r.p.key);page.images.add(index);page.ops.push('q '+r.w.toFixed(2)+' 0 0 '+r.h.toFixed(2)+' '+left.toFixed(2)+' '+(y-r.h).toFixed(2)+' cm /I'+index+' Do Q');placed++;}
    else{rect(left,y-30,cell,30,pale);draw('照片讀取失敗',left+6,y-18,7,{color:gray});failed.push(r.p.key);}
    if(r.p.label)draw(oneLine(r.p.label,6.5,cell),left,y-r.h-8,6.5,{color:gray});});
   y-=height+caption+1;
  }
 };
 const pack=(items,width)=>items.reduce((rows,item)=>{const next=rows.length?rows.at(-1)+'　'+item:item;if(rows.length&&measure(next,8.5)<=width)rows[rows.length-1]=next;else rows.push(item);return rows;},[]).join('\n');
 // 內容一樣的備註只寫一次，日期併在一起。
 const noted=(row,notes)=>Object.assign(row,{notes:notes.filter(n=>String(n.text||'').trim())}),daily=(list,about)=>[...group(list.filter(r=>r.note),r=>r.note)].map(([text,same])=>({label:days(same),text,about}));
 const gallery=(list,label)=>{const all=list.flatMap(r=>r.photos.map(p=>({key:p.key,label:label(r,p)})));if(!all.length)return;need(110);y-=14;draw('照片 '+all.length+' 張',M,y,8.5,{color:gray});y-=1;photoRow(all,M,RIGHT-M);};
 const chapter=(title,sub)=>{running=title;newPage();rect(M,y-30,RIGHT-M,38,green);draw(title,M+12,y-16,17,{bold:true,color:'1 1 1'});if(sub)draw(sub,RIGHT-12-measure(sub,9),y-14,9,{color:'1 1 1'});const spot=here(y+8);y-=34;return spot;};
 const note=text=>{y-=4;paragraph(text,M,8.5,RIGHT-M,{color:gray});};
 const fill=cols=>{const rest=RIGHT-M-cols.reduce((a,b)=>a+(b||0),0);return cols.map(c=>c||rest);};
 const days=list=>{const runs=[];for(const r of [...list].sort((a,b)=>a.day.localeCompare(b.day))){const last=runs.at(-1);if(last&&last.single&&r.day===r.end&&Date.parse(r.day)-Date.parse(last.end)<=864e5){last.end=r.day;continue;}if(!last||last.day!==r.day||last.end!==r.end)runs.push({day:r.day,end:r.end,single:r.day===r.end});}return runs.map(x=>annualSpan189(x.day,x.end)).join('、');};
 // 每個月的表格；回傳前已經畫好月份標題。
 const paint={
  leave(list,month){
   const rows=list.flatMap(r=>(r.names.length?r.names:['']).map(name=>noted([name,short(r.day)+' '+r.start.slice(11)+'～'+(r.end===r.day?'':short(r.end)+' ')+r.finish.slice(11),r.reason,r.at.startsWith(month)?hours(r.minutes):'已算在 '+Number(r.at.slice(5,7))+' 月',r.by],[{label:'說明',text:r.at.startsWith(month)?r.reasonNote:'',about:short(r.day)+'　'+name+'　'+r.reason}])));
   table(['人員','日期時間','假別','時數','登記'],rows,fill([80,150,0,84,70]));
  },
  warehouse(list){
   const groups=group(list.filter(r=>r.items).flatMap(r=>r.items.map(i=>({...i,r}))),x=>x.r.project||'未填案名'),rows=[];
   for(const[project,items]of groups)[...group(items,x=>x.name)].forEach(([name,same],n)=>{
    const of=test=>same.filter(x=>test(x.r.kind)),received=of(k=>k==='收料'),issued=of(k=>k==='領料'),other=group(of(k=>k!=='收料'&&k!=='領料'),x=>x.r.kind);
    const who=(label,list)=>list.length?label+' '+unique(list.map(x=>short(x.r.day)+' '+x.r.people)).join('、'):'';
    rows.push(noted([n?'':project,name,received.length?String(sum(received,x=>x.qty)):'',issued.length?String(sum(issued,x=>x.qty)):'',[...other].map(([kind,l])=>kind+' '+sum(l,x=>x.qty)).join('\n'),[who('收',received),who('領',issued),...[...other].map(([kind,l])=>who(kind,l))].filter(Boolean).join('\n')],daily(unique(same.map(x=>x.r)),project+'　'+name)));
   });
   if(rows.length)table(['案名','零件','收','領','其他','日期與人員'],rows,fill([100,118,38,38,56,0]),8.5,['','','c','c','','']);
   gallery(list,(r,p)=>short(r.day)+' '+(p.label||r.kind).replace('照片','')+' '+r.project);
  },
  wire(list){
   const cuts=list.filter(r=>r.cuts);
   if(cuts.length)table(['線材','顏色與條數','裁線次數','總條數','總長度','用在哪些案子'],[...group(cuts.flatMap(r=>r.cuts.map(c=>({...c,r}))),c=>c.type)].map(([type,same])=>[type,[...group(same,c=>c.color)].map(([color,l])=>color+' '+sum(l,c=>c.quantity)).join('、'),unique(same.map(c=>c.r)).length+' 次',String(sum(same,c=>c.quantity)),Math.round(sum(same,c=>c.length*c.quantity))/100+' m',unique(same.map(c=>c.r.project||'未填案名')).join('、')]),fill([104,112,46,42,52,0]),8.5,['','','c','c','c','']);
   const restock=list.filter(r=>r.kind==='補貨');
   if(restock.length){y-=8;table(['補貨','狀態與日期'],[...group(restock,r=>r.title)].map(([title,same])=>[title,same.map(r=>short(r.day)+' '+r.body+'（'+r.people+'）').join('、')]),fill([216,0]));}
   gallery(list,r=>short(r.day)+' '+(r.project||r.title));
  },
  summary(list){
   table(['工作項目','工作內容','誰做的（回報則數）','天數','回報','照片'],[...group(list,r=>r.title||'未填工作項目')].sort((a,b)=>b[1].length-a[1].length).map(([title,same])=>[title,unique(same.flatMap(r=>r.content.split('、'))).join('、'),[...group(same,r=>r.people)].sort((a,b)=>b[1].length-a[1].length).map(([name,l])=>name+' '+l.length).join('、'),unique(same.map(r=>r.day)).length+' 天',same.length+' 則',sum(same,r=>r.photos.length)?sum(same,r=>r.photos.length)+' 張':'']),fill([138,130,0,38,38,38]),8.5,['','','','c','c','c']);
  },
  schedule(list){
   const work=list.filter(r=>r.kind!=='每週備註'),weekly=list.filter(r=>r.kind==='每週備註');
   const rows=[...group(work,r=>JSON.stringify([r.title,r.body,r.people]))].map(([,same])=>{const first=same[0];return noted([first.title,first.body,first.people,[...group(same,r=>r.kind)].map(([kind,l])=>kind.slice(0,2)+' '+days(l)).join('\n'),unique(same.map(r=>r.by)).join('、')],daily(same,[first.title,first.people].filter(Boolean).join('　')));});
   if(rows.length)table(['工作項目','工作內容','人員','日期','登記'],rows,fill([130,96,82,0,56]));
   if(weekly.length){y-=8;table(['每週備註','登記'],weekly.map(r=>noted([short(r.day)+' 這週',r.by],[{label:'內容',text:r.body,about:short(r.day)+' 這週　每週備註'}])),fill([0,70]));}
  },
  meeting(list){table(['日期','項目','出席'],list.map(r=>[short(r.day)+'（'+weekday(r.day)+'）'+r.time,pack(r.notes.map((n,i)=>(i+1)+'. '+(n.content?annualHeadline189(n.content):'建議：'+annualHeadline189(n.suggestion))),RIGHT-M-114-16),r.people?r.people.split('、').length+' 人':'']),fill([78,0,36]),8.5,['','','c'],list);},
  meetingFull(list){
   for(const r of list){
    const title=short(r.day)+'（'+weekday(r.day)+'）'+r.time+(r.title?'　'+r.title:''),left=M+24,width=RIGHT-left,size=9;
    need(80);y-=18;spots.set(r,here(y+6));draw(title,M+2,y,10.5,{bold:true,color:green});y-=5;rule(M,RIGHT,y,green);
    // 每一行各自判斷換頁，所以再長也會接到下一頁，並在頁首標明是哪一場。
    const lines=(text,x,options)=>{for(const{text:t,gap}of split(text,size,RIGHT-x)){const before=pages.length;need(size*1.5+gap);y-=gap;if(pages.length>before){y-=16;draw(title+'（接上頁）',M+2,y+6,8.5,{color:gray});}y-=size*1.5;draw(t,x,y+size*0.3,size,options);}};
    lines('出席：'+(r.people||'未記錄')+(r.by?'　記錄：'+r.by:''),M+2,{color:gray});
    r.notes.forEach((n,i)=>{need(30);y-=4;const top=y-size*1.5+size*0.3;draw((i+1)+'.',M+4,top,size,{bold:true,color:green});lines(n.content||'（沒有內容）',left);if(n.suggestion){y-=3.5;lines('建議：'+n.suggestion,left,{color:green});}});
    y-=6;
   }
  },
  plating(list){table(['案名','次數','廠商','寄出','回貨','品檢','數量與焊接'],list.map(r=>noted([r.project,'第 '+r.shipment.number+' 次',r.shipment.vendor,short(r.shipment.sent),r.shipment.returned?short(r.shipment.returned):'未回貨',r.shipment.returned?{passed:'通過',abnormal:'異常',pending:'未檢'}[r.shipment.inspection]:'',[r.shipment.groups,r.people?'焊接：'+r.people:''].filter(Boolean).join('\n')],[{label:'備註',text:r.note,about:short(r.day)+'　'+r.project+'　第 '+r.shipment.number+' 次'}])),fill([110,42,66,38,42,36,0]));gallery(list,r=>short(r.day)+' '+r.project);},
  pcb(list){const rows=list.filter(r=>r.kind!=='新增照片');if(rows.length)table(['日期','案件','動作','內容','人員'],rows.map(r=>{const long=split(r.body,8.5,RIGHT-M-278).length>4;return noted([short(r.day),r.title,r.kind,long?'':r.body,r.people],[{label:'內容',text:long?r.body:'',about:short(r.day)+'　'+r.title+'　'+r.kind}]);}),fill([36,110,62,0,62]));gallery(list,r=>short(r.day)+' '+[r.title,r.body].filter(Boolean).join(' '));},
  qc(list){table(['日期','案件','報告檔名','人員'],list.map(r=>noted([short(r.day),r.title,r.body,r.people],[{label:'備註',text:r.note,about:short(r.day)+'　'+r.title}])),fill([36,140,0,62]));},
  cases(list){table(['結案日','案件','內容'],list.map(r=>[short(r.day),r.title,r.body]),fill([48,200,0]));},
  report(list){
   for(const[day,same]of group(list,r=>r.at)){
    const left=M+50,size=8.5,step=size*1.45;need(40);y-=5;draw(short(day),M+2,y-10,10,{bold:true,color:green});draw('週'+weekday(day),M+2,y-21,7.5,{color:gray});const top=y,start=pages.length;
    for(const r of same){
     const head=r.people+(r.title||r.content?'｜'+[r.title,r.content].filter(Boolean).join('、'):'')+'：',lines=split(head+r.body,size,RIGHT-left);let bold=[...clean(r.people)].length;
     for(const{text,gap}of lines){const before=pages.length;need(step+gap);y-=gap;if(pages.length>before){y-=5;draw(short(day),M+2,y-10,10,{bold:true,color:green});draw('接上頁',M+2,y-21,7.5,{color:gray});}y-=step;const chars=[...text],strong=chars.slice(0,bold).join('');bold=Math.max(0,bold-chars.length);const x=strong?draw(strong,left,y+size*0.3,size,{bold:true}):left;draw(chars.slice([...strong].length).join(''),x,y+size*0.3,size);}
    }
    const all=same.flatMap(r=>r.photos.map(p=>({key:p.key,label:r.people})));if(all.length)photoRow(all,left,RIGHT-left,6,64);
    if(pages.length===start)y=Math.min(y,top-24);y-=4;rule(M,RIGHT,y);
   }
  }
 };
 const listOf=(section,month)=>section==='leave'?records.filter(r=>r.section==='leave'&&r.at.slice(0,7)<=month&&r.end.slice(0,7)>=month):records.filter(r=>r.section===source(section)&&r.at.startsWith(month));
 const intro={
  leave(){const all=records.filter(r=>r.section==='leave'),used=months.filter(m=>all.some(r=>r.at.startsWith(m))),names=unique(all.flatMap(r=>r.names)),cell=(name,list)=>{const n=sum(list.filter(r=>r.names.includes(name)),r=>r.minutes);return n?String(Math.round(n/6)/10):'';};
   y-=18;draw('每人請假時數（小時）',M,y,11,{bold:true});y-=6;const w=Math.min(52,(RIGHT-M-140)/used.length);table(['人員',...used.map(m=>number(m)+' 月'),'合計'],names.map(n=>[n,...used.map(m=>cell(n,all.filter(r=>r.at.startsWith(m)))),cell(n,all)]),[90,...used.map(()=>w),50],8.5,['',...used.map(()=>'c'),'c']);note('跨月的請假，時數算在開始那個月。');},
  wire(){note('同一種線材整個月合併成一列。每次裁線的長度、條數和人員在附錄「裁線明細」。');},
  summary(){note('先看這裡就知道每個月主要做了什麼。每個人的原文和照片在「工作回報－留言與照片」。');},
  report(){note('一天一格，留言是原文。');},
  meeting(){note('每場只列項目開頭。點日期可以跳到那一場的全文。');},
  meetingFull(){note('每一項的完整內容與建議。');},
 };
 const body=()=>{
  for(const[section,label]of Object.entries(annualSections189)){
   const total=records.filter(r=>r.section===source(section)).length;if(!total)continue;
   const entry={title:label,children:[],...chapter(label,'全年 '+total+' 筆')};intro[section]?.();toc.set(section,new Map());
   for(const month of months){const list=listOf(section,month);if(!list.length)continue;
    need(84);y-=10;rect(M,y-19,RIGHT-M,19,pale);draw(number(month)+' 月',M+8,y-14,11.5,{bold:true,color:green});const count=list.length+' 筆';draw(count,RIGHT-8-measure(count,8.5),y-13,8.5,{color:gray});
    const spot={title:number(month)+' 月',count:list.length,...here(y)};y-=19;entry.children.push(spot);toc.get(section).set(month,spot);paint[section](list,month);y-=8;}
   outline.push(entry);toc.get(section).set('all',entry);
  }
  const logHead=['日期時間','人員','動作','位置與內容'],logCols=fill([72,58,96,0]),logRow=l=>[l.day+(l.time?' '+l.time:''),l.actor,l.action,[l.location,l.detail].filter(Boolean).join('｜')];
  const appendix=(title,sub,paintIt)=>{const entry={title:'附錄：'+title,sub,children:[],...chapter('附錄：'+title,sub)};y-=6;paintIt();extras.push(entry);outline.push(entry);};
  if(fulls.length)appendix('備註全文',fulls.length+' 則',()=>{
   note('前面只放得下兩行的備註，完整內容都在這裡。有換行的地方照原文分段。');const size=9,step=size*1.5;let section='';
   for(const n of fulls){
    need(step*4+40);if(n.section!==section){section=n.section;y-=14;rect(M,y-19,RIGHT-M,19,pale);draw(section,M+8,y-14,11,{bold:true,color:green});y-=19;}
    y-=20;spots.set(n,here(y+8));const title=(/\d/.test(n.label)?n.label+'　':'')+n.about,back='回原處',w=measure(back,8.5)+14;
    draw(oneLine(title,9.5,RIGHT-M-w-12),M+2,y,9.5,{bold:true,color:green});rect(RIGHT-w,y-4,w,15,pale);draw(back,RIGHT-w+7,y,8.5,{bold:true,color:green});page.links.push({rect:[RIGHT-w-4,y-7,RIGHT,y+13],ref:n.from});y-=6;rule(M,RIGHT,y);y-=2;
    for(const{text,gap}of split(n.text,size,RIGHT-M-14)){const before=pages.length;need(step+gap);if(pages.length>before){y-=12;draw(oneLine(title,8.5,RIGHT-M-60)+'（接上頁）',M+2,y+4,8.5,{color:gray});}y-=step+gap;draw(text,M+14,y+size*0.3,size);}
   }
  });
  const cuts=records.filter(r=>r.cuts);if(cuts.length)appendix('裁線明細',cuts.length+' 次',()=>table(['日期時間','案名','線材','長度 × 條數','人員'],cuts.map(r=>[short(r.day)+' '+r.time,r.project||'未填案名',r.cuts.map(c=>c.type+' '+c.color).join('\n'),r.cuts.map(c=>c.length+' cm × '+c.quantity).join('\n'),r.people]),fill([64,140,0,96,62]),8));
  if(data.cases.length)appendix('案件一覽',data.cases.length+' 案',()=>{note('這裡是製作這份紀錄當天的案件狀態。');y-=4;table(['案件','批次','套數','廠商','預計完成日','實際結案日','狀態'],data.cases,fill([150,52,38,80,68,68,0]));});
  if(data.texts.length)appendix('排程文字紀錄',data.texts.length+' 筆',()=>table(logHead,data.texts.map(logRow),logCols,8));
  if(data.unplaced.length)appendix('其他照片',data.unplaced.length+' 張',()=>{note('這些照片仍在網站上，但找不到對應的紀錄，依上傳日期排列。');photoRow(data.unplaced.map(p=>({key:p.key,label:[p.day,p.actor].filter(Boolean).join(' ')})),M,RIGHT-M);});
  if(data.logs.length)appendix('操作紀錄',data.logs.length+' 筆',()=>table(logHead,data.logs.map(logRow),logCols,8));
 };
 const front=offset=>{
  const jump=(x,at,w,h,spot)=>page.links.push({rect:[x,at,x+w,at+h],page:spot.page+offset,y:spot.y});
  running='目錄';newPage();y-=8;draw(data.year+' 年度紀錄',M,y-14,25,{bold:true,color:green});draw(company,RIGHT-measure(company,11),y-12,11,{color:gray});y-=32;
  const totalPhotos=sum(records,r=>r.photos.length);draw([data.from.replaceAll('-','/')+' ～ '+data.to.replaceAll('-','/'),records.length+' 筆紀錄、'+totalPhotos+' 張照片',madeAt?'製作 '+madeAt:'',maker].filter(Boolean).join('　'),M,y,8.5,{color:gray});y-=8;rule(M,RIGHT,y,green);
  const marks=[{title:'目錄',page:pages.length-1,y:H}];
  y-=24;draw('目錄',M,y,14,{bold:true,color:green});draw('點格子裡的數字，直接跳到那一類的那個月。',M+40,y,9,{color:gray});y-=10;
  const active=months.filter(m=>records.some(r=>r.at.startsWith(m)||r.end.slice(0,7)>=m&&r.at.slice(0,7)<=m)),name=148,all=46,each=(RIGHT-M-name-all)/Math.max(1,active.length),wide=name+all+each*active.length,rowH=23;
  rect(M,y-rowH,wide,rowH,green);const center=(t,x,w,size,options)=>draw(t,x+(w-measure(t,size))/2,y+7.5,size,options);
  y-=rowH;draw('分類',M+8,y+7.5,9.5,{bold:true,color:'1 1 1'});active.forEach((m,i)=>center(number(m)+' 月',M+name+i*each,each,9.5,{bold:true,color:'1 1 1'}));center('全年',M+name+each*active.length,all,9.5,{bold:true,color:'1 1 1'});
  for(const[section,label]of Object.entries(annualSections189)){const map=toc.get(section);if(!map)continue;const entry=map.get('all');y-=rowH;
   draw(label,M+8,y+7.5,10,{bold:true,color:green});jump(M,y,name,rowH,entry);
   active.forEach((m,i)=>{const spot=map.get(m),x=M+name+i*each;if(!spot)return center('－',x,each,9,{color:line});rect(x+3,y+3,each-6,rowH-6,pale);center(String(spot.count),x,each,10,{bold:true,color:green});jump(x,y,each,rowH,spot);});
   const total=String(records.filter(r=>r.section===source(section)).length);center(total,M+name+each*active.length,all,9.5,{color:gray});jump(M+name+each*active.length,y,all,rowH,entry);rule(M,M+wide,y);}
  if(extras.length){y-=24;draw('附錄（要查細節再看）',M,y,10.5,{bold:true});y-=6;for(const e of extras){need(18);y-=17;draw(e.title.slice(3)+'　'+e.sub,M+8,y+5,9.5,{color:green});const no='第 '+(e.page+offset+1)+' 頁';draw(no,M+wide-measure(no,9),y+5,9,{color:gray});jump(M,y,wide,17,e);rule(M,M+wide,y);}}
  y-=6;paragraph('說明：括號是筆數。已永久刪除的資料與照片不會出現。'+(data.pcbHidden?'PCB 管理目前是施工中，你的帳號不能看，所以沒有列入。':'')+(failed.length?'有 '+new Set(failed).size+' 張照片讀取失敗，已在該筆標示。':''),M,8,RIGHT-M,{color:gray});
  const tally=(list,pick)=>[...group(list.filter(r=>pick(r)),pick)].sort((a,b)=>b[1].length-a[1].length),show=(list,max,unit='')=>list.slice(0,max).map(([t,l])=>t+(l.length>1||unit?'（'+l.length+unit+'）':'')).join('、')+(list.length>max?'，另有 '+(list.length-max)+' 項':'');
  newPage();y-=8;draw('每月重點',M,y,14,{bold:true,color:green});marks.push({title:'每月重點',...here(y+8)});y-=6;rule(M,RIGHT,y,green);
  for(const month of months){const list=records.filter(r=>r.at.startsWith(month));if(!list.length)continue;
   const off=list.filter(r=>r.section==='leave'),lines=[['主要工作',show(tally(list.filter(r=>r.section==='report'),r=>r.title),8,' 則')],['案子',show(tally(list,r=>r.project),15)],['請假',[...group(off.flatMap(r=>r.names.map(n=>({n,m:r.minutes}))),x=>x.n)].map(([n,l])=>n+' '+hours(sum(l,x=>x.m))).join('、')],['結案',show(tally(list.filter(r=>r.section==='cases'),r=>r.title),15)]].filter(x=>x[1]);
   need(50);y-=6;draw(number(month)+' 月',M,y-11,11,{bold:true});if(!lines.length)lines.push(['紀錄','共 '+list.length+' 筆']);
   for(const[label,text]of lines)wrap(text,9,RIGHT-M-100).forEach((t,i)=>{need(14);y-=13.5;if(!i)draw(label,M+44,y+2.5,9,{color:gray});draw(t,M+96,y+2.5,9);});
   y-=5;rule(M,RIGHT,y);}
  if(!records.length){y-=20;draw('這一年沒有紀錄。',M,y,10,{color:gray});}
  return marks;
 };
 body();const bodyPages=pages;pages=[];front(0);const offset=pages.length;pages=[];const marks=front(offset);
 const shift=item=>({...item,page:item.page+offset,children:item.children?.map(shift)});
 pages=[...pages,...bodyPages.map(p=>({...p,links:p.links.map(l=>({...l,...(l.ref?spots.get(l.ref):null)})).map(l=>({...l,page:l.page+offset}))}))];
 pages.forEach((p,i)=>{page=p;rule(M,RIGHT,38);draw(company+' '+data.year+' 年度紀錄　'+p.running,M,26,7.5,{color:gray});const no=(i+1)+' / '+pages.length;draw(no,RIGHT-measure(no,7.5),26,7.5,{color:gray});
  if(i){const back='回目錄',w=measure(back,9)+16,x=RIGHT-w;rect(x,H-36,w,17,pale);draw(back,x+8,H-31,9,{bold:true,color:green});p.links.push({rect:[x-6,H-40,RIGHT+6,H-12],page:0,y:H});}});
 const blob=await annualWrite189({pages,outline:[...marks,...outline.map(shift)],images,font,used,title:company+' '+data.year+' 年度紀錄'});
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
if(typeof module!=='undefined')module.exports={annualHeadline189,annualCollect189,annualFont189,annualBuild189,annualPcb189};
