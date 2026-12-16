const test=require('node:test'),assert=require('node:assert/strict');
const {createFlatpakControl,network}=require('../electron/flatpak-control.cjs');
const id='org.mozilla.firefox';
test('parses only the network share from the context section',()=>{
 assert.equal(network('[Context]\nshared=ipc;!network;\n[Session Bus Policy]\nx=none'),'restricted');
 assert.equal(network('[Other]\nshared=network;'),'unspecified');
 assert.equal(network('[Context]\nshared=network;'),'shared');
});
test('writes only an installed app after confirmation and verifies readback',async()=>{
 let locked=false;let confirmed=false;const writes=[];
 const c=createFlatpakControl({uid:1000,confirm:async value=>{assert.equal(value,id);return confirmed;},exec:async(bin,args)=>{
  assert.equal(bin,'/usr/bin/flatpak');
  if(args[0]==='list')return {stdout:id+'\n--bad\n'};
  if(args[2]==='--show')return {stdout:locked?'[Context]\nshared=!network;\n':'[Context]\nshared=ipc;\n'};
  writes.push(args);locked=true;return {stdout:''};
 }});
 assert.equal((await c.restrict('bad')).outcome,'invalid');
 assert.equal((await c.restrict('org.example.unknown')).outcome,'unavailable');
 assert.equal((await c.restrict(id)).outcome,'canceled');
 assert.equal(writes.length,0);
 confirmed=true;assert.equal((await c.restrict(id)).outcome,'ok');
 assert.deepEqual(writes,[['override','--user','--unshare=network',id]]);
 assert.equal((await c.restrict(id)).outcome,'unavailable');
});
