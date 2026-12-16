'use strict';
function scanNotificationAllowed(choice,kind,outcome){
  if(['monitor','scheduled'].includes(kind))return choice===true&&outcome==='detected';
  if(choice===true)return true;
  if(!choice||typeof choice!=='object'||Array.isArray(choice))return false;
  const category=outcome==='detected'?'detected':outcome==='incomplete'?'incomplete':'clean';
  return choice[category]===true;
}
module.exports={scanNotificationAllowed};
