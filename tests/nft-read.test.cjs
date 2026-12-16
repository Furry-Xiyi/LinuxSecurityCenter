'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createFirewall,commandFor}=require('../electron/firewall.cjs');
test('nft normal read is unprivileged and an empty ruleset is distinct from failure',async()=>{
 const calls=[];
 const f=createFirewall({supported:()=>true,available:async()=>true,run:async (...args)=>{
  calls.push(args);return {code:0,out:''};
 },readBackend:async()=>{throw Error('must not wait for the other firewall providers')}});
 assert.deepEqual(await f.perform('nft-list'),{outcome:'empty'});
 assert.deepEqual(calls,[['/usr/sbin/nft',['-a','list','ruleset'],12000]]);
});
test('a permission failure prompts once, and outcomes are attributed to the nft request',async()=>{
 const mocked=[{code:126,out:'',err:''},{code:127,out:'',err:'no agent'},
 {code:null,timedOut:true},{code:'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',out:'partial'},
 {code:1,err:'Invalid output'}, {code:0,out:'table inet fixture {}'},
 {code:0,out:'x'.repeat(32001)}];
 for(const [i,outcome] of ['canceled','auth','timeout','too-large','failed','ok','ok'].entries()){
  const calls=[];
  const f=createFirewall({supported:()=>true,available:async()=>true,run:async (file,args)=>{
   calls.push([file,args]);return calls.length===1?{code:1,err:'Operation not permitted'}:mocked[i];
  }});
  const result=await f.perform('nft-list',{anything:'must be ignored'});
  assert.equal(result.outcome,outcome);
  assert.deepEqual(calls,[['/usr/sbin/nft',['-a','list','ruleset']],commandFor('nft-list')]);
  if(i===6){assert.equal(result.truncated,true);assert.equal(result.details.length,32000);}
 }
});
test('UFW logging only changes a supported setting after approval, then reads the live level back',async()=>{
 let level='low',gate=true;
 const calls=[],confirmations=[];
 const f=createFirewall({supported:()=>true,available:async()=>true,readBackend:async()=>({ufw:true,firewalld:'off'}),remote:()=>false,
 confirm:async (...args)=>{confirmations.push(args);return gate;},run:async(file,args)=>{
  calls.push([file,args]);
  if(args.includes('status'))return {code:0,out:'Status: active\nLogging: '+(level==='off'?'off':'on ('+level+')')};
  level=args.at(-1);return {code:0,out:''};
 }});
 assert.equal((await f.perform('ufw-logging',{level:'high'})).outcome,'precheck');
 assert.equal((await f.perform('ufw-logging',{level:'high; ufw disable'})).outcome,'invalid');
 await f.perform('ufw-status');
 assert.equal((await f.state()).logging,'low');
 gate=false;
 assert.equal((await f.perform('ufw-logging',{level:'medium'})).outcome,'canceled');
 assert.equal(calls.length,1);
 gate=true;
 assert.equal((await f.perform('ufw-logging',{level:'medium'})).outcome,'verified');
 assert.equal((await f.state()).logging,'medium');
 assert.deepEqual(calls[1],['/usr/bin/pkexec',['--disable-internal-agent','/usr/sbin/ufw','logging','medium']]);
 assert.equal((await f.perform('ufw-logging',{level:'off'})).outcome,'verified');
 assert.equal((await f.state()).logging,'off');
 assert.equal(confirmations.length,3);
});
