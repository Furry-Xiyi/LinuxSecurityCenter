import pathsByName from './security-icons.json';

// Expander's documented HeaderIcon string accepts a vector. Only the
// vendored outlines and fixed semantic keys can reach its markup slot.
export function securityIconMarkup(name,size=18){
  if(!Object.hasOwn(pathsByName,name)||!Number.isInteger(size)||size<8||size>48)return '';
  const outline=pathsByName[name].map(([d,rule])=>'<path d="'+d+'" fill-rule="'+rule+'"/>').join('');
  return '<svg class="security-icon" data-security-icon="'+name+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">'+outline+'</svg>';
}
