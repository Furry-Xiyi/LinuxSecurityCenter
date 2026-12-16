'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {safeExclusion,exclusionArguments,normalizeExclusions,useExclusions}=require('../electron/scan-exclusions.cjs');
const {scanCommand}=require('../electron/scan.cjs');
test('accept only a single owned path in home and never allow excluding app data or a symlink',async()=>{
 const io={realpath:async x=>x.includes('link')?'/home/test/private':x,stat:async()=>({uid:1000,dev:1}),lstat:async x=>({
  uid:x.includes('foreign')?1001:1000,dev:x.includes('mount')?2:1,isSymbolicLink:()=>x.includes('link'),
  isDirectory:()=>!x.endsWith('.txt'),isFile:()=>x.endsWith('.txt')
 })};
 const check=(p,k='folder')=>safeExclusion(p,k,'/home/test','/home/test/.config/app',io);
 assert.deepEqual(await check('/home/test/Photos'),{path:'/home/test/Photos',kind:'folder'});
 assert.deepEqual(await check('/home/test/photo.txt','file'),{path:'/home/test/photo.txt',kind:'file'});
 for(const x of ['/etc','/home/test','/home/test/.config','/home/test/link','/home/test/mount','/home/test/foreign','/home/test/a/../b','/home/test/.config/app'])assert.equal(await check(x),null,x);
});
test('scanner gets exact escaped paths before the argument terminator and background modes ignore preferences',()=>{
 const matches=[{path:'/home/test/A+B',kind:'folder'},{path:'/home/test/a.txt',kind:'file'}];
 assert.deepEqual(normalizeExclusions([...matches,{path:'--infected',kind:'file'},matches[0]]),matches);
 const args=exclusionArguments(matches);
 assert.deepEqual(args,['--exclude-dir=^/home/test/A\\+B(/|$)','--exclude=^/home/test/a\\.txt$']);
 assert.deepEqual(scanCommand(['/home/test'],null,matches).args.slice(-4),[...args,'--','/home/test']);
 assert.equal(useExclusions('monitor'),false);assert.equal(useExclusions('scheduled'),false);assert.equal(useExclusions('full'),true);
});
