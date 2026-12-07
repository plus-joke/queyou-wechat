// Node-only adapter for tests of the native packaged JSON file reader.
const fs=require('node:fs'),path=require('node:path');
module.exports=()=>({readFileSync(file,encoding){if(file!=='mock/ledger.json')throw Error('Unexpected package file: '+file);return fs.readFileSync(path.resolve(__dirname,'../miniprogram',file),encoding);}});
