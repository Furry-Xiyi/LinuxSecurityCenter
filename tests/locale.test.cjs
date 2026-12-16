const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {resolveLocale,translator}=require('../electron/locale.cjs');
const {parseLastLogin}=require('../electron/probes.cjs');
const messages=require('../electron/messages.json');

test('host locale honors LC_ALL, falls back to supported English, and localizes native strings',()=>{
 assert.equal(resolveLocale({LC_ALL:'zh_CN.UTF-8',LANG:'en_US.UTF-8'}),'zh-CN');
 assert.equal(resolveLocale({LC_ALL:'en_US.UTF-8',LANG:'zh_CN.UTF-8'}),'en-US');
 assert.equal(resolveLocale({LANG:'ja_JP.UTF-8'}),'en-US');
 assert.equal(resolveLocale({},'zh-Hans-SG'),'zh-CN');
 assert.equal(translator('zh-CN')('选择要扫描的文件夹'),'选择要扫描的文件夹');
 assert.equal(translator('en-US')('选择要扫描的文件夹'),'Choose a folder to scan');
 assert.equal(translator('en-US')('没有可扫描的文件'),'No scannable files');
});

test('all app translation calls have an English entry with matching parameters',()=>{
 for(const file of ['src/App.vue','src/main.js','src/locale.js','src/Dialogs/SecurityDialog.vue','electron/main.cjs']){
  const text=fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
  for(const [,key] of text.matchAll(/\bt\('([^'\r\n]+)'/g)){
   assert.equal(typeof messages[key],'string',file+': '+key);
   const slots=s=>(s.match(/\{\d+\}/g)??[]).sort();
   assert.deepEqual(slots(messages[key]),slots(key));
  }
 }
});

test('login records are formatted from a timestamp rather than untranslated lastlog text',()=>{
 assert.equal(parseLastLogin('Username Port From Latest\nalice pts/1 ::1 Mon Dec 15 14:27:45 +0000 2025'),Date.UTC(2025,11,15,14,27,45));
 assert.equal(parseLastLogin('Username Port From Latest\nalice **Never logged in**'),null);
});

