// Register ordinary control labels with the app's single WinUI ToolTipService.
const TOOLTIP = 'tooltipservice.tooltip';
const controls = [
  'button', 'a[href]', '[role="button"]', '[role="switch"]', '[role="combobox"]',
  '[role="checkbox"]', '[role="radio"]', '[role="menuitem"]',
  'label.win-radio-button', 'label.win-checkbox', '.win-textbox-field'
].join(',');
const notContent = '[aria-hidden="true"], [hidden], svg, .win-font-icon, .win-tooltip';
const relevant = controls + ',[title]';
const clean = value => (value || '').replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim();

function visibleText(node) {
  if (!node) return '';
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const parts = [];
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.parentElement?.closest(notContent)) parts.push(text.nodeValue);
  }
  return clean(parts.join(' '));
}

function getLabel(owner) {
  const referenced = (owner.getAttribute('aria-labelledby') || '').trim().split(/\s+/)
    .map(id => visibleText(owner.ownerDocument.getElementById(id))).filter(Boolean).join(' ');
  const direct = referenced || clean(owner.getAttribute('aria-label'));
  if (direct) return direct;
  if (owner.matches('.win-textbox-field')) {
    return visibleText(owner.closest('.win-textbox')?.querySelector('.win-textbox-header'))
      || clean(owner.getAttribute('placeholder'));
  }
  return visibleText(owner.querySelector('.label, .win-radio-content, .tile-inner h2') || owner);
}

export function connectControlToolTips(root) {
  const managed = new WeakMap();
  const scope = owner => root.contains(owner) || owner.closest('.win-menu-flyout, .win-content-dialog, .win-flyout, .win-combo-popup');
  function register(owner) {
    if (!scope(owner) || owner.closest('.win-tooltip,[data-app-no-tooltip]')) return;
    // The label is a larger hover target than the radio/checkbox's hidden input.
    if (owner.matches('input') && !owner.matches('.win-textbox-field')) return;
    const attached = owner.getAttribute(TOOLTIP);
    const previous = managed.get(owner);
    if (attached && attached !== previous?.text) {
      managed.delete(owner); // A package or caller provided its own tooltip.
      return;
    }
    const title = clean(owner.getAttribute('title')) || previous?.title || '';
    const label = title || (owner.matches(controls) ? getLabel(owner) : '');
    if (!label || label.length > 180) {
      if (previous && attached === previous.text) owner.removeAttribute(TOOLTIP);
      managed.delete(owner);
      return;
    }
    managed.set(owner, { title, text: label });
    if (attached !== label) owner.setAttribute(TOOLTIP, label);
  }

  function scan(tree) {
    if (tree.nodeType !== Node.ELEMENT_NODE) return;
    if (tree.matches(relevant)) register(tree);
    tree.querySelectorAll(relevant).forEach(register);
  }

  scan(root);
  const observer = new MutationObserver(records => {
    const candidates = new Set();
    for (const record of records) {
      const node = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      if (!node || node.closest('.win-tooltip')) continue;
      record.addedNodes.forEach(scan);
      const owner = node.closest(relevant);
      if (owner) candidates.add(owner);
      // Linked headers are outside the switch track; keep their updated label.
      const reference = node.closest('[id]')?.id;
      if (reference && root.contains(node)) {
        root.querySelectorAll('[aria-labelledby]').forEach(control => {
          if ((control.getAttribute('aria-labelledby') || '').split(/\s+/).includes(reference)) candidates.add(control);
        });
      }
    }
    candidates.forEach(register);
  });
  observer.observe(root.ownerDocument.body, {
    subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['aria-label','aria-labelledby','title','placeholder']
  });
  // Capture ahead of the library's document listener, including controls it
  // just rendered/reused or whose default tooltip depends on compact mode.
  const prepare = event => {
    for (const owner of event.composedPath()) {
      if (owner instanceof HTMLElement && owner.matches(relevant)) register(owner);
      if (owner === root) break;
    }
  };
  const view = root.ownerDocument.defaultView;
  view.addEventListener('pointerover', prepare, true);
  view.addEventListener('focusin', prepare, true);
  return () => {
    observer.disconnect();
    view.removeEventListener('pointerover', prepare, true);
    view.removeEventListener('focusin', prepare, true);
  };
}
