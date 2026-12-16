'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {installSingleInstance}=require('../electron/single-instance.cjs');

function fixture(lock=true) {
  const calls=[],app=new EventEmitter();
  app.requestSingleInstanceLock=()=>{calls.push('lock');return lock;};
  app.quit=()=>calls.push('quit');
  return {app,calls};
}
test('a second process exits before looking for a window or registering handlers',()=>{
  const {app,calls}=fixture(false);
  assert.equal(installSingleInstance(app,()=>{throw Error('not reached');},()=>false),null);
  assert.equal(app.listenerCount('second-instance'),0);
  assert.deepEqual(calls,['lock','quit']);
});
test('launches during startup coalesce and focus the first window once ready',()=>{
  const {app,calls}=fixture();
  let win=null,ready=false;
  const session=installSingleInstance(app,()=>win,()=>ready);
  app.emit('second-instance');
  win={isDestroyed:()=>false,isMinimized:()=>false,isVisible:()=>true,focus:()=>calls.push('focus')};
  app.emit('second-instance');
  assert.deepEqual(calls,['lock']);
  ready=true;session.windowReady();session.windowReady();
  assert.deepEqual(calls,['lock','focus']);
});
test('handles an existing minimized or hidden window without opening another one',()=>{
  const {app,calls}=fixture();
  const win={isDestroyed:()=>false,isMinimized:()=>true,isVisible:()=>false,
    restore:()=>calls.push('restore'),show:()=>calls.push('show'),focus:()=>calls.push('focus')};
  const session=installSingleInstance(app,()=>win,()=>true);
  session.windowReady();
  app.emit('second-instance',{},['--some-launch-argument']);
  assert.deepEqual(calls,['lock','restore','show','focus']);
});

