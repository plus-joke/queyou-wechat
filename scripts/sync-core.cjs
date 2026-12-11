// 云函数不能 require 小程序目录里的文件，所以把计分规则原样复制一份到云函数目录。
// 以 miniprogram/core/ledger.js 为唯一来源，npm test 前自动同步，避免两边逻辑漂移。
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const from = path.join(root, 'miniprogram/core/ledger.js');
const to = path.join(root, 'cloudfunctions/queyou/core/ledger.js');
const header = '// 由 scripts/sync-core.cjs 从 miniprogram/core/ledger.js 复制，请勿直接修改。\n';

const source = fs.readFileSync(from, 'utf8');
fs.mkdirSync(path.dirname(to), { recursive: true });
fs.writeFileSync(to, header + source, 'utf8');
console.log('synced core/ledger.js -> cloudfunctions/queyou/core/ledger.js');
