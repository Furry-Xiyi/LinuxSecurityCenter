const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createVault,findCandidates,safeDownloadRoot}=require('../electron/protection.cjs');
const {monitorDownloads}=require('../electron/download-monitor.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(predicate){
 for(let i=0;i<80;i++){if(predicate())return;await sleep(25);}
 throw new Error('condition not met');
}
test('scanner results only accept exact authorized paths and cannot escape the scan roots',()=>{
 const root=path.resolve(path.sep,'home','tester','Downloads'), file=path.join(root,'sample: example');
 const out=path.join(path.dirname(root),'private');
 assert.deepEqual(findCandidates(file+': Local.Test FOUND\n'+out+': Local.Test FOUND\n', [root]),[{file,signature:'Local.Test'}]);
 assert.deepEqual(findCandidates(file+': Local.Test FOUND\n',[out]),[]);
});
test('real watcher waits for completed changes, skips preexisting and partial files, stops cleanly',async()=>{
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'lsc-watch-')));
 const old=path.join(root,'old'), tmp=path.join(root,'file.crdownload'), final=path.join(root,'ready');
 const batches=[];
 await fs.writeFile(old,'old');
 const m=monitorDownloads(root,async xs=>{batches.push(...xs);return {outcome:'clean'};},()=>{},{delay:35,poll:55});
 try{
  await sleep(140);
  await fs.writeFile(tmp,'abc');
  await sleep(130);
  assert.deepEqual(batches,[]);
  await fs.rename(tmp,final);
  await waitFor(()=>batches.length>0);
  assert.deepEqual(batches,[final]);
  m.stop();await fs.writeFile(path.join(root,'late'),'no');
  await sleep(160);assert.deepEqual(batches,[final]);
 }finally{m.stop();await fs.rm(root,{recursive:true,force:true});}
});
test('quarantine rescans the pinned snapshot, cannot overwrite a conflict, and restores data non-executable', {skip:process.platform==='win32'},async()=>{
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'lsc-quarantine-')));
 try{
  const downloads=path.join(root,'Downloads');await fs.mkdir(downloads);
  const rootFromSettings=await safeDownloadRoot(root,{});
  assert.equal(rootFromSettings,downloads);
  const source=path.join(downloads,'benign');
  const vault=createVault(path.join(root,'.vault'),root);
  await fs.writeFile(source,'harmless test marker',{mode:0o700});
  await vault.tracked([{file:source,signature:'Synthetic.Test.Signature'}]);
  const id=(await vault.list()).pending[0].id;
  assert.equal((await vault.isolate(id,async()=>false)).outcome,'not-confirmed');
  assert.equal(await fs.readFile(source,'utf8'),'harmless test marker');
  const checked=await vault.isolate(id, async copy=>(await fs.readFile(copy,'utf8'))==='harmless test marker');
  assert.equal(checked.outcome,'isolated');await assert.rejects(fs.stat(source),{code:'ENOENT'});
  assert.equal((await vault.list()).quarantined.length,1);
  await fs.writeFile(source,'new placement');
  assert.equal((await vault.restore(id)).outcome,'conflict');
  assert.equal(await fs.readFile(source,'utf8'),'new placement');
  await fs.unlink(source);
  assert.equal((await vault.restore(id)).outcome,'restored');
  assert.equal(await fs.readFile(source,'utf8'),'harmless test marker');
  assert.equal((await fs.stat(source)).mode&0o111,0);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('changed files never enter quarantine', {skip:process.platform==='win32'},async()=>{
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'lsc-change-')));
 try{
   const file=path.join(root,'item'),vault=createVault(path.join(root,'.vault'),root);
   await fs.writeFile(file,'first');await vault.tracked([{file,signature:'Mock'}]);
   const id=(await vault.list()).pending[0].id;
   await fs.writeFile(file,'longer content');
   assert.equal((await vault.isolate(id,async()=>true)).outcome,'changed');
   assert.equal((await vault.list()).quarantined.length,0);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

