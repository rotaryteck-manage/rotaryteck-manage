import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('18.3v interface changes each have their own on/off switch',()=>{
 const js=read('dist/ui183.js');
 for(const key of ['scheduleFirst','navOneRow','headerFit','warehouseCards','partCards','warehouseTidy','moreMenus','lazyXlsx'])assert.match(js,new RegExp(key+':true'));
 const css=read('dist/ui183.css');
 for(const key of ['navOneRow','headerFit','warehouseCards','partCards','warehouseTidy'])assert.match(css,new RegExp('html\\.ui183-'+key));
});
test('18.3v is loaded last and Excel is no longer a blocking script',()=>{
 const build=read('build.mjs'),html=read('dist/index.html');
 assert.ok(build.indexOf('<script src="ui183.js"')>build.indexOf('<script src="pcb-access177.js?v=177"'));
 assert.doesNotMatch(html,/<script src="xlsx\.full\.min\.js/);
 assert.match(html,/id="xlsx-src183"[^>]*href="xlsx\.full\.min\.js"/);
});
test('18.3v moves the schedule tab first without dropping other pages',async()=>{
 const vm=await import('node:vm');
 const ctx=vm.createContext({document:{documentElement:{classList:{add(){}},dataset:{}},body:{},addEventListener(){},getElementById:()=>null},window:{addEventListener(){},matchMedia:()=>({matches:false})},location:{hash:'#cases',pathname:'/',search:''},history:{replaceState(){}},MutationObserver:class{observe(){}},requestAnimationFrame(){},console});
 vm.runInContext("var managementPages=function(){return [{id:'cases'},{id:'warehouse'},{id:'schedule'},{id:'qc'}]};var render=function(){};",ctx);
 vm.runInContext(read('dist/ui183.js'),ctx);
 assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(managementPages().map(p=>p.id))',ctx)),['schedule','cases','warehouse','qc']);
});
