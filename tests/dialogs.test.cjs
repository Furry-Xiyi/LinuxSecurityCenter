const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createDialogs}=require('../electron/dialogs.cjs');
test('confirmation requires current one-time request and fails closed',async()=>{
 let payload;
 const d=createDialogs({home:'/tmp',privatePath:()=>'/tmp/private',send:p=>{payload=p;}});
 const first=d.request({kind:'confirm',title:'Clear'});
 assert.equal(await d.request({kind:'confirm'}),null);
 assert.equal(await d.answer('unrelated',true),false);
 assert.equal(await d.answer(payload.id,1),false);
 assert.equal(await d.answer(payload.id,true),true);
 assert.equal(await first,true);
 assert.equal(await d.answer(payload.id,true),false);
 const second=d.request({kind:'confirm'});d.cancel();assert.equal(await second,null);
});
test('WinUI file picking checks roots, symlinks, private paths, hidden items and saving names',async()=>{
 const home=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'lsc-picker-')));
 const privatePath=path.join(home,'private'),safe=path.join(home,'safe');
 let payload;
 try{
  await fs.mkdir(safe);await fs.mkdir(privatePath);
  const doc=path.join(safe,'doc.txt');
  await fs.writeFile(doc,'test');await fs.symlink('/etc',path.join(home,'outside'));
  await fs.symlink(doc,path.join(safe,'link'));
  const d=createDialogs({home,privatePath:()=>privatePath,send:p=>{payload=p;}});
  let promise=d.request({kind:'files'});
  assert.equal(await d.list(payload.id,'/etc'),null);
  assert.equal(await d.list(payload.id,privatePath),null);
  assert.deepEqual((await d.list(payload.id)).items.map(i=>i.name),['safe']);
  assert.deepEqual((await d.list(payload.id,safe)).items.map(i=>i.name),['doc.txt']);
  assert.equal(await d.answer(payload.id,{dir:safe,names:['link']}),false);
  assert.equal(await d.answer(payload.id,{dir:safe,names:['doc.txt']}),true);
  assert.deepEqual(await promise,[doc]);
  promise=d.request({kind:'save'});
  for(const name of ['../out.json','bad.txt','.hidden.json','bad/name.json'])assert.equal(await d.answer(payload.id,{dir:safe,name}),false);
  assert.equal(await d.answer(payload.id,{dir:safe,name:'report.json'}),true);
  assert.equal(await promise,path.join(safe,'report.json'));
 }finally{await fs.rm(home,{recursive:true,force:true});}
});
