'use strict';
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const { watch } = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const run = promisify(execFile);

const appKitWallpaper = [
  "ObjC.import('AppKit')",
  "function run(argv) {",
  "  var wanted = String(argv[0]); var screens = $.NSScreen.screens; var ws = $.NSWorkspace.sharedWorkspace;",
  "  for (var i = 0; i < Number(screens.count); i++) {",
  "    var s = screens.objectAtIndex(i);",
  "    var id = s.deviceDescription.objectForKey('NSScreenNumber');",
  "    if (String(ObjC.unwrap(id)) !== wanted && (wanted !== 'primary' || i !== 0)) continue;",
  "    var url = ws.desktopImageURLForScreen(s);",
  "    var p = ObjC.unwrap(url.path);",
  "    if (typeof p === 'string' && p.length) return p;",
  "  }",
  "  return '';",
  "}"
].join('\n');

const fitModes = { zoom: 'cover', scaled: 'contain', stretched: 'stretch', centered: 'center', wallpaper: 'tile', spanned: 'cover' };
function gsettingsValue(output) {
  const raw = output.trim();
  const m = /^(['"])([\s\S]*)\1$/.exec(raw);
  return m ? m[2].replace(/\\(['"\\])/g, '$1') : '';
}
function localPicture(uri) {
  try {
    const value = new URL(uri);
    if (value.protocol !== 'file:' || (value.hostname && value.hostname !== 'localhost') || value.search || value.hash) return null;
    return fileURLToPath(value);
  } catch { return null; }
}
async function sourceFor(platform, display, dark, command = run, environment = process.env) {
  const query = async (bin, args) => {
    try { return (await command(bin, args, { timeout: 2200, maxBuffer: 8192, encoding: 'utf8' })).stdout.trim(); }
    catch { return ''; }
  };
  if (platform === 'darwin') {
    const filename = await query('/usr/bin/osascript', ['-l', 'JavaScript', '-e', appKitWallpaper, String(display)]);
    return filename && path.isAbsolute(filename) ? { filename, Fit: 'cover' } : null;
  }
  if (platform !== 'linux' || !/(?:^|:)(?:gnome|ubuntu|pop)(?:$|:)/i.test(environment.XDG_CURRENT_DESKTOP || '')) return null;
  const colorSchema = 'org.gnome.desktop.background';
  const get = async key => gsettingsValue(await query('gsettings', ['get', colorSchema, key]));
  const [options, primary, darkUri, baseUri, appearance] = await Promise.all([
    get('picture-options'), get('primary-color'), get('picture-uri-dark'), get('picture-uri'),
    query('gsettings', ['get', 'org.gnome.desktop.interface', 'color-scheme']),
  ]);
  // The system selects the visible wallpaper independently of in-app tint.
  const desktopDark = appearance ? gsettingsValue(appearance) === 'prefer-dark' : dark;
  if (options === 'none') return null;
  const filename = (desktopDark ? localPicture(darkUri) : null) || localPicture(baseUri);
  const Fill = /^#[\da-f]{6}$/i.test(primary) ? primary : undefined;
  return filename ? { filename, Fit: fitModes[options] || 'cover', Spanned: options === 'spanned', Fill } : null;
}

/** Main process only. Renderer receives image bytes, never wallpaper paths or filesystem access. */
function createMicaWallpaperReader({ nativeImage, screen, platform = process.platform, knowsGlobalWindowOrigin = true }) {
  const sources = new Map(), pictures = new Map();
  let nextRevision = 0;
  let currentFile, fileWatcher, notify, pending, children = [];
  const changed = () => {
    sources.clear();
    if (!notify) return;
    clearTimeout(pending);
    pending = setTimeout(() => { pending = undefined; notify?.(); }, 130);
    pending.unref?.();
  };
  const watchFile = filename => {
    if (!notify || currentFile === filename) return;
    fileWatcher?.close();
    fileWatcher = undefined;
    currentFile = filename;
    if (!filename) return;
    try {
      // GNOME can replace the file atomically without changing its settings URI.
      fileWatcher = watch(path.dirname(filename), { persistent: false }, (_type, leaf) => {
        if (!leaf || leaf.toString() === path.basename(filename)) changed();
      });
      fileWatcher.on('error', () => { fileWatcher?.close(); fileWatcher = undefined; currentFile = undefined; });
    } catch { currentFile = undefined; /* Periodic refresh still checks the file. */ }
  };
  const retained = (cache, key, value, max) => { cache.set(key, value); if (cache.size > max) cache.delete(cache.keys().next().value); return value; };
  async function loadPicture(source) {
    const absolute = source.filename;
    const namedImage = /\.(?:png|jpe?g|webp|bmp|gif|heic|heif|tiff?)$/i.test(absolute);
    const stat = await fs.stat(absolute);
    if (!stat.isFile() || stat.size > 80 * 1024 * 1024) return null;
    const key = JSON.stringify([absolute, stat.dev, stat.ino, stat.mtimeMs, stat.ctimeMs, stat.size]);
    return pictures.get(key) || retained(pictures, key, (async () => {
      let bitmap;
      if (namedImage) {
        bitmap = nativeImage.createFromPath(absolute);
      } else {
        // GNOME can store a JPEG or PNG at an extensionless path.
        // Check the signature before passing an unexpected filename to the image decoder.
        const file = await fs.open(absolute, 'r');
        try {
          const info = await file.stat();
          if (!info.isFile() || info.size < 8 || info.size > 80 * 1024 * 1024 || info.size !== stat.size || info.mtimeMs !== stat.mtimeMs || info.ino !== stat.ino || info.dev !== stat.dev) return null;
          const header = Buffer.alloc(8);
          const { bytesRead } = await file.read(header, 0, header.length, 0);
          if (bytesRead !== header.length) return null;
          const png = header.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
          const jpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
          if (!png && !jpeg) return null;
          const bytes = Buffer.alloc(info.size);
          let offset = 0;
          while (offset < bytes.length) {
            const { bytesRead: count } = await file.read(bytes, offset, bytes.length - offset, offset);
            if (!count) return null;
            offset += count;
          }
          bitmap = nativeImage.createFromBuffer(bytes);
        } finally { await file.close(); }
      }
      // AppKit can point at a HEIC wallpaper Electron cannot decode. Use the still image, not a screen capture.
      if (bitmap.isEmpty() && platform === 'darwin') {
        const os = require('node:os');
        const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'winui-mica-'));
        const file = path.join(tmp, 'wallpaper.png');
        try {
          await run('/usr/bin/sips', ['-Z', '1600', '-s', 'format', 'png', absolute, '--out', file], { timeout: 5000, maxBuffer: 8192 });
          bitmap = nativeImage.createFromPath(file);
        } finally { await fs.rm(file, { force: true }); await fs.rmdir(tmp); }
      }
      if (bitmap.isEmpty()) return null;
      const size = bitmap.getSize();
      if (size.width <= 0 || size.height <= 0) return null;
      if (Math.max(size.width, size.height) > 1600) bitmap = bitmap.resize(size.width > size.height ? { width: 1600 } : { height: 1600 });
      const encoded = bitmap.toJPEG(86);
      return encoded.length ? { Image: 'data:image/jpeg;base64,' + encoded.toString('base64'), Revision: String(++nextRevision) } : null;
    })().catch(() => null), 8);
  }
  const spannedWindow = new WeakMap();
  const measure = win => {
    const content = win.getContentBounds(), current = screen.getDisplayMatching(win.getBounds());
    let box = current.bounds;
    if (spannedWindow.get(win)) {
      const displays = screen.getAllDisplays().map(item => item.bounds);
      const x = Math.min(...displays.map(r => r.x)), y = Math.min(...displays.map(r => r.y));
      box = { x, y, width: Math.max(...displays.map(r => r.x + r.width)) - x, height: Math.max(...displays.map(r => r.y + r.height)) - y };
    }
    const zoom = win.webContents.getZoomFactor() || 1;
    const rectangle = r => ({ X: r.x, Y: r.y, Width: r.width, Height: r.height });
    return { Display: rectangle(box), Content: rectangle(content),
      Origin: knowsGlobalWindowOrigin ? 'Known' : 'Unknown', ZoomFactor: zoom };
  };
  const read = async (win, theme, knownRevision) => {
    if (platform !== 'darwin' && platform !== 'linux') return null;
    try {
      const content = win.getContentBounds(), current = screen.getDisplayMatching(win.getBounds());
      // Chromium and NSScreen use the native display ID on macOS.
      const display = current.id, dark = theme === 'Dark';
      const id = platform === 'darwin' ? display : 'desktop';
      const key = platform === 'linux' ? id : id + ':' + dark;
      let selection = sources.get(key);
      if (!selection || Date.now() - selection.time > 3500)
        selection = retained(sources, key, { time: Date.now(), value: sourceFor(platform, id, dark) }, 16);
      let source = await selection.value;
      if (!source && platform === 'darwin' && screen.getAllDisplays().length === 1) source = await sourceFor(platform, 'primary', dark);
      if (platform === 'linux') watchFile(source?.filename);
      if (!source) return null;
      const pixels = await loadPicture(source);
      if (!pixels || win.isDestroyed()) return null;
      spannedWindow.set(win, !!source.Spanned);
      const Geometry = measure(win);
      const { X: x, Y: y, Width: width, Height: height } = Geometry.Display;
      const zoom = Geometry.ZoomFactor;
      return { Geometry, Revision: pixels.Revision, ...(knownRevision !== pixels.Revision ? { Image: pixels.Image } : {}),
        X: (x - content.x) / zoom, Y: (y - content.y) / zoom,
        Width: width / zoom, Height: height / zoom, Fit: source.Fit, Fill: source.Fill };
    } catch { return null; }
  };
  read.Measure = measure;
  read.Watch = listener => {
    if (platform !== 'linux' || !/(?:^|:)(?:gnome|ubuntu|pop)(?:$|:)/i.test(process.env.XDG_CURRENT_DESKTOP || '')) return () => {};
    notify = listener;
    for (const args of [['monitor', 'org.gnome.desktop.background'], ['monitor', 'org.gnome.desktop.interface', 'color-scheme']]) {
      const child = spawn('gsettings', args, { stdio: ['ignore', 'pipe', 'ignore'] });
      child.on('error', () => {}); // Fall back to refreshing on a timer.
      child.stdout.on('data', changed);
      children.push(child);
    }
    return () => {
      notify = undefined;
      clearTimeout(pending);
      fileWatcher?.close();
      fileWatcher = undefined;
      currentFile = undefined;
      for (const child of children) child.kill();
      children = [];
    };
  };
  return read;
}

// Movement is replaceable state. Limit IPC to one in-flight position, and
// replace any pending position instead of asking the renderer to replay it.
function createWallpaperPlacementMailbox(send) {
  let sequence=0, inflight=0, latest;
  const flush=()=>{
    if (inflight || latest===undefined) return;
    const value=latest; latest=undefined;
    inflight=++sequence;
    send(value,inflight);
  };
  return {
    offer(value) { latest=value; flush(); },
    ack(ticket) { if (ticket!==inflight||!inflight) return; inflight=0; flush(); },
    reset() { latest=undefined; inflight=0; },
  };
}
module.exports = { createWallpaperPlacementMailbox, createMicaWallpaperReader, gsettingsValue, sourceFor };

