// 房主标识、真实小程序码、复制内容是可读文本 —— 三条界面约定的回归测试。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../miniprogram');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const view = require(path.join(root, 'utils/ledger-view'));
const share = require(path.join(root, 'utils/share'));
const invitation = require(path.join(root, 'utils/invitation'));

const room = {
  id: 'r1', code: '628019', name: '周五小聚', status: 'active', hostId: 'openid-a', hostName: '阿青',
  createdAt: '2026-12-11T10:00:00.000Z', endedAt: null, version: 0,
  players: [
    { id: 'p0', name: '阿青', userId: 'openid-a', color: 'green' },
    { id: 'p1', name: '小满', userId: 'openid-b', color: 'amber' },
    { id: 'p2', name: '', userId: null, color: 'blue' },
    { id: 'p3', name: '', userId: null, color: 'rose' }
  ],
  records: []
};

test('牌桌、大厅、换人页、加入页都标出谁是房主', () => {
  const mine = view.room(room, { id: 'openid-a', name: '阿青' });
  assert.equal(mine.hostName, '阿青');
  assert.equal(mine.isHost, true, '自己开的桌要能认出来');
  assert.equal(mine.players.find((p) => p.id === 'p0').host, true);
  assert.equal(mine.players.find((p) => p.id === 'p1').host, false);

  const guest = view.room(room, { id: 'openid-b', name: '小满' });
  assert.equal(guest.hostName, '阿青', '别人进来也要看到房主名字');
  assert.equal(guest.isHost, false);

  // 老数据没有 hostName 时用房主座位上的名字兜底
  const legacy = view.room({ ...room, hostName: '' }, { id: 'openid-a' });
  assert.equal(legacy.hostName, '阿青');

  assert.match(read('pages/detail/detail.wxml'), /房主 \{\{room\.hostName\}\}/);
  assert.match(read('pages/detail/detail.wxml'), /class="host-tag">房主</);
  assert.match(read('pages/index/index.wxml'), /item\.isHost\?'我的桌':'房主 '\+item\.hostName/);
  assert.match(read('pages/players/players.wxml'), /class="host-tag">房主</);
  assert.match(read('pages/join/join.wxml'), /房主 \{\{room\.hostName\}\}/);
  assert.match(read('pages/create/create.wxml'), /你就是这桌的房主/);
  assert.match(read('app.wxss'), /\.host-tag\{/);
});

test('小程序码是云函数真生成的，页面里不再有占位图', () => {
  const fn = fs.readFileSync(path.resolve(__dirname, '../cloudfunctions/queyou/index.js'), 'utf8');
  assert.match(fn, /wxacode\.getUnlimited/, '调用微信官方接口生成小程序码');
  assert.match(fn, /const scene = 'room=' \+ code/, 'scene 只带房间号，落地页自己解析');
  assert.match(fn, /page: 'pages\/join\/join'/, '扫码直接落到加入页');
  assert.match(fn, /cloud\.uploadFile/, '生成的图存进云存储');
  assert.match(fn, /envVersion/, '未发布时降级到体验版/开发版');

  for (const file of ['pages/detail/detail.wxml', 'pages/join/join.wxml']) {
    assert.doesNotMatch(read(file), /minicode-placeholder/, file + ' 不能再引用占位图');
    assert.match(read(file), /src="\{\{codeImage\}\}"/, file + ' 用真实码图');
    assert.match(read(file), /code-fallback/, file + ' 生成失败要有可点的兜底');
  }
  assert.equal(fs.existsSync(path.join(root, 'assets/minicode-placeholder.png')), false, '占位图文件已删除');

  const mixin = read('utils/code-preview.js');
  assert.match(mixin, /rooms\.wxacode/);
  assert.match(mixin, /codeError/);
  assert.match(read('services/rooms.js'), /wx\.setStorageSync\(CODE_CACHE/, '按房间号缓存，避免每次重生成');
});

test('复制出来的是能直接看懂的一段话，不是 JSON', () => {
  const text = share.inviteText(room);
  assert.match(text, /房间号 628019/);
  assert.match(text, /周五小聚/);
  assert.match(text, /已入座 2\/4/);
  assert.match(text, /打开雀友记小程序/);
  assert.doesNotMatch(text, /[{}]/, '不能出现 JSON 花括号');
  assert.doesNotMatch(text, /queyou-invite:/, '不能是内部口令格式');

  // 朋友把整段文字粘回来，也能认出房间号
  assert.deepEqual(share.parseToken(text), { type: 'code', code: '628019' });
  assert.deepEqual(invitation.parse(text), { code: '628019' });
  assert.deepEqual(share.parseToken('房间号：628019，快来'), { type: 'code', code: '628019' });
  // 11 位手机号里不能抠出 6 位当房间号
  assert.throws(() => share.parseToken('手机 13800001234 那个'), /未识别/);

  const detail = read('pages/detail/detail.js');
  assert.match(detail, /share\.inviteText/);
  assert.doesNotMatch(detail, /inviteToken\(this\.invitation\)/);
  assert.match(read('pages/detail/detail.wxml'), /复制房间号/);
  assert.match(read('utils/share.js'), /不再把整份邀请 JSON 塞进 URL/);
});

test('云函数调用失败时直接说出原因，不笼统报「云端连接失败」', () => {
  const { describeFail } = require(path.join(root, 'services/rooms'));

  assert.match(describeFail(-501000, 'cloud.callFunction:fail Error: errCode: -501000 | errMsg: [ResourceNotFound.FunctionName]'), /还没部署/);
  assert.match(describeFail(-601001, 'cloud.callFunction:fail Error: errCode: -601001 | errMsg: env check invalid be filterd'), /环境对不上/);
  assert.match(describeFail(-404011, 'cloud.callFunction:fail Error: errCode: -404011 cloud function execution error'), /运行报错/);
  assert.match(describeFail(-504003, 'cloud.callFunction:fail Error: Invoking task timed out after 3.0 seconds'), /超时/);
  assert.match(describeFail(-604101, 'cloud.callFunction:fail Error: errCode: -604101 no permission'), /权限不足/);

  // 兜底也必须带上错误码，否则线上没法定位
  assert.match(describeFail(-99999, 'boom'), /错误码 -99999/);
  assert.match(describeFail(undefined, ''), /错误码 未知/);

  // 原始 errMsg 要打到控制台
  assert.match(read('services/rooms.js'), /console\.error\('\[queyou\] 云函数调用失败'/);
});

test('云函数声明了小程序码的 openapi 权限，-604101 会给出可执行提示', () => {
  // 缺 config.json 时 wxacode.getUnlimited 一律返回 -604101，码永远出不来
  const configPath = path.resolve(__dirname, '../cloudfunctions/queyou/config.json');
  assert.ok(fs.existsSync(configPath), '云函数目录必须有 config.json 声明 openapi 权限');
  const conf = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.ok(conf.permissions && Array.isArray(conf.permissions.openapi), 'config.json 要写 permissions.openapi');
  assert.ok(conf.permissions.openapi.includes('wxacode.getUnlimited'), '必须声明 wxacode.getUnlimited');

  const fn = fs.readFileSync(path.resolve(__dirname, '../cloudfunctions/queyou/index.js'), 'utf8');
  assert.match(fn, /-604101/, '云函数要能翻译 -604101');
  assert.match(fn, /小程序码生成失败：/, '生成码失败不能用「保存失败」的说法');
  assert.doesNotMatch(fn, /throw new Error\(lastError\)/, '要保留原始错误对象，才能拿到 errCode');
});
