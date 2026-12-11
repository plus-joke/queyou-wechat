const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const core = require('../miniprogram/core/ledger');
const share = require('../miniprogram/utils/share');
const invitation = require('../miniprogram/utils/invitation');
const cloudShare = require('../miniprogram/services/cloud-share');
const seed = require('../miniprogram/mock/ledger.json');
const root = path.resolve(__dirname, '../miniprogram');

// cloud-mock.cjs 通过拦截 global.wx 赋值注入 wx.cloud，这里需先给 wx 赋值
global.wx = { setStorageSync() {}, getStorageSync() { return ''; }, showToast() {} };
const room = core.hydrate(seed).history[0];
const profile = { id: 'demo', name: '阿青' };

test('share helpers build titles, paths and tokens that round-trip', () => {
  const title = share.gameTitle(room, profile);
  assert.match(title, /雀友记/);
  assert.match(title, /阿青/);
  assert.match(title, /局/);

  const gamePath = share.gamePath('abc123');
  assert.equal(gamePath, '/pages/share/share?id=abc123');
  assert.equal(share.invitePath(room, null), '/pages/index/index?room=' + room.code);

  const gameToken = share.gameToken('abc123');
  assert.deepEqual(share.parseToken(gameToken), { type: 'game', shareId: 'abc123' });

  const invite = { kind: 'queyou-local-invite', version: 1, room: { code: room.code } };
  const inviteToken = share.inviteToken(invite);
  assert.deepEqual(share.parseToken(inviteToken), { type: 'invite', code: room.code, invite });
  assert.deepEqual(share.parseToken(room.code), { type: 'code', code: room.code });
  assert.throws(() => share.parseToken('queyou-share:'), /不完整/);
  assert.throws(() => share.parseToken('random text'), /未识别/);
});

test('invitation.parse accepts share tokens without breaking existing formats', () => {
  assert.deepEqual(invitation.parse(share.gameToken('xyz')), { shareId: 'xyz' });
  assert.deepEqual(invitation.parse('queyou-local:202688'), { code: '202688' });
  assert.equal(invitation.parse('https://x/y?code=123456').code, '123456');
});

test('game share snapshot keeps only public fields and survives create/get', async () => {
  const snapshot = cloudShare.publicRoom(room, profile);
  assert.equal(snapshot.players.length, room.players.filter((p) => p.name).length);
  assert.ok(snapshot.records.length > 0);
  assert.ok(!('_openid' in snapshot));
  assert.ok(!Object.values(snapshot).some((v) => v && typeof v === 'object' && v._openid));

  const id = await cloudShare.createGame(room, profile);
  assert.match(id, /^share-/);
  const loaded = await cloudShare.getGame(id);
  assert.equal(loaded.type, 'game');
  assert.equal(loaded.owner.name, profile.name);
  assert.equal(loaded.room.code, room.code);
  assert.equal(loaded.room.records.length, snapshot.records.length);
  assert.equal(loaded.expiresAt, new Date(Date.parse(loaded.createdAt) + cloudShare.TTL_DAYS * 86400000).toISOString());
  await assert.rejects(cloudShare.getGame('missing'), /不存在/);
});

test('share entry points exist on index, detail and share pages', () => {
  const index = fs.readFileSync(path.join(root, 'pages/index/index.js'), 'utf8');
  const detail = fs.readFileSync(path.join(root, 'pages/detail/detail.js'), 'utf8');
  const sharePage = fs.readFileSync(path.join(root, 'pages/share/share.js'), 'utf8');
  const join = fs.readFileSync(path.join(root, 'pages/join/join.js'), 'utf8');
  assert.match(index, /onShareAppMessage/);
  assert.match(index, /onShareTimeline/);
  assert.match(detail, /onShareTimeline/);
  assert.match(detail, /openGameShare/);
  assert.match(sharePage, /getGame/);
  assert.match(sharePage, /onShareTimeline/);
  assert.match(join, /pasteToken/);
  const manifest = require(path.join(root, 'app.json'));
  assert.ok(manifest.pages.includes('pages/share/share'));
});

test('home page never forces auth or redirects before user browses', () => {
  const index = fs.readFileSync(path.join(root, 'pages/index/index.js'), 'utf8');
  const wxml = fs.readFileSync(path.join(root, 'pages/index/index.wxml'), 'utf8');
  assert.doesNotMatch(index, /getPhoneNumber|chooseAvatar|type="nickname"|onboarding|redirectTo/);
  assert.doesNotMatch(wxml, /getPhoneNumber|chooseAvatar/);
  const me = fs.readFileSync(path.join(root, 'pages/me/me.wxml'), 'utf8');
  assert.match(me, /设置头像昵称（可选）/);
  const manifest = require(path.join(root, 'app.json'));
  assert.ok(!manifest.pages.some((p) => p.includes('onboarding')));
  assert.equal(manifest.pages[0], 'pages/index/index');
});

