const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=readFileSync(join(__dirname,'../electron/preload.cjs'),'utf8');

function startupFixture() {
  let handler, next=0;
  const paints=[],timers=new Map(),style=new Map(),sent=[],frames=[];
  const cover={style:{setProperty:(k,v)=>style.set(k,v)},setAttribute(){},querySelector(){return {};},
    removeAttribute:key=>{if(key==='data-center-pending')paints.push(Object.fromEntries(style))}};
  runInNewContext(source,{
    require:()=>({contextBridge:{exposeInMainWorld(){}},ipcRenderer:{send:(channel)=>sent.push(channel),on:(channel,fn)=>{if(channel==='security:startup-center')handler=fn;}}}),
    process:{argv:[],isMainFrame:true},location:{protocol:'file:'},document:{documentElement:{},getElementById:()=>cover},
    requestAnimationFrame:fn=>frames.push(fn),
    setTimeout:fn=>{timers.set(++next,fn);return next},clearTimeout:id=>timers.delete(id),
  });
  return {paints, style, sent, paint:()=>{for(const fn of frames.splice(0))fn()}, report:value=>handler({},value),timeOut:()=>{for(const fn of [...timers.values()])fn()}};
}
test('native correction is present before the first logo frame and later frames cannot jump',()=>{
  const f=startupFixture();
  assert.deepEqual(f.paints,[]);
  f.report({x:0,y:-16});f.report({x:8,y:0});f.timeOut();
  assert.deepEqual(f.paints,[{'--startup-center-x':'0px','--startup-center-y':'-16px'}]);
  assert.equal(f.style.get('--startup-center-y'),'-16px');
});
test('the native show gates the logo and reports the first painted frame just once',()=>{
  const f=startupFixture();
  f.report({x:0,y:200});f.timeOut();
  assert.deepEqual(f.paints,[]);
  f.report({x:0,y:0});
  assert.deepEqual(f.sent,[]);
  f.paint();
  assert.deepEqual(f.sent,[]);
  f.paint();f.timeOut();
  assert.deepEqual(f.sent,['security:startup-logo-visible']);
  f.report({x:0,y:-16});
  assert.deepEqual(f.paints,[{'--startup-center-x':'0px','--startup-center-y':'0px'}]);
});
