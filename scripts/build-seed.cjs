// Backward-compatible validation command; the native app now reads JSON directly.
const fs=require('node:fs'),path=require('node:path');
const core=require('../miniprogram/core/ledger');
const seed=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../miniprogram/mock/ledger.json'),'utf8'));
core.validate(seed);
console.log('Local JSON validated: '+seed.history.length+' finished games. No build step required.');
