const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs/promises');
const {backupFiles,restoreFiles,parseManifest}=require('../electron/backup.cjs');
const {parseAccounts,report,updateArgs}=require('../electron/diagnostics.cjs');
test('diagnostic export strips identifying fields and unknown legacy text',()=>{
 const data=report({distro:'Linux',account:'secret',network:'192.0.2.1',cert:'abc'},[{label:'/home/secret',outcome:'/etc/mypath',files:'unsafe',path:'/unsafe'}],{enabled:true,quarantined:[{file:'/tmp/secret'}]});
 assert.equal(data.system.account,undefined);assert.equal(data.system.network,undefined);
 assert.deepEqual(data.scanHistory[0],{label:'legacy',scope:undefined,when:null,seconds:null,outcome:'unknown',infected:null,files:null,errors:null});assert.deepEqual(data.protection,{downloadMonitoring:true,quarantinedCount:1});
});
test('parses only regular local accounts and recognizes administrator primary and supplementary groups',()=>{
 const users='root:x:0:0::/root:/bin/bash\nlee:x:1000:1000::/home/lee:/bin/bash\nlin:x:1001:27::/home/lin:/bin/bash\namy:x:1002:1002::/home/amy:/bin/bash\nservice:x:1003:1003::/nonexistent:/usr/sbin/nologin';
 assert.deepEqual(parseAccounts(users,'sudo:x:27:lee\nusers:x:1000:lee,amy'),[{name:'lee',uid:1000,admin:true},{name:'lin',uid:1001,admin:true},{name:'amy',uid:1002,admin:false}]);
});
test('FreshClam signals only the named service when running and otherwise calls its fixed executable',()=>{
 assert.deepEqual(updateArgs(true),['/usr/bin/systemctl','kill','--kill-who=main','--signal=SIGUSR1','clamav-freshclam.service']);
 assert.deepEqual(updateArgs(false),['/usr/bin/freshclam']);
});
test('backup manifests reject traversal, hashes and duplicates',()=>{
 const row={name:'works.txt',size:5,sha256:'a'.repeat(64)}, build=files=>({kind:'linux-security-center-backup',version:1,files});
 assert.deepEqual(parseManifest(build([row])),[row]);
 for(const name of ['../evil','..','foo/bar','foo\\bar','/root'])assert.equal(parseManifest(build([{...row,name}])),null);
 assert.equal(parseManifest(build([row,row])),null);assert.equal(parseManifest(build([{...row,sha256:'X'}])),null);
});
test('real backup and verified restore do not overwrite the original and reject tampering', {skip:process.platform==='win32'}, async()=>{
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'lsc-backup-test-')));
 try{
   const original=path.join(root,'notes.txt');await fs.writeFile(original,'first',{mode:0o700});
   const backup=await backupFiles([original],root);assert.equal(backup.outcome,'ok');assert.equal(backup.count,1);
   await fs.writeFile(original,'edited');
   const restored=await restoreFiles(backup.destination,root);assert.equal(restored.outcome,'ok');
   assert.equal(await fs.readFile(original,'utf8'),'edited');
   const copy=path.join(restored.destination,'notes.txt');assert.equal(await fs.readFile(copy,'utf8'),'first');assert.equal((await fs.lstat(copy)).mode&0o111,0);
   await fs.writeFile(path.join(backup.destination,'files','notes.txt'),'other');
   const before=(await fs.readdir(root)).sort();
   assert.equal((await restoreFiles(backup.destination,root)).outcome,'failed');
   assert.deepEqual((await fs.readdir(root)).sort(),before);
 } finally {await fs.rm(root,{recursive:true,force:true});}
});

