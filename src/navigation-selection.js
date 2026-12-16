/** Subpages without a menu item inherit the visible selection from their origin. */
export function visibleNavigationPage(stack, itemIds, settingsId='settings') {
  const valid=new Set(itemIds);
  for(let i=stack.length-1;i>=0;i--){
    if(stack[i]===settingsId || valid.has(stack[i]))return stack[i];
  }
  return null;
}
