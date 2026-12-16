'use strict';

function registerWindowChrome(ipcMain,assertLocal,getWindow) {
  ipcMain.handle('security:window-action',(event,action)=>{
    assertLocal(event);
    const win=getWindow();
    if(!win||win.isDestroyed()||event.sender!==win.webContents)return false;
    switch(action) {
      case 'minimize': win.minimize();return true;
      case 'toggle-maximize': if(win.isMaximized())win.unmaximize();else win.maximize();return true;
      case 'close': win.close();return true;
      case 'is-maximized': return win.isMaximized();
      default: return false;
    }
  });
}

function bindWindowChrome(win) {
  const send=()=>{
    if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('security:window-state');
  };
  for(const event of ['maximize','unmaximize','restore','enter-full-screen','leave-full-screen'])win.on(event,send);
}
// Match the Linux Gallery shell's overlay without drawing replacement buttons.
const captionOverlay=(dark,starting=false)=>({color:starting?(dark?'#202020':'#f3f3f3'):'#00000000',symbolColor:dark?'#FFFFFF':'#000000'});
module.exports={registerWindowChrome,bindWindowChrome,captionOverlay};
