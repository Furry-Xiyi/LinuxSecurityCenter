'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createProfileEditor}=require('../electron/app-protection.cjs');
const safeFile='/etc/apparmor.d/example';
test('editable profiles change either way only after confirmation and verified readback',async()=>{
  const state=new Map([['/usr/bin/example','enforce'],['unconfined-app','unconfined'],['unknown-file','complain']]);
  const calls=[],consents=[];
  const editor=createProfileEditor({
    read:async()=>({outcome:'ok',profiles:[...state].map(([name,mode])=>({name,mode}))}),
    available:async()=>true,
    regular:async (file,name)=>file===safeFile&&name==='/usr/bin/example',
    confirm:async (...args)=>{consents.push(args);return true;},
    run:async (path,args)=>{calls.push([path,args]);state.set('/usr/bin/example',args[1].endsWith('aa-complain')?'complain':'enforce');return {code:0};}
  });
  const snap=await editor.snapshot();
  assert.deepEqual(snap.profiles.map(x=>[x.action,x.reason]),[['complain',undefined],[null,'mode'],[null,'source']]);
  assert.equal((await editor.change('unconfined-app','enforce')).outcome,'precheck');
  assert.equal((await editor.change('/usr/bin/example','complain')).outcome,'verified');
  assert.equal((await editor.change('/usr/bin/example','enforce')).outcome,'verified');
  assert.deepEqual(consents,[['/usr/bin/example','complain'],['/usr/bin/example','enforce']]);
  assert.deepEqual(calls.map(([path,args])=>[path,args[1],args[2]]),[
    ['/usr/bin/pkexec','/usr/sbin/aa-complain',safeFile],['/usr/bin/pkexec','/usr/sbin/aa-enforce',safeFile]
  ]);
});
test('ambiguous names are read-only; canceled confirmation never invokes the system tool',async()=>{
  let ambiguous=true,runs=0;
  const editor=createProfileEditor({
    read:async()=>({outcome:'ok',profiles:[{name:'/usr/bin/example',mode:'complain'}]}),
    available:async()=>true,regular:async file=>file===safeFile||ambiguous,
    confirm:async()=>false,run:async()=>{runs++;return {code:0};}
  });
  assert.equal((await editor.snapshot()).profiles[0].reason,'source');
  assert.equal((await editor.change('/usr/bin/example','enforce')).outcome,'precheck');
  ambiguous=false;
  assert.equal((await editor.snapshot()).profiles[0].action,'enforce');
  assert.equal((await editor.change('/usr/bin/example','enforce')).outcome,'canceled');
  assert.equal(runs,0);
});
test('changed profile source after confirmation cannot be written',async()=>{
  let changed=false,runs=0;
  const editor=createProfileEditor({
    read:async()=>({outcome:'ok',profiles:[{name:'/usr/bin/example',mode:'complain'}]}),
    available:async()=>true,regular:async file=>file===(changed?'/etc/apparmor.d/usr.bin.example':safeFile),
    confirm:async()=>{changed=true;return true;},run:async()=>{runs++;return {code:0};}
  });
  assert.equal((await editor.snapshot()).profiles[0].action,'enforce');
  assert.equal((await editor.change('/usr/bin/example','enforce')).outcome,'precheck');
  assert.equal(runs,0);
});
