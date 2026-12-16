const test=require('node:test');
const assert=require('node:assert/strict');
const {chooseActions,launchAction}=require('../electron/manage.cjs');
test('detects only installed tools and recognized GNOME panels',()=>{
 assert.deepEqual(chooseActions({gnome:true,gufw:true,disks:false},'Available panels:\n user-accounts\n system\n privacy\n'),{
  accounts:['/usr/bin/gnome-control-center','user-accounts'],privacy:['/usr/bin/gnome-control-center','privacy'],gufw:['/usr/bin/gufw']
 });
 assert.deepEqual(chooseActions({gnome:true},'Available panels:\n users\n'),{accounts:['/usr/bin/gnome-control-center','users']});
 assert.deepEqual(chooseActions({gnome:false},'users privacy'),{});
});
test('refuses renderer-supplied programs, options and inherited object keys',async()=>{
 for(const request of ['toString','__proto__','/usr/bin/sh','gufw --flag',{},null])assert.deepEqual(await launchAction(request),{outcome:'unavailable'});
});
test('family entry opens only the installed fixed parental-controls executable',()=>{
 assert.deepEqual(chooseActions({family:true}).family,['/usr/bin/malcontent-control']);
 assert.equal(chooseActions({family:false}).family,undefined);
});
