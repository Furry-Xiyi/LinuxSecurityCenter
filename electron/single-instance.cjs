'use strict';

// Register before reading protection settings or creating a window. Electron's
// lock is scoped to this app's stable user-data directory, not its localized name.
function installSingleInstance(app, getWindow, isReady) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return null;
  }
  let pending = false;
  const activate = () => {
    const win = getWindow();
    if (!win || win.isDestroyed() || !isReady()) {
      pending = true;
      return;
    }
    pending = false;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  };
  // Relaunch arguments are deliberately ignored: just reveal the existing app.
  app.on('second-instance', activate);
  return { windowReady() { if (pending) activate(); } };
}

module.exports = { installSingleInstance };

