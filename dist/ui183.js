'use strict';
// 18.3v 介面調整。每一項都可以單獨改回：把下面對應的 true 改成 false 再部署即可，
// 不需要動其他檔案。項目編號對應 2026-11-30 的介面檢查清單。
const ui183={
 scheduleFirst:true, // 4 工作排程移到第一格（手機＋電腦）
 navOneRow:true,     // 4 手機上方分頁排成一行、可左右滑
 headerFit:true,     // 2 手機頂端列不超出螢幕（避免整頁被自動縮小）
 warehouseCards:true,// 3 手機庫房專案清單改卡片
 partCards:true,     // 1 手機零件收／領料改卡片
 warehouseTidy:true, // 8 庫房專案按鈕收進「更多操作」、收據選完自動上傳、建立日期預設今天
 moreMenus:true,     // 7 各區匯出／排序／紀錄收進「⋯ 更多」，後台不重複放匯出與新增
 lazyXlsx:true       // 11 Excel 元件用到才載入
};
for(const [key,on] of Object.entries(ui183))if(on)document.documentElement.classList.add('ui183-'+key);
document.documentElement.dataset.appVersion='18.3v';

function mobile183(){return window.matchMedia('(max-width:700px)').matches;}

// 4：工作排程移到第一格。沒有指定頁面時，預設打開的也會是第一格。
if(ui183.scheduleFirst){
 const pagesBefore183=managementPages;
 managementPages=function(){const pages=pagesBefore183(),i=pages.findIndex(p=>p.id==='schedule');if(i>0)pages.unshift(...pages.splice(i,1));return pages;};
 // 排程畫面以網址 #schedule 判斷，所以首頁沒有指定頁面時補上 #schedule。
 const renderBefore183=render;
 render=function(...args){
  if(!location.hash&&typeof cloudReady!=='undefined'&&cloudReady){try{if(managementPages()[0]?.id==='schedule')history.replaceState(history.state,'',location.pathname+location.search+'#schedule');}catch{}}
  return renderBefore183.apply(this,args);
 };
}

// 4：手機一行分頁時，把目前所在的分頁捲到看得到的位置。
function navScroll183(){
 if(!ui183.navOneRow)return;const nav=document.querySelector('.management-nav'),active=nav?.querySelector('button.selected');
 if(!nav||!active||nav.dataset.scrolled183===active.dataset.managementPage)return;nav.dataset.scrolled183=active.dataset.managementPage||'';
 if(nav.scrollWidth<=nav.clientWidth)return;nav.scrollLeft=Math.max(0,active.offsetLeft-nav.offsetLeft-(nav.clientWidth-active.offsetWidth)/2);
}

// 1：手機卡片需要知道每一格的欄名。
function partLabels183(){
 if(!ui183.partCards)return;
 for(const table of document.querySelectorAll('#receipt-form table.editable-bom')){
  const heads=[...table.querySelectorAll('thead th')].map(th=>th.textContent.trim());
  for(const row of table.querySelectorAll('tbody tr'))[...row.children].forEach((cell,i)=>{if(heads[i]&&cell.dataset.label183!==heads[i])cell.dataset.label183=heads[i];});
 }
}

// 8：庫房專案內只留常用按鈕，其他收進「更多操作」；收據選完或貼上後自動上傳。
function warehouseTidy183(){
 if(!ui183.warehouseTidy)return;const detail=document.querySelector('#warehouse-dialog .project-detail');if(!detail)return;
 const title=detail.querySelector('.detail-title');if(!title)return;
 let more=title.querySelector('.warehouse-more');
 if(!more){more=document.createElement('details');more.className='warehouse-more';more.innerHTML='<summary>更多操作</summary>';title.append(more);}
 let panel=more.querySelector(':scope > .more183-panel');if(!panel){panel=document.createElement('div');panel.className='more183-panel';more.append(panel);}
 const move=['#rename-project','#import-bom','#production-edit','#production-new','#production-history','#delete-project'].map(s=>detail.querySelector(s)).filter(b=>b&&b.parentElement!==panel);
 for(const b of move)panel.append(b);
 const del=panel.querySelector('#delete-project');if(del&&del!==panel.lastElementChild)panel.append(del);
 if(!panel.querySelector('button')){more.remove();}
 else if(!more.dataset.close183){more.dataset.close183='1';more.addEventListener('click',e=>{if(e.target.closest('.more183-panel button'))more.open=false;});}
 const input=detail.querySelector('#receipt-files'),upload=detail.querySelector('#upload-receipts');
 if(input&&upload&&!input.dataset.auto183){
  input.dataset.auto183='1';upload.classList.add('auto-upload183');
  input.addEventListener('change',()=>{if(input.files.length)setTimeout(()=>{if(input.files.length&&!upload.disabled&&upload.isConnected)upload.click();},0);});
  const status=detail.querySelector('#image-status');if(status&&!status.textContent)status.textContent='選好照片後會自動上傳。';
 }
}

