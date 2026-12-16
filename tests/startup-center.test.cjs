const {test}=require('node:test');
const assert=require('node:assert/strict');
const {startupCenter,startupHoldRemaining}=require('../electron/startup-center.cjs');
const outer={x:120,y:48,width:1200,height:820};
test('splash center is unchanged under symmetric framing or titlebar overlay',()=>{
  assert.deepEqual(startupCenter(outer,outer),{x:0,y:0});
  assert.deepEqual(startupCenter(outer,{x:128,y:56,width:1184,height:804}),{x:0,y:0});
});
test('the native titlebar is included and the delta converts to CSS zoom',()=>{
  assert.deepEqual(startupCenter(outer,{x:128,y:96,width:1184,height:764}),{x:0,y:-20});
  assert.deepEqual(startupCenter(outer,{x:128,y:96,width:1184,height:764},1.25),{x:0,y:-16});
});
test('unknown compositor origins and outlying measurements retain the viewport center',()=>{
  assert.deepEqual(startupCenter(outer,{x:128,y:96,width:1184,height:764},1,false),{x:0,y:0});
  assert.deepEqual(startupCenter(outer,{...outer,x:-1920}),{x:0,y:0});
  assert.deepEqual(startupCenter(outer,undefined),{x:0,y:0});
});

test('fast launch leaves 160 ms from first visible logo, slow launch waits no longer',()=>{
  assert.equal(startupHoldRemaining(400,400),160);
  assert.equal(startupHoldRemaining(400,500),60);
  assert.equal(startupHoldRemaining(400,700),0);
});

test('an unchanged maximized window uses the renderer viewport rather than an assumed content size',()=>{
  assert.deepEqual(startupCenter(outer,outer,1,true,{width:1198,height:816}),{x:1,y:2});
});
