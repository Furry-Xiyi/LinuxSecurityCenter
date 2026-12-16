const test=require('node:test');
const assert=require('node:assert/strict');
const {normalize,patchScan,nextScan}=require('../electron/preferences.cjs');
const {serviceArgs}=require('../electron/diagnostics.cjs');
test('old monitor settings migrate without changing defaults and new scan scopes reject an empty or arbitrary scope',()=>{
 const old=normalize({enabled:true});
 assert.deepEqual(old,{enabled:true,folder:null,scopes:['startup','programs','downloads'],cadence:'off',last:0});
 for(const invalid of [[],['/etc'],['startup','../'],null])assert.equal(patchScan(old,{scopes:invalid,cadence:'daily'},1000),null);
 assert.equal(patchScan(old,{scopes:['downloads'],cadence:'boot'},1000),null);
 const valid=patchScan(old,{scopes:['downloads','downloads'],cadence:'daily'},1000);
 assert.deepEqual(valid.scopes,['downloads']);
 assert.equal(nextScan(valid),1000+24*60*60*1000);
 assert.equal(nextScan(patchScan(valid,{scopes:['startup'],cadence:'daily'},9000)),nextScan(valid));
 assert.equal(nextScan(patchScan(valid,{scopes:['startup'],cadence:'off'},9000)),null);
});
test('automatic updates change only the installed FreshClam service through fixed argv',()=>{
 assert.deepEqual(serviceArgs(true),['/usr/bin/systemctl','enable','--now','clamav-freshclam.service']);
 assert.deepEqual(serviceArgs(false),['/usr/bin/systemctl','disable','--now','clamav-freshclam.service']);
 assert.equal(serviceArgs('disable antivirus'),null);
});

