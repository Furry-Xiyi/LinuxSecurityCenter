import { createApp, nextTick } from 'vue';
import { createI18n, i18nKey, Window, WindowSystemBackdrop } from 'winuionweb';
import { MicaBackdrop } from 'winuionweb/runtime';
import 'winuionweb/style.css';
import './style.css';
import { connectSystemAccentColorHost, createFallbackSystemAccentColorHostAdapter } from 'winuionweb/system-accent-color';

// Linux Security Center always uses WinUI's fallback, not a synthetic system accent.
const disconnectAccent = connectSystemAccentColorHost(createFallbackSystemAccentColorHostAdapter());
window.addEventListener('pagehide',e=>{if(!e.persisted)disconnectAccent();});

import App from './App.vue';
import { connectSecurityMaterials } from './windowMaterials.js';
import { locale, t } from './locale.js';
document.documentElement.lang=locale;
document.title=t('Linux 安全中心');
const startup=document.getElementById('security-startup');
startup?.setAttribute('aria-label',t('正在启动 Linux 安全中心'));
const startupError=startup?.querySelector('p');
if(startupError)startupError.textContent=t('启动未完成，请关闭窗口后重试。');
const securityApp = createApp(App).provide(i18nKey, createI18n(locale));
securityApp.component('Window', Window);
securityApp.component('Window.SystemBackdrop', WindowSystemBackdrop);
securityApp.component('MicaBackdrop', MicaBackdrop);
connectSecurityMaterials(securityApp);
securityApp.mount('#app');
// Native startup already waits for ready-to-show; a hidden window can throttle rAF.
void nextTick(() => {
  if (window.securityCenter?.startupReady) window.securityCenter.startupReady();
  else {
    const cover=document.getElementById('security-startup');
    cover?.removeAttribute('data-center-pending');
    cover?.setAttribute('data-ready','');
    setTimeout(()=>cover?.remove(),200);
  }
});
