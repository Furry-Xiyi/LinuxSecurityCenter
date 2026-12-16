import messages from '../electron/messages.json';

const preferred = window.securityCenter?.locale || navigator.languages?.[0] || navigator.language;
export const locale = /^zh(?:[-_.@]|$)/i.test(preferred || '') ? 'zh-CN' : 'en-US';
const formatter = new Intl.NumberFormat(locale);
export const number = value => formatter.format(value);
export function t(source, ...args) {
  const text = locale === 'zh-CN' ? source : (messages[source] ?? source);
  return text.replace(/\{(\d+)\}/g, (token, index) => args[index] ?? token);
}
export const scanCount = value => value == null ? t('未知') : number(value);
export function scanLabel(record) {
  if (record.scope === 'common-user-paths' && (record.kind || record.label) === 'quick') return t('快速扫描 · 常用位置');
  if ((record.kind || record.label) === 'full') return t('完整扫描');
  if ((record.kind || record.label) === 'scheduled') return t('定时扫描');
  if ((record.kind || record.label) === 'monitor') return t('下载监测');
  // Read scan history from pre-localization releases without migrating its data.
  if (record.kind === 'quick' || ['quick', '快速扫描 · 下载目录', 'Quick scan · Downloads'].includes(record.label))
    return t('快速扫描 · 下载目录');
  if (record.kind === 'folder' || ['folder', '自定义扫描', 'Custom scan'].includes(record.label))
    return t('自定义扫描');
  return t('扫描记录');
}

