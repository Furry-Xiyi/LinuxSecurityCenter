const test=require('node:test');
const assert=require('node:assert/strict');
const {quickTargets,scanCommand}=require('../electron/scan.cjs');
function fixture(config,items) {
 const home='/home/tester';
 return {
   realpath: async p=>items[p]?.real || p,
   readFile: async p=>{assert.match(p,/user-dirs\.dirs$/);return config},
   stat: async p=>{assert.equal(p,home);return {dev:1}},
   lstat: async p=>{if(!items[p])throw new Error('not found');
     const o=items[p];return {dev:o.dev??1,isDirectory:()=>!o.file,isSymbolicLink:()=>!!o.link};}
 };
}
test('quick scan collects existing localized Downloads, per-user startup and executable paths',async()=>{
 const roots=['.config/autostart','.config/systemd/user','.local/share/systemd/user','.local/bin','下载'].map(x=>'/home/tester/'+x);
 assert.deepEqual(await quickTargets('/home/tester',{},fixture('XDG_DOWNLOAD_DIR="$HOME/下载"',Object.fromEntries(roots.map(x=>[x,{}])))),roots);
});
test('avoid a whole-home scan, outside-home paths, mount roots, links and nested duplicate targets',async()=>{
 const items={
   '/home/tester/.config/autostart':{dev:2},
   '/home/tester/bin':{link:true,real:'/tmp/outside'},
   '/home/tester/.local/bin':{},
   '/home/tester/.local/bin/nested':{},
   '/home/tester/.local/share/systemd/user':{real:'/elsewhere'},
   '/tmp':{},
   '/home/tester':{}
 };
 const check=async conf=>assert.deepEqual(await quickTargets('/home/tester',{},fixture(conf,items)),['/home/tester/.local/bin']);
 for(const s of ['$HOME','/tmp','$HOME/.local/bin/nested'])await check('XDG_DOWNLOAD_DIR="'+s+'"');
});
test('uses low priority and passes literal paths to ClamAV without traversing symlinks or mount boundaries',()=>{
 const path='/home/tester/directory with spaces';
 const {executable,args}=scanCommand([path]);
 assert.equal(executable,'/usr/bin/nice');
 assert.deepEqual(args.slice(0,9),['-n','15','/usr/bin/ionice','-c','2','-n','7','-t','clamscan']);
 for(const arg of ['--cross-fs=no','--follow-dir-symlinks=0','--follow-file-symlinks=0'])assert.ok(args.includes(arg));
 assert.deepEqual(args.slice(-2),['--',path]);
});
test('full scan uses fixed readable-scope roots, deduplicates same-device homes, and includes a separate home mount',async()=>{
 const {fullTargets}=require('../electron/scan.cjs');
 const existing=new Map([['/usr',1],['/etc',1],['/opt',1],['/home',1],['/home/tester',1],['/proc/unsafe',1]]);
 const io={realpath:async p=>p==='/opt'?'/var/redirected':p,lstat:async p=>{if(!existing.has(p))throw new Error('missing');return {dev:existing.get(p),isDirectory:()=>true};}};
 assert.deepEqual(await fullTargets('/home/tester',io),['/usr','/etc','/home']);
 existing.set('/home/tester',2);
 assert.deepEqual(await fullTargets('/home/tester',io),['/usr','/etc','/home','/home/tester']);
 assert.deepEqual(await fullTargets('/proc/unsafe',io),['/usr','/etc','/home']);
 assert.deepEqual(await fullTargets('/',io),['/usr','/etc','/home']);
});
test('streamed scanner errors survive chunk boundaries and a capped stdout tail',()=>{
 const {scanOutput}=require('../electron/scan.cjs');
 const {parseScan}=require('../electron/probes.cjs');
 const collector=scanOutput();
 collector.feed('stderr','WARNING: optional database update\nLibCla');
 collector.feed('stderr','mAV Error: unable to open /home/user/secret\n');
 collector.feed('stdout','x'.repeat(70000)+'\nScanned files: 3\nInfected files: 0\n');
 const e=collector.result(0);
 assert.equal(e.hadError,true);assert.equal(e.out.length,65536);
 assert.equal(parseScan(e,{label:'quick',started:0,finished:1000}).outcome,'incomplete');
 assert.doesNotMatch(JSON.stringify(e),/secret/);
});
test('clean status is retained for warning-only output; scans with findings and errors stay detected',()=>{
 const {scanOutput}=require('../electron/scan.cjs');
 const {parseScan}=require('../electron/probes.cjs');
 const meta={label:'full',started:0,finished:1000};
 const good=scanOutput();
 good.feed('stderr','LibClamAV Warning: optional component unavailable\n');
 good.feed('stdout','Scanned files: 2\nInfected files: 0\n');
 assert.equal(parseScan(good.result(0),meta).outcome,'clean');
 const mixed=scanOutput();
 mixed.feed('stdout','/path/denied: Permission denied ERROR\n');
 mixed.feed('stdout','/path/sample: Local.Test FOUND\nScanned files: 1\nInfected files: 1\nTotal errors: 1\n');
 assert.equal(mixed.result(2).hadError,true);
 assert.equal(parseScan(mixed.result(2),meta).outcome,'detected');
});
