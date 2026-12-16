import { createAcrylicMaterialLayer, createAcrylicMaterialStyle } from 'winuionweb/api';
import { createBrowserSystemBackdropHostAdapter, createWallpaperMicaHostAdapter } from 'winuionweb/windowing';
import { systemBackdropHostAdapterKey } from 'winuionweb/windowing';

export function connectSecurityMaterials(app, owner = window) {
  const bridge = owner.securityCenter?.materials;
  if (!bridge) return;
  const browser = createBrowserSystemBackdropHostAdapter(owner);
  const acrylicLayers = new WeakMap();
  const clear = (element) => { acrylicLayers.get(element)?.dispose(); acrylicLayers.delete(element); };
  const base = {
    ...browser,
    async GetCapabilities(target) {
      if (target.Kind !== 'Window') return browser.GetCapabilities(target);
      const info = await bridge.Capabilities();
      return {
        NativeSystemBackdrop: info.mica || info.acrylic,
        SupportedMaterials: [...(info.mica ? ['Mica'] : []), ...(info.acrylic ? ['DesktopAcrylic'] : [])],
        SupportedMicaKinds: ['Base', 'BaseAlt'], SupportedDesktopAcrylicKinds: ['Base'],
      };
    },
    async ApplyBackdrop(target, backdrop, policy) {
      if (target.Kind !== 'Window') return backdrop === null;
      const kind = !backdrop ? 'none' : backdrop.Type === 'Mica' ? backdrop.Kind === 'BaseAlt' ? 'tabbed' : 'mica' : 'acrylic';
      const visible = policy.IsInputActive && policy.IsTransparencyEnabled && !policy.IsHighContrast && !policy.IsEnergySaverEnabled;
      const applied = await bridge.Apply(kind, policy.Theme, visible);
      if (!applied || !visible || backdrop?.Type !== 'DesktopAcrylic') clear(target.Content);
      else {
        // The native window supplies the blur. Use only the WinUI brush's overlay layers.
        const style = createAcrylicMaterialStyle({ theme: policy.Theme, source: 'Background', kind: 'Base', variant: 'Base',
          tintOpacity: backdrop.TintOpacity, tintLuminosityOpacity: backdrop.LuminosityOpacity, tintColor: backdrop.TintColor });
        const layer = acrylicLayers.get(target.Content);
        if (layer) layer.update(style);
        else acrylicLayers.set(target.Content, createAcrylicMaterialLayer(target.Content, style));
      }
      return applied;
    },
  };
  if (bridge.Platform === 'win32') {
    app.provide(systemBackdropHostAdapterKey, base);
    return;
  }
  const cache = new Map();
  const adapter = createWallpaperMicaHostAdapter(base, {
    CompositorMotion: bridge.Platform === 'linux',
    async Read(_target, theme) {
      const old = cache.get(theme);
      const frame = await bridge.Read(theme, old?.Revision);
      const Image = frame?.Image ?? (old?.Revision === frame?.Revision ? old?.Image : undefined);
      if (!frame || !Image) { cache.delete(theme); return null; }
      const next = { ...frame, Image };
      cache.set(theme, next);
      return next;
    },
    SubscribeGeometry(_target, listener) { return bridge.SubscribeGeometry?.(listener) ?? (() => {}); },
    Subscribe(_target, listener) {
      const stop = bridge.Subscribe(listener);
      const timer = owner.setInterval(listener, 3600);
      owner.document.addEventListener('visibilitychange', listener);
      return () => { stop(); owner.clearInterval(timer); owner.document.removeEventListener('visibilitychange', listener); };
    },
  });
  app.provide(systemBackdropHostAdapterKey, adapter);
}