// 8：建立專案時日期預設今天（仍可修改）。
function projectDate183(){
 if(!ui183.warehouseTidy)return;const input=document.querySelector('dialog[open] input[name="projectDate"]');
 if(!input||input.value||input.dataset.today183)return;input.dataset.today183='1';
 const now=new Date(),pad=n=>String(n).padStart(2,'0');input.value=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());
}

// 7：匯出、調整排序、紀錄類按鈕收進「⋯ 更多」，外面只留新增與搜尋。
const moreText183=/匯出|調整排序|紀錄表|紀錄總覽|領／收料紀錄/;
function moreMenu183(container){
 let menu=container.querySelector(':scope > .more183');
 const buttons=[...container.querySelectorAll(':scope > button')].filter(b=>!b.hidden&&moreText183.test(b.textContent));
 if(container.querySelector('#new-project')){const sort=document.querySelector('main #warehouse-sort');if(sort&&!sort.closest('.more183'))buttons.push(sort);}
 if(!buttons.length)return;
 if(!menu){menu=document.createElement('details');menu.className='more183';menu.innerHTML='<summary>⋯ 更多</summary><div class="more183-panel"></div>';menu.addEventListener('click',e=>{if(e.target.closest('.more183-panel button'))menu.open=false;});}
 const panel=menu.querySelector('.more183-panel');for(const b of buttons)panel.append(b);
 container.append(menu);
}
function adminDuplicates183(){
 if(location.hash!=='#admin')return;let pages=[];try{pages=managementPages().map(p=>p.id);}catch{return;}
 const can=key=>typeof canDo==='function'&&canDo(key);
 const rules=[['#export-warehouse-admin','warehouse',true],['.admin-actions #export-all-photos','warehouse',true],['#admin-export-cases','cases',true],['#admin-new-case','cases',can('cases.manage')],['#admin-plating-new','plating',can('plating.manage')],['#wire-admin-new','wire',can('wire.create')]];
 for(const [selector,page,allowed] of rules){const b=document.querySelector(selector);if(b&&allowed&&pages.includes(page)&&!b.hidden){b.hidden=true;b.dataset.hidden183='1';}}
}
function moreMenus183(){
 if(!ui183.moreMenus)return;
 if(location.hash!=='#admin')for(const c of document.querySelectorAll('main .section-actions, main .plating-head, main .wire-tools'))moreMenu183(c);
 adminDuplicates183();
}

// 11：Excel 元件改成用到才載入；網頁閒置時也會先在背景準備好。
let xlsxLoading183=null;
function loadXlsx183(){
 if(window.XLSX)return Promise.resolve();if(xlsxLoading183)return xlsxLoading183;
 const link=document.getElementById('xlsx-src183'),src=link?.getAttribute('href')||'xlsx.full.min.js';
 xlsxLoading183=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=()=>resolve();s.onerror=()=>{xlsxLoading183=null;reject(Error('Excel 元件載入失敗，請確認網路後再試一次'));};document.head.append(s);});
 return xlsxLoading183;
}
const xlsxTrigger183=/匯出|匯入|Excel|範本|BOM|下載/;
if(document.getElementById('xlsx-src183')){
 if(!ui183.lazyXlsx)loadXlsx183();
 else{
  window.addEventListener('load',()=>setTimeout(()=>{(window.requestIdleCallback||setTimeout)(()=>loadXlsx183().catch(()=>{}));},2000),{once:true});
  document.addEventListener('click',event=>{
   if(window.XLSX)return;const button=event.target.closest?.('button');if(!button||!xlsxTrigger183.test(button.textContent))return;
   event.preventDefault();event.stopImmediatePropagation();
   loadXlsx183().then(()=>button.click()).catch(error=>typeof toast==='function'&&toast(error.message));
  },true);
  document.addEventListener('change',event=>{
   const input=event.target;if(window.XLSX||!(input instanceof HTMLInputElement)||input.type!=='file'||!/xls|sheet|csv/i.test(input.accept||''))return;
   event.stopImmediatePropagation();loadXlsx183().then(()=>input.dispatchEvent(new Event('change',{bubbles:true}))).catch(error=>typeof toast==='function'&&toast(error.message));
  },true);
 }
}

let pending183=false;
function apply183(){pending183=false;try{navScroll183();partLabels183();warehouseTidy183();projectDate183();moreMenus183();}catch(error){console.error('18.3v',error);}}
function schedule183(){if(pending183)return;pending183=true;requestAnimationFrame(apply183);}
new MutationObserver(schedule183).observe(document.body||document.documentElement,{childList:true,subtree:true});
window.addEventListener('hashchange',schedule183);
schedule183();
