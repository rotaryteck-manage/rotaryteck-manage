import fs from 'node:fs';
import {ECDH,createHash} from 'node:crypto';
// Fail the build before a truncated/invalid public key can be deployed again.
const vapidKey=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8')).vars?.VAPID_PUBLIC_KEY;
if(vapidKey){
 const bytes=Buffer.from(vapidKey,'base64url');
 if(!/^[A-Za-z0-9_-]{87}$/.test(vapidKey)||bytes.length!==65||bytes[0]!==4)
  throw Error('VAPID_PUBLIC_KEY 不完整，請設定完整的 87 字元公開金鑰');
 try{ECDH.convertKey(bytes,'prime256v1');}catch{throw Error('VAPID_PUBLIC_KEY 不是有效的 P-256 公開金鑰');}
}
const workflows=fs.readFileSync('worker/workflows.mjs','utf8').replace(/^export /gm,'');
fs.writeFileSync('dist/workflows.js',workflows);
const codec=fs.readFileSync('worker/state-codec.mjs','utf8').replace(/^export /gm,'');
fs.writeFileSync('dist/state-codec.js',codec);
fs.writeFileSync('dist/leave-duration124.js',fs.readFileSync('worker/leave-duration124.mjs','utf8').replace(/^export /gm,''));
const names=['meeting-attendance132.js','meeting-attendance132.css','qc-view129.js','qc-view129.css','enhancements-v126.js','leave-duration124.js','notifications-v82.js','sw.js','enhancements-v81.js','enhancements-v81.css','mobile-v78.js','mobile-v78.css','enhancements-v76.js','enhancements-v76.css','enhancements-v75.js','enhancements-v73.js','enhancements-v73.css','enhancements-v72.js','enhancements-v72.css','enhancements-v71.js','enhancements-v71.css','manifest.webmanifest','schedule.js','schedule.css','records-export.js','schedule-v60.js','schedule-v63.js','schedule-v67.js','index.html','workflows.js','workflow-ui.js','appearance.js','ui-catalog44.js','release44.css','app.js','style.css','xlsx.full.min.js','favicon.svg','auth.js','cloud.js','admin.js','admin.css','uploads.js','cases.js','audit.js','roles.js','navigation.js','plating.js','state-codec.js','admin-layout.js','plating-ledger.js','wire.js','permissions.js','wire.css','sorting.js','photos.js','controls.css','bulk.js','warehouse-view.js','audit-view.js','warehouse-view.css'];
names.push('mobile-form-v84.js','mobile-form-v84.css','enhancements-v85.js','controls-v85.css','enhancements-v86.js','enhancements-v86.css','enhancements-v88.js','enhancements-v88.css','enhancements-v901.js','enhancements-v901.css','enhancements-v903.js','enhancements-v903.css','enhancements-v904.js','enhancements-v904.css','enhancements-v91.js','enhancements-v91.css','enhancements-v92.js','enhancements-v92.css','enhancements-v921.js','enhancements-v921.css','enhancements-v93.js','enhancements-v93.css','enhancements-v94.js','enhancements-v94.css','enhancements-v941.js','enhancements-v941.css');
names.push('enhancements-v943.js','enhancements-v943.css');
names.push('enhancements-v944.js','enhancements-v944.css','enhancements-v945.js');
names.push('enhancements-v102.css');
names.push('enhancements-v103.css');
names.push('enhancements-v106.js','enhancements-v106.css');
names.push('enhancements-v107.js');
names.push('enhancements-v108.js');
names.push('enhancements-v109.css');
names.push('enhancements-v111.js','enhancements-v111.css');
names.push('enhancements-v112.js');
names.push('enhancements-v113.js','enhancements-v113.css');
names.push('meetings117.js','meetings117.css','enhancements-v124.js','enhancements-v124.css');
names.push('material-history149.js','material-history149.css','schedule-download151.js','schedule-download151.css');
names.push('pcb171.js','pcb171.css','pcb-access177.js');
names.push('ui183.js','ui183.css');
names.push('annual-report189.js');
const types={webmanifest:'application/manifest+json; charset=utf-8',html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml'};
const assets=Object.fromEntries(names.map(n=>['/'+n,{body:fs.readFileSync('dist/'+n,'utf8'),type:types[n.split('.').pop()]}]));
assets['/index.html'].body=assets['/index.html'].body.replace('schedule-v60.js?v=71','schedule-v60.js?v=103').replace('schedule-v67.js?v=79','schedule-v67.js?v=180').replace('enhancements-v76.js?v=76','enhancements-v76.js?v=180').replace('schedule.css?v=71','schedule.css?v=166').replace('mobile-v78.js?v=80','mobile-v78.js?v=103').replace('uploads.js?v=67','uploads.js?v=902').replace('cloud.js?v=29','cloud.js?v=143').replace('enhancements-v71.js?v=71','enhancements-v71.js?v=145').replace('enhancements-v73.js?v=73','enhancements-v73.js?v=103').replace(
 '</head>',
 '<script src="notifications-v82.js?v=127" defer></script>'+
 '<script src="enhancements-v81.js?v=83" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v81.css?v=81">'+
 '<script src="mobile-form-v84.js?v=84" defer></script>'+
 '<script src="enhancements-v85.js?v=87" defer></script>'+
 '<script src="enhancements-v86.js?v=86" defer></script>'+
 '<script src="enhancements-v88.js?v=179" defer></script>'+
 '<script src="enhancements-v901.js?v=135" defer></script>'+
 '<script src="enhancements-v903.js?v=168" defer></script>'+
 '<script src="enhancements-v904.js?v=904" defer></script>'+
 '<script src="enhancements-v91.js?v=114" defer></script>'+
 '<script src="enhancements-v92.js?v=181" defer></script>'+
 '<script src="enhancements-v921.js?v=181" defer></script>'+
 '<script src="enhancements-v93.js?v=181" defer></script>'+
 '<script src="enhancements-v94.js?v=115" defer></script>'+
 '<script src="enhancements-v941.js?v=137" defer></script>'+
 '<script src="enhancements-v943.js?v=143" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v943.css?v=143">'+
 '<script src="enhancements-v944.js?v=104" defer></script>'+
 '<script src="enhancements-v945.js?v=104" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v102.css?v=102">'+
 '<link rel="stylesheet" href="enhancements-v944.css?v=944">'+
 '<link rel="stylesheet" href="controls-v85.css?v=85">'+
 '<link rel="stylesheet" href="enhancements-v86.css?v=87">'+
 '<link rel="stylesheet" href="enhancements-v88.css?v=90">'+
 '<link rel="stylesheet" href="enhancements-v901.css?v=903">'+
 '<link rel="stylesheet" href="enhancements-v903.css?v=903">'+
 '<link rel="stylesheet" href="enhancements-v904.css?v=904">'+
 '<link rel="stylesheet" href="enhancements-v91.css?v=911">'+
 '<link rel="stylesheet" href="enhancements-v92.css?v=1231">'+
 '<link rel="stylesheet" href="enhancements-v921.css?v=104">'+
 '<link rel="stylesheet" href="enhancements-v93.css?v=93">'+
 '<link rel="stylesheet" href="enhancements-v94.css?v=94">'+
 '<link rel="stylesheet" href="enhancements-v941.css?v=152">'+
 '<link rel="stylesheet" href="mobile-form-v84.css?v=84">'+
 '<link rel="stylesheet" href="enhancements-v103.css?v=103">'+
 '<script src="enhancements-v106.js?v=106" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v106.css?v=106">'+
 '<script src="enhancements-v107.js?v=107" defer></script>'+
 '<script src="enhancements-v108.js?v=115" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v109.css?v=109">'+
 '<script src="enhancements-v111.js?v=182" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v111.css?v=111">'+
 '<script src="enhancements-v112.js?v=182" defer></script>'+
 '<script src="enhancements-v113.js?v=113" defer></script>'+
 '<link rel="stylesheet" href="enhancements-v113.css?v=113">'+
 '<script src="meetings117.js?v=186" defer></script>'+
 '<script src="leave-duration124.js?v=184" defer></script>'+
 '<script src="enhancements-v124.js?v=124" defer></script>'+
 '<script src="enhancements-v126.js?v=186" defer></script>'+
 '<script src="qc-view129.js?v=129" defer></script>'+
 '<script src="meeting-attendance132.js?v=133" defer></script>'+
 '<link rel="stylesheet" href="meeting-attendance132.css?v=133">'+
 '<link rel="stylesheet" href="qc-view129.css?v=131">'+
 '<link rel="stylesheet" href="enhancements-v124.css?v=128">'+
 '<link rel="stylesheet" href="meetings117.css?v=186">'+
 '<script src="material-history149.js?v=163" defer></script>'+
 '<link rel="stylesheet" href="material-history149.css?v=165">'+
 '<script src="schedule-download151.js?v=182" defer></script>'+
 '<link rel="stylesheet" href="schedule-download151.css?v=153">'+
 '<script src="pcb171.js?v=187" defer></script><link rel="stylesheet" href="pcb171.css?v=187"><script src="pcb-access177.js?v=177" defer></script>'+
 '<script src="annual-report189.js" defer></script>'+
 '<script src="ui183.js" defer></script><link rel="stylesheet" href="ui183.css">'+
 '</head>'
);
// 18.2v: every local script/stylesheet in index.html carries a content hash, so a
// changed file always gets a new URL. Only an exact hash match is cached long-term;
// index.html, sw.js, the manifest and unversioned requests stay no-store.
for(const asset of Object.values(assets))asset.hash=createHash('sha256').update(asset.body).digest('hex').slice(0,12);
assets['/index.html'].body=assets['/index.html'].body.replace(/\b(src|href)="([A-Za-z0-9_.-]+\.(?:js|css))(?:\?v=[^"]*)?"/g,(match,attr,name)=>assets['/'+name]?attr+'="'+name+'?v='+assets['/'+name].hash+'"':match);
fs.mkdirSync('dist/server',{recursive:true});
const pcb171=fs.readFileSync('worker/pcb-access177.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/pcb171.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'');
const code=pcb171+'\n'+fs.readFileSync('worker/push-receipts126.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/material126.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/notifications125.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/server.mjs','utf8').replace(/^import .*from '\.\/.*';?\n/gm,'').replace("return new Response('Not found',{status:404});","const a=assets[path==='/'?'/index.html':path];if(!a)return new Response('Not found',{status:404});const cached182=path!=='/sw.js'&&/\\.(?:js|css)$/.test(path)&&new URL(request.url).searchParams.get('v')===a.hash;return new Response(a.body,{headers:{'Content-Type':a.type,'Cache-Control':cached182?'public, max-age=31536000, immutable':'no-store','X-Content-Type-Options':'nosniff'}});");
fs.writeFileSync('dist/server/index.js',fs.readFileSync('worker/backup85.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/notifications85.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/notifications121.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/notifications123.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/closure135.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/alerts90.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'')+'\n'+workflows+'\n'+codec+'\n'+fs.readFileSync('worker/wire-permissions.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'')+'\nconst assets='+JSON.stringify(assets)+';\n'+fs.readFileSync('worker/leave-duration124.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/qc124.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/schedule.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/records-export.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/holidays.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/meeting-audience133.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/meeting-attendance132.mjs','utf8').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/meetings117.mjs','utf8').replace(/^import .*\n/gm,'').replace(/^export /gm,'')+'\n'+fs.readFileSync('worker/push116.mjs','utf8').replace(/^export /gm,'')+'\n'+code);
console.log('Built authenticated warehouse Worker');
