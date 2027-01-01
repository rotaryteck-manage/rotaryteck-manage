import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../dist/warehouse-view.js',import.meta.url),'utf8');
function page(){
 const element=()=>{const el={innerHTML:'',listeners:{},classList:{add(){}},after(){},append(){},addEventListener(type,fn){el.listeners[type]=fn},querySelector:()=>element(),closest:()=>workspace};return el;};
 const workspace=element(),found={};for(const id of ['#projects','#search','#warehouse-status','#warehouse-size','#warehouse-prev','#warehouse-next'])found[id]=element();
 found['#search'].value='';const created=[];
 const ctx=vm.createContext({document:{createElement:()=>{const el=element();created.push(el);return el},querySelectorAll:()=>[]},window:{addEventListener(){}},$:id=>found[id]||null});
 vm.runInContext("var renders=0,rows,render=()=>{renders++},query='',selectedId='',drafts={},state={projects:['環片','治具'].map((name,i)=>({id:String(i),name,parts:[]}))};var canDo=()=>false,project=()=>null,projectDate=()=>'2027-01-01',totalStock=()=>0,esc=String,activeManagementPage=()=>({id:''});",ctx);
 vm.runInContext(source,ctx);vm.runInContext('enhanceWarehouseList()',ctx);
 return {search:found['#search'],projects:found['#projects'],pager:created.at(-1),get:name=>vm.runInContext(name,ctx)};
}
test('18.8v typing in the warehouse search never rebuilds the page or the search box',()=>{
 const p=page();p.search.value='環';p.search.oninput({isComposing:false});
 assert.equal(p.get('renders'),0);assert.match(p.projects.innerHTML,/環片/);assert.doesNotMatch(p.projects.innerHTML,/治具/);assert.match(p.pager.innerHTML,/共 1 案/);
});
test('18.8v Zhuyin composition waits for the chosen character before filtering',()=>{
 const p=page();for(const text of ['ㄓ','ㄓˋ']){p.search.value=text;p.search.oninput({isComposing:true});}
 assert.equal(p.get('query'),'');assert.equal(p.get('renders'),0);
 p.search.value='治';p.search.listeners.compositionend();
 assert.equal(p.get('query'),'治');assert.match(p.projects.innerHTML,/治具/);assert.doesNotMatch(p.projects.innerHTML,/環片/);
});
