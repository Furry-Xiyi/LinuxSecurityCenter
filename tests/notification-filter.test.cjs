'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scanNotificationAllowed:allow}=require('../electron/notification-filter.cjs');
test('scan notification choices actually filter results and never opt into background events',()=>{
 const choices={clean:false,detected:true,incomplete:false};
 assert.equal(allow(choices,'quick','clean'),false);
 assert.equal(allow(choices,'quick','detected'),true);
 assert.equal(allow(choices,'full','incomplete'),false);
 assert.equal(allow(choices,'monitor','detected'),false);
 assert.equal(allow(true,'monitor','detected'),true);
 assert.equal(allow(true,'monitor','clean'),false);
 assert.equal(allow(false,'full','detected'),false);
});
