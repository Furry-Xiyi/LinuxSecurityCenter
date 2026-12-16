const test=require('node:test'),assert=require('node:assert/strict');
test('unlisted pages do not switch the visible NavigationView selection',async()=>{
 const {visibleNavigationPage:selection}=await import('../src/navigation-selection.js');
 const items=['home','virus','network'];
 assert.equal(selection(['home','providers'],items),'home');
 assert.equal(selection(['home','virus','providers','local-data'],items),'virus');
 assert.equal(selection(['home','virus','providers','settings','local-data'],items),'settings');
 assert.equal(selection(['home','virus','providers','network'],items),'network');
 assert.equal(selection(['untracked'],items),null);
});