test('profile sheet follows WeChat avatar/nickname component conventions', () => {
  const wxml = fs.readFileSync(path.join(root, 'pages/me/me.wxml'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'pages/me/me.js'), 'utf8');
  assert.match(wxml, /open-type="chooseAvatar"/);
  assert.match(wxml, /bindchooseavatar="chooseAvatar"/);
  assert.match(wxml, /<view class="avatar-editor" bindtap="pickAvatar"/);
  assert.match(wxml, /bindtap="chooseLocalAvatar"|bindtap="pickAvatar"/);
  assert.match(js, /wx\.chooseMedia/);
  assert.match(wxml, /type="nickname"/);
  assert.match(wxml, /name="nickname"/);
  assert.match(js, /e\.detail\.chooseavatar|e\.detail\.avatarUrl/);
  assert.doesNotMatch(js, /wx\.getUserInfo|wx\.authorize|getPhoneNumber/);
});

test('every page exposes 转发, and 朋友圈 only where the landing page is safe', () => {
  const manifest = require(path.join(root, 'app.json'));
  // 这些页面必须有私有 id 才能渲染，作为朋友圈落地页只会是空白/报错，因此只开放转发。
  const noTimeline = [
    'pages/score/score', 'pages/players/players', 'pages/companion/companion',
    'pages/games/games', 'pages/friends/friends'
  ];
  for (const route of manifest.pages) {
    const js = fs.readFileSync(path.join(root, route + '.js'), 'utf8');
    assert.match(js, /onShareAppMessage/, route + ' 缺少 onShareAppMessage');
    if (noTimeline.includes(route)) assert.doesNotMatch(js, /onShareTimeline/, route + ' 不应开放朋友圈');
    else assert.match(js, /onShareTimeline/, route + ' 缺少 onShareTimeline');
  }
  assert.equal(manifest.pages.length, 13);
});

test('page share payloads always land on a page the recipient can actually open', () => {
  for (const name of Object.keys(share.PAGE_TITLES)) {
    const payload = share.pageShare(name);
    assert.equal(payload.path, '/pages/index/index', name + ' 落地页必须是首页');
    assert.match(payload.title, /雀友记/, name + ' 标题缺少品牌名');
    assert.match(share.pageTimeline(name).title, /雀友记/);
  }
  assert.match(share.pageShare('missing-page').title, /雀友记/);
});

test('detail never invites a friend into a finished table', () => {
  let def;
  const previous = global.Page;
  global.Page = (d) => { def = d; };
  const file = path.join(root, 'pages/detail/detail.js');
  delete require.cache[require.resolve(file)];
  require(file);
  global.Page = previous;

  const active = { raw: { status: 'active', code: '202688', name: '周末局' }, invitation: {}, data: { shareGame: false } };
  const finished = { raw: { status: 'finished', code: '202688', name: '周末局' }, invitation: null, data: { shareGame: false } };
  const missing = { raw: null, data: {} };

  assert.match(def.onShareAppMessage.call(active).path, /room=202688/);
  assert.equal(def.onShareAppMessage.call(finished).path, '/pages/index/index');
  assert.equal(def.onShareAppMessage.call(missing).path, '/pages/index/index');
  assert.equal(def.onShareTimeline.call(finished).query, undefined);
});

test('privacy layer explains blocked WeChat capabilities instead of failing silently', () => {
  const privacy = require('../miniprogram/utils/privacy');
  assert.match(privacy.SCOPE_GUIDE, /用户隐私保护指引/);
  assert.match(privacy.SCOPE_GUIDE, /昵称、头像/);
  assert.match(privacy.SCOPE_GUIDE, /照片或视频信息/);
  assert.match(privacy.SCOPE_GUIDE, /剪切板/);

  const blocked = privacy.describe({ errMsg: 'chooseAvatar:fail api scope is not declared in the privacy agreement', errno: 112 });
  assert.equal(blocked.scope, true);
  assert.match(blocked.message, /隐私保护指引/);
  assert.equal(privacy.describe({ errMsg: 'chooseMedia:fail appid privacy api banned' }).scope, true);
  assert.equal(privacy.describe({ errno: 103 }).scope, false);
  assert.match(privacy.describe({ errno: 104 }).message, /同意/);
  assert.equal(privacy.describe({ errMsg: 'getClipboardData:fail api scope is not declared in the privacy agreement' }).scope, true);

  const wxml = fs.readFileSync(path.join(root, 'pages/me/me.wxml'), 'utf8');
  // 头像的主交互绝不能挂在 open-type 上：能力被吞时 bindtap 也不会触发，会变成「点了完全没反应」。
  assert.match(wxml, /<view class="avatar-editor" bindtap="pickAvatar"/);
  assert.doesNotMatch(wxml, /<button[^>]*open-type="chooseAvatar"[^>]*bindtap=/);
  assert.match(wxml, /bindtap="privacyCheck"/);
  assert.match(wxml, /\{\{privacyTip\}\}/);
  const js = fs.readFileSync(path.join(root, 'pages/me/me.js'), 'utf8');
  assert.match(js, /utils\/privacy/);
  assert.match(js, /privacy\.ensure\(\)/);
  assert.match(js, /_lastRaw/);
  assert.doesNotMatch(js, /wx\.getUserInfo|wx\.authorize\(/);
});

test('profile sheet card sits above its tap-catching mask', () => {
  const css = fs.readFileSync(path.join(root, 'pages/me/me.wxss'), 'utf8');
  assert.match(css, /\.profile-mask\{[^}]*z-index:0/);
  assert.match(css, /\.profile-dialog \.sheet-card\{[^}]*z-index:1/);
});
