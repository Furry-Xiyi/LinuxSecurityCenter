const { test }=require('node:test');
const assert=require('node:assert/strict');
const {rootEncryption,parseScan,probe}=require('../electron/probes.cjs');
const meta={label:'测试',started:1000,finished:2400};
test('finds encryption beneath an LVM layer and never treats a missing root as unencrypted',()=>{
 const root={type:'lvm',mountpoints:['/']};
 assert.equal(rootEncryption([{type:'crypt',children:[root]}]),'on');
 assert.equal(rootEncryption([{type:'part',mountpoints:['/']}]),'off');
 assert.equal(rootEncryption([{type:'crypt',mountpoints:['/home']}]),null);
});
test('a clean result requires successful scanning of at least one file',()=>{
 assert.equal(parseScan({code:0,out:'Scanned files: 2\nInfected files: 0'},meta).outcome,'clean');
 for(const sample of [{code:2,out:'Scanned files: 0\nInfected files: 0'},{code:0,out:'Scanned files: 0\nInfected files: 0\nTotal errors: 1'},{code:2,out:'Scanned files: 2\nInfected files: 0'},{code:'ENOENT',out:''},{code:0,out:'Scanned files: 2\nInfected files: 0\nTotal errors: 1'}])
   assert.equal(parseScan(sample,meta).outcome,'incomplete');
});
test('counts a successful scan of no files as no-files, never clean',()=>{
 assert.equal(parseScan({code:0,out:'Scanned files: 0\nInfected files: 0'},meta).outcome,'no-files');
});
test('an infected scan stays flagged, while only totals are retained',()=>{
 const r=parseScan({code:1,out:'/very/private/location: Win.Test FOUND\nScanned files: 1\nInfected files: 1'},meta);
 assert.equal(r.outcome,'detected');assert.equal(r.infected,1);assert.equal(r.files,1);assert.doesNotMatch(JSON.stringify(r),/private/);
});
test('reads actual Linux probe output with graceful unavailable results',async()=>{
 const r=await probe();assert.ok(r.distro);assert.ok(r.checked);assert.ok(r.kernel);
 assert.ok(['on','off','unknown'].includes(r.fw));assert.ok(['configured','disabled','unknown'].includes(r.ufw));
});

test('battery and time sync reports distinguish unavailable from absent and verified',async()=>{
  const {powerStatus,timeSyncStatus}=require('../electron/probes.cjs');
  const names=async()=>['AC','BAT0'];
  assert.deepEqual(await powerStatus(names,async p=>p.includes('BAT0')?'Battery':'Mains'),{state:'present',count:1});
  assert.deepEqual(await powerStatus(async()=>['AC'],async()=>null),{state:'unknown',count:0});
  assert.deepEqual(await powerStatus(async()=>['AC'],async()=>'Mains'),{state:'absent',count:0});
  assert.equal(timeSyncStatus({code:1,out:'yes'}),'unknown');
  assert.equal(timeSyncStatus({code:0,out:'yes'}),'yes');
});
