'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const test=require('node:test');
const {join}=require('node:path');
const root=join(__dirname,'..','src');
const outline=require('../src/icons/security-icons.json');
const source=require('../src/icons/security-icon-sources.json');
test('all declared page icon roles have intrinsic Microsoft vector outlines, with distinct firewall roles',()=>{
 assert.deepEqual(Object.keys(outline),Object.keys(source));
 for(const [name,items] of Object.entries(outline)){
  assert.match(source[name],/^icons\/[a-z\d_]+_24_(regular|filled)\.svg$/);
  assert(items.length);
  for(const [d,rule] of items){assert.match(d,/^[Mm][A-Za-z\d .,\-+e]+$/);assert(['evenodd','nonzero'].includes(rule));}
 }
 const names=['network','zones','ufw','nft','interfaces','networkRules','networkAdvanced'];
 assert.equal(new Set(names.map(n=>source[n])).size,names.length);
 const views=['App.vue','SecurityCard.vue','AccountLockPanel.vue','FlatpakControlPanel.vue','Dialogs/DialogHost.vue'];
 for(const file of views){
  const data=fs.readFileSync(join(root,file),'utf8');
  for(const m of data.matchAll(/(?:<SecurityIcon\s+name="|\bicon="|\bicon:')([a-zA-Z]+)(?=["'])/g))assert(Object.hasOwn(outline,m[1]),file+': '+m[1]);
  assert(!/<FontIcon[^>]+Glyph|glyph\(0x/.test(data),file);
 }
});
