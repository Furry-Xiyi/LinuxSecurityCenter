const test=require('node:test');
const assert=require('node:assert/strict');
const {createFirewall,commandFor,permitRule,parseUfwStatus}=require('../electron/firewall.cjs');
const {parseProfiles}=require('../electron/app-protection.cjs');
const {chooseActions}=require('../electron/manage.cjs');
test('privileged commands have fixed paths and reject nonliteral sources and port ranges',()=>{
 const rule={source:'192.0.2.21',port:'443',proto:'tcp'};
 assert.deepEqual(commandFor('ufw-allow',rule),['/usr/bin/pkexec',['--disable-internal-agent','/usr/sbin/ufw','allow','proto','tcp','from','192.0.2.21','to','any','port','443']]);
 for(const source of ['any','192.0.2.0/24','0.0.0.0','::','fe80::1%eth0','1.2.3.4; sh','-i'])assert.equal(commandFor('ufw-allow',{...rule,source}),null);
 assert.deepEqual(permitRule('2001:db8::12','53','udp'),{source:'2001:db8::12',port:'53',proto:'udp'});
 for(const port of ['0','65536','80:81','80 --flag'])assert.equal(permitRule(rule.source,port,'tcp'),null);
 assert.equal(commandFor('disable'),null);
 assert.equal(parseUfwStatus({code:0,out:'Status: inactive'}),'off');
 assert.equal(parseUfwStatus({code:0,out:'Status: active\nLogging: on'}),'on');
 assert.equal(parseUfwStatus({code:1,out:'Status: active'}),'unknown');
});
test('UFW change requires recent runtime state, no competing firewall and explicit confirmation',async()=>{
 let state='off',remote=false,ok=false,runStatus='inactive',n=0,c=0;
 const f=createFirewall({
   run:async (_program,args)=>{n++; return {code:0,out:args.includes('numbered')?'Status: active\nTo    Action    From\n[ 1] 443/tcp ALLOW IN 192.0.2.21':args.includes('status')?'Status: '+runStatus:'ok'};},
   supported:()=>true,available:async()=>true,readBackend:async()=>({ufw:true,firewalld:state}),
   remote:()=>remote,confirm:async()=>{c++;return ok;}
 });
 assert.equal((await f.perform('ufw-enable')).outcome,'precheck');assert.equal(n,0);
 await f.perform('ufw-status');assert.equal(n,1);
 state='on';assert.equal((await f.perform('ufw-enable')).outcome,'precheck');assert.equal(c,0);
 state='off';remote=true;assert.equal((await f.perform('ufw-enable')).outcome,'remote');assert.equal(c,0);
 remote=false;assert.equal((await f.perform('ufw-enable')).outcome,'canceled');assert.equal(n,1);
 ok=true;assert.equal((await f.perform('ufw-enable')).outcome,'ok');assert.equal(n,2);
 runStatus='active';await f.perform('ufw-status');
 assert.equal((await f.perform('ufw-allow',{source:'192.0.2.21',port:'443',proto:'tcp'})).outcome,'verified');assert.equal(n,5);
});
test('runtime and permanent firewalld reads preserve valid zone names',async()=>{
 const calls=[];
 const f=createFirewall({supported:()=>true,available:async()=>true,run:async(_file,args)=>{
   calls.push(args);
   if(args.includes('--get-active-zones'))return {code:0,out:'public\n  interfaces: enp0s3\ninternal\n  sources: 192.0.2.0/24'};
   if(args.includes('--get-zones'))return {code:0,out:'public internal ;malformed'};
   return {code:0,out:'services: ssh'};
 }});
 assert.deepEqual((await f.readFirewalld(false)).zones.map(x=>x.zone),['public','internal']);
 assert.deepEqual((await f.readFirewalld(true)).zones.map(x=>x.zone),['public','internal']);
 assert.equal(calls.filter(x=>x.includes('--permanent')).length,3);
 assert.equal(calls.flat().some(x=>x.includes('malformed')),false);
});
test('AppArmor modes and fixed installed management destinations',()=>{
 assert.deepEqual(parseProfiles('{"profiles":{"app.example":"enforce","other":"complain"}}'),{profiles:[{name:'app.example',mode:'enforce'},{name:'other',mode:'complain'}],total:2});
 assert.equal(parseProfiles('<html>'),null);
 const x=chooseActions({gnome:true,flatseal:true,snapFirefox:true,edge:true},'applications');
 assert.deepEqual(x.apps,['/usr/bin/gnome-control-center','applications']);
 assert.deepEqual(x.flatseal,['/usr/bin/flatpak','run','com.github.tchx84.Flatseal']);
 assert.deepEqual(x.firefox,['/snap/bin/firefox','about:preferences#privacy']);
 assert.deepEqual(x.edge,['/usr/bin/microsoft-edge','edge://settings/privacy']);
 assert.equal(x.chrome,undefined);
});

