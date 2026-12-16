'use strict';
const messages=require('./messages.json');
function resolveLocale(env=process.env, fallback=Intl.DateTimeFormat().resolvedOptions().locale) {
  const system=[env.LC_ALL,env.LC_MESSAGES,env.LANGUAGE?.split(':')[0],env.LANG]
    .find(value=>value && !/^(?:C|POSIX)(?:\.|$)/i.test(value));
  return /^zh(?:[-_.@]|$)/i.test(system||fallback||'')?'zh-CN':'en-US';
}
function translator(locale) {
  return source=>locale==='zh-CN'?source:(messages[source]??source);
}
module.exports={resolveLocale,translator};

