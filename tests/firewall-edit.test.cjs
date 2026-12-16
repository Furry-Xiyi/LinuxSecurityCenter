const test=require('node:test');
const assert=require('node:assert/strict');
const {createFirewall,commandFor,firewalldSpec}=require('../electron/firewall.cjs');
const {profileFile,createProfileEditor}=require('../electron/app-protection.cjs');
test('firewalld serializes only safe zone, exact source, port, and protocol into one argv element',()=>{
 const v={zone:'home',source:'2001:db8::12',port:'443',proto:'tcp',permanent:false};
 const spec=firewalldSpec(v);
 assert.equal(spec.rich,'rule family="ipv6" source address="2001:db8::12" port port="443" protocol="tcp" accept');
 assert.deepEqual(commandFor('firewalld-add',v),['/usr/bin/firewall-cmd',['--zone=home','--add-rich-rule='+spec.rich]]);
 assert.deepEqual(commandFor('firewalld-remove',{...v,permanent:true}),['/usr/bin/firewall-cmd',['--permanent','--zone=home','--remove-rich-rule='+spec.rich]]);
 for(const zone of ['--direct','home zone','home\nother','/home',null])assert.equal(firewalldSpec({...v,zone}),null);
 assert.equal(firewalldSpec({...v,source:'::'}),null);
 assert.deepEqual(commandFor('ufw-remove',{...v}),['/usr/bin/pkexec',['--disable-internal-agent','/usr/sbin/ufw','--force','delete','allow','proto','tcp','from','2001:db8::12','to','any','port','443']]);
});
test('firewalld writes only a recently observed zone and verifies the exact requested rule afterward',async()=>{
 const args={zone:'home',source:'192.0.2.2',port:'443',proto:'tcp',permanent:true};let present=false,confirm=false,mutations=0,remote=false;
 const f=createFirewall({supported:()=>true,available:async()=>true,readBackend:async()=>({firewalld:'on'}),remote:()=>remote,
  confirm:async()=>confirm,run:async(_cmd,params)=>{
    const verb=params.at(-1);
    if(verb==='--get-zones')return {code:0,out:'home'};
    if(verb==='--list-all')return {code:0,out:'services: ssh'};
    if(verb.startsWith('--query-rich-rule='))return {code:present?0:1};
    if(verb.startsWith('--add-rich-rule=')){assert.ok(params.includes('--permanent'));present=true;mutations++;return {code:0};}
    if(verb.startsWith('--remove-rich-rule=')){assert.ok(params.includes('--permanent'));present=false;mutations++;return {code:0};}
    throw new Error(verb);
  }});
 assert.equal((await f.perform('firewalld-add',args)).outcome,'precheck-firewalld');
 await f.readFirewalld(true);
 assert.equal((await f.perform('firewalld-add',args)).outcome,'canceled');assert.equal(mutations,0);
 confirm=true;
 assert.equal((await f.perform('firewalld-add',args)).outcome,'verified');
 assert.equal((await f.perform('firewalld-add',args)).outcome,'already-present');
 assert.equal((await f.perform('firewalld-add',{...args,permanent:false})).outcome,'precheck-firewalld');
 remote=true;assert.equal((await f.perform('firewalld-remove',args)).outcome,'remote');
 remote=false;assert.equal((await f.perform('firewalld-remove',args)).outcome,'verified');
 assert.equal((await f.perform('firewalld-remove',args)).outcome,'not-found');assert.equal(mutations,2);
});
test('AppArmor only uses exact valid system profile paths, confirms enforcement, and can restore complain mode',async()=>{
 assert.equal(profileFile('/usr/bin/example'),'/etc/apparmor.d/usr.bin.example');
 for(const name of ['../usr.bin.example','/etc//passwd','a::b','/usr/bin/../systemd','--flag',null])assert.equal(profileFile(name),null);
 let mode='complain',confirm=false;const calls=[];
 const name='/usr/bin/example';
 const editor=createProfileEditor({available:async()=>true,regular:async f=>f==='/etc/apparmor.d/usr.bin.example',
   read:async()=>({outcome:'ok',profiles:[{name,mode},{name:'already-enforced',mode:'enforce'}]}),
   confirm:async()=>confirm,run:async(_exe,args)=>{calls.push(args);mode=args[1].endsWith('aa-enforce')?'enforce':'complain';return {code:0};}});
 assert.equal((await editor.change(name,'enforce')).outcome,'precheck');
 let before=await editor.snapshot();
 assert.deepEqual(before.profiles.map(x=>x.action),['enforce',null]);
 assert.equal((await editor.change(name,'enforce')).outcome,'canceled');assert.equal(calls.length,0);
 confirm=true;const result=await editor.change(name,'enforce');
 assert.equal(result.outcome,'verified');assert.equal(result.data.profiles[0].action,'complain');
 assert.equal((await editor.change('already-enforced','complain')).outcome,'precheck');
 assert.equal((await editor.change(name,'complain')).outcome,'verified');
 assert.deepEqual(calls,[
 ['--disable-internal-agent','/usr/sbin/aa-enforce','/etc/apparmor.d/usr.bin.example'],
 ['--disable-internal-agent','/usr/sbin/aa-complain','/etc/apparmor.d/usr.bin.example']]);
});

test('deny is literal per-address and per-port, reads back exactly, never accepts arbitrary actions',async()=>{
 const input={zone:'home',source:'2001:0db8::12',port:'443',proto:'tcp',permanent:false,action:'deny'};
 const s=firewalldSpec(input);
 assert.equal(s.rich.endsWith(' reject'),true);
 assert.equal(commandFor('ufw-remove',input)[1].includes('deny'),true);
 for(const action of ['reject','allow; x','--force',null,'allow ']) {
   assert.equal(firewalldSpec({...input,action}),null);
   assert.equal(commandFor('ufw-allow',{...input,action}),null);
 }
 let remote=true,readback='Deny',mutations=0,confirmations=0;
 const f=createFirewall({supported:()=>true,available:async()=>true,readBackend:async()=>({ufw:true,firewalld:'off'}),
   remote:()=>remote,confirm:async()=>{confirmations++;return true;},run:async(_file,argv)=>{
   if(argv.includes('numbered'))return {code:0,out:readback==='empty'?'Status: active':'Status: active\nTo Action From\n[ 1] 443/tcp (v6) '+readback.toUpperCase()+' IN 2001:db8::12'};
   if(argv.includes('status'))return {code:0,out:'Status: active'};
   assert.equal(argv.includes('deny'),true);mutations++;return {code:0};
 }});
 await f.perform('ufw-status');
 assert.equal((await f.perform('ufw-allow',input)).outcome,'remote');
 assert.equal(confirmations,0);
 remote=false;
 assert.equal((await f.perform('ufw-allow',input)).outcome,'verified');
 await f.perform('ufw-status');
 readback='allow';
 assert.equal((await f.perform('ufw-allow',input)).outcome,'unverified');
 await f.perform('ufw-status');
 readback='empty';
 assert.equal((await f.perform('ufw-remove',input)).outcome,'verified');
 assert.equal(mutations,3);
});
