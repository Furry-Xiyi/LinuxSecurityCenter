'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {registerWindowChrome,bindWindowChrome}=require('../electron/window-chrome.cjs');

test('the WinUI caption invokes only checked local window actions and tracks native maximize state',()=>{
  const win=new EventEmitter(),calls=[];
  let checked=0,maximized=false,handler;
  const sender={isDestroyed:()=>false,send:channel=>calls.push(channel)};
  Object.assign(win,{
    webContents:sender,isDestroyed:()=>false,isMaximized:()=>maximized,
    minimize:()=>calls.push('minimize'),close:()=>calls.push('close'),
    maximize:()=>{maximized=true;win.emit('maximize')},
    unmaximize:()=>{maximized=false;win.emit('unmaximize')},
  });
  registerWindowChrome({handle:(key,fn)=>{assert.equal(key,'security:window-action');handler=fn}},
    event=>{checked++;if(!event.local)throw Error('unauthorized')},()=>win);
  bindWindowChrome(win);
  const e={local:true,sender};
  assert.equal(handler(e,'minimize'),true);
  assert.equal(handler(e,'is-maximized'),false);
  assert.equal(handler(e,'toggle-maximize'),true);
  assert.equal(handler(e,'is-maximized'),true);
  assert.equal(handler(e,'toggle-maximize'),true);
  assert.equal(handler(e,'is-maximized'),false);
  assert.equal(handler(e,'invented-action'),false);
  assert.equal(handler({local:true,sender:{}},'close'),false);
  assert.throws(()=>handler({local:false,sender},'close'),/unauthorized/);
  assert.equal(handler(e,'close'),true);
  assert.equal(checked,10);
  assert.deepEqual(calls,['minimize','security:window-state','security:window-state','close']);
});

test('Linux overlay leaves system height alone and keeps native buttons readable in both themes',()=>{
  const {captionOverlay}=require('../electron/window-chrome.cjs');
  assert.deepEqual(captionOverlay(true,true),{color:'#202020',symbolColor:'#FFFFFF'});
  assert.deepEqual(captionOverlay(false,true),{color:'#f3f3f3',symbolColor:'#000000'});
  assert.deepEqual(captionOverlay(false),{color:'#00000000',symbolColor:'#000000'});
});
