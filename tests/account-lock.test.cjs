const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAccountLock}=require('../electron/account-lock.cjs');
const environment={XDG_CURRENT_DESKTOP:'ubuntu:GNOME',DBUS_SESSION_BUS_ADDRESS:'unix:path=/fixture'};
function fixture({policy=true,apply=true}={}){
 const values={'lock-delay':'uint32 30','lock-enabled':'false','idle-delay':'uint32 0'},writes=[];
 const exec=async(executable,[op,schema,key,value])=>{
   assert.equal(executable,'/usr/bin/gsettings');
   assert.equal(schema,key==='idle-delay'?'org.gnome.desktop.session':'org.gnome.desktop.screensaver');
   if(op==='set'){writes.push([key,value]);if(apply)values[key]=value;}
   return {stdout:op==='get'?values[key]:op==='writable'?String(policy):''};
 };
 return {ctl:createAccountLock({uid:1000,env:environment,exec}),writes};
}
test('reads and confirms real settings-shaped values; allows enable and post-blank delays',async()=>{
 const {ctl,writes}=fixture();
 assert.deepEqual(await ctl.inspect(),{supported:true,enabled:false,enabledWritable:true,delay:30,delayWritable:true,screenBlanking:false});
 assert.equal((await ctl.change({delay:60})).outcome,'unavailable');
 assert.equal((await ctl.change({enable:true})).state.enabled,true);
 assert.equal((await ctl.change({delay:60})).state.delay,60);
 assert.deepEqual(writes,[['lock-enabled','true'],['lock-delay','uint32 60']]);
});
test('rejects rule changes and malformed delays, honors system policy, verifies ignored writes',async()=>{
 const locked=fixture({policy:false});
 for(const d of [{enable:false},{delay:'30'},{delay:999},{delay:30,enable:true},{extra:'lock-enabled'}])
    assert.equal((await locked.ctl.change(d)).outcome,'invalid');
 assert.equal((await locked.ctl.change({enable:true})).outcome,'unavailable');
 assert.deepEqual(locked.writes,[]);
 assert.equal((await fixture({apply:false}).ctl.change({enable:true})).outcome,'failed');
});
test('reports unsupported desktop and root without accessing settings',async()=>{
 const exec=()=>{assert.fail('should not execute')};
 for(const context of [{env:{XDG_CURRENT_DESKTOP:'KDE'},uid:1000},{env:environment,uid:0}])
    assert.deepEqual(await createAccountLock({...context,exec}).inspect(),{supported:false});
});
