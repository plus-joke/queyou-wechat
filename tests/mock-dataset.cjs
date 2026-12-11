const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),view=require('../miniprogram/utils/ledger-view'),dates=require('../miniprogram/utils/date-range');
const nativeFiles=require('../scripts/test-files.cjs'),clone=core.clone;
const serviceFile=require.resolve('../miniprogram/services/ledger');
function service(){delete require.cache[serviceFile];return require(serviceFile);}
let saved,reads=0,writes=0,readFailure='',writeFailure=false;
// 真实微信 storage 按 key 隔离；openid/docid 缓存写各自的 key，不覆盖状态文档、不计入 writes。
const STATE_KEY='__cloud_queyou_state_v1',extra=new Map();
global.wx={getStorageSync(k){if(k&&k!==STATE_KEY&&extra.has(k))return clone(extra.get(k));return saved?clone(saved):'';},setStorageSync(k,v){if(writeFailure)throw Error('quota');if(k===STATE_KEY||!k){writes++;saved=clone(v);}else extra.set(k,clone(v));},removeStorageSync(k){extra.delete(k);},getFileSystemManager:()=>({readFileSync(file,encoding){reads++;if(readFailure==='io')throw Error('missing');if(readFailure==='json')return '{broken';return nativeFiles().readFileSync(file,encoding);}})};

test('JSON contains 50 unique finished games / 621 rounds within two years, all 24 months, valid zero-sum scores and varied settled outcomes',()=>{
 function integers(value){if(typeof value==='number')assert.ok(Number.isInteger(value),'all mock numbers are integers');else if(value&&typeof value==='object')for(const child of Object.values(value))integers(child);}integers(seed);
 core.validate(seed);const asOf=Date.parse(seed.generatedAt),earliest=new Date(asOf);earliest.setUTCFullYear(earliest.getUTCFullYear()-2);
 assert.equal(seed.history.length,50);assert.equal(seed.history.reduce((n,r)=>n+r.records.length,0),621);const months=new Set(),roundIds=new Set();
 for(const room of [...seed.rooms,...seed.history,...seed.available]){
  const start=Date.parse(room.createdAt),end=Date.parse(room.endedAt||seed.generatedAt);assert.ok(start>=earliest&&start<=asOf);assert.ok(end>=start&&end<=asOf);
  if(room.status==='finished')months.add(room.endedAt.slice(0,7));for(const r of room.records){assert.ok(!roundIds.has(r.id));roundIds.add(r.id);assert.ok(Date.parse(r.at)>=start&&Date.parse(r.at)<=end);assert.equal(Object.values(r.scores).reduce((a,b)=>a+b,0),0);}
 }
 assert.equal(months.size,24);assert.ok(months.has('2025-01')&&months.has('2026-12'));for(const year of ['2025','2026']){const games=seed.history.filter(r=>r.endedAt.startsWith(year)),scores=games.map(r=>view.room(r,seed.profile).myScore);assert.ok(scores.some(n=>n>0)&&scores.some(n=>n<0));}
 assert.ok(seed.history.some(r=>view.room(r,seed.profile).myScore===0));for(const value of [r=>r.id,r=>r.code,r=>r.name,r=>r.createdAt,r=>r.endedAt,r=>r.players.slice(1).map(p=>p.name).sort().join('|'),r=>JSON.stringify(r.records.map(t=>r.players.map(p=>core.delta(t,p.id)))),r=>String(view.room(r,seed.profile).myScore)])assert.equal(new Set(seed.history.map(value)).size,50,'unique game dimension');assert.ok(seed.history.some(r=>r.tableFee?.mode==='aa'));assert.ok(seed.history.some(r=>r.multiplier===3));assert.ok(new Set(seed.history.flatMap(r=>r.players.slice(1).map(p=>p.name))).size>=12);
 assert.ok(Buffer.byteLength(JSON.stringify(core.hydrate(seed,asOf)))<1024*1024,'within one-key storage limit');
 const root=path.resolve(__dirname,'../miniprogram');function size(dir){return fs.readdirSync(dir,{withFileTypes:true}).reduce((n,e)=>n+(e.isDirectory()?size(path.join(dir,e.name)):fs.statSync(path.join(dir,e.name)).size),0);}assert.ok(size(root)<2*1024*1024,'native package below 2 MiB');
});

test('cloud service reads remote state, surfaces read failures without writing and exposes all year/month filters',async()=>{
 saved=null;reads=0;writes=0;const ledger=service();const state=await ledger.load();assert.equal(state.history.length,50);assert.equal(reads,0);assert.ok(writes>=1,'首次读取会落一次个人文档');const settledWrites=writes;await ledger.load();assert.equal(writes,settledWrites,'重复读取不再写云端');
 const months=new Set(state.history.map(r=>view.dateKey(r.endedAt).slice(0,7)));for(const month of months){const [y,m]=month.split('-').map(Number),rows=dates.filter(state.history,{range:'month'},new Date(y,m-1,1));assert.ok(rows.length>0);assert.equal(view.stats(rows,state.profile).count,rows.length);assert.ok(rows.every(r=>view.dateKey(r.endedAt).startsWith(month)));}
 for(const year of new Set(state.history.map(r=>new Date(r.endedAt).getFullYear()))){const rows=dates.filter(state.history,{range:'year'},new Date(year,0,1));assert.ok(rows.length>0);const stats=view.stats(rows,state.profile);assert.ok(rows.some(r=>r.id===stats.bestId));assert.ok(rows.some(r=>r.id===stats.lossId));}
});

test('edited games, profile and live tables survive cloud restore; failed writes roll back',async()=>{
 const old=clone(seed);delete old.mockDatasetVersion;old.history=[clone(require('./fixtures/old-game.json'))];let state=core.hydrate(old,Date.parse(seed.generatedAt));
 assert.equal(seed.retiredMocks.find(r=>r.id==='demo-1').signature,core.demoSignature(state.history[0]));const untouched=core.mergeDemoHistory(state,seed,Date.parse(seed.generatedAt));assert.equal(untouched.history.length,50);assert.equal(untouched.history.some(r=>r.id==='demo-1'),false);
 state=core.change(state,'profile',{name:'保留我的资料',avatar:'/user/saved-avatar.jpg'}).state;state=core.change(state,'create',{name:'我的真实进行中',names:['好友甲','好友乙','好友丙']}).state;
 const modified=state.history[0];modified.records[0].scores.d0+=7;modified.records[0].scores.d1-=7;const before=clone(state);saved=clone(state);writes=0;writeFailure=true;const ledger=service();await assert.rejects(ledger.importData(state),/保存失败/);assert.deepEqual(saved,before);writeFailure=false;await ledger.importData(state);const updated=await ledger.load();assert.equal(updated.history.length,1);assert.equal(writes,1);assert.equal(saved.history.length,1);assert.deepEqual(saved.history[0].records[0].scores,modified.records[0].scores,'改过的分数原样保留');assert.equal(saved.history[0].name,modified.name);assert.equal(saved.history[0].hostId,saved.profile.id,'房主身份同步为 openid');assert.deepEqual(saved.available,[],'不再保留本地待加入副本');
 assert.equal(saved.rooms[0].name,'我的真实进行中');assert.equal(saved.profile.name,'保留我的资料');const backup=await ledger.exportData();const beforeReload=clone(saved);const settledWrites=writes;await ledger.load();await service().load();assert.equal(writes,settledWrites,'重复读取不再写云端');assert.deepEqual(saved,beforeReload,'重复读取不改写本地文档');assert.equal(backup.history.length,1);assert.equal(new Set(saved.history.map(r=>r.id)).size,1);
});

test('mock merge respects room ID/code collisions and leaves data without known examples unchanged',()=>{
 const state=core.hydrate(seed,Date.parse(seed.generatedAt));delete state.mockDatasetVersion;state.history=[clone(require('./fixtures/old-game.json'))];const created=core.change(state,'create',{name:'保留同号的真实桌'});created.state.rooms[0].code=seed.history[0].code;const before=clone(created.state),merged=core.mergeDemoHistory(created.state,seed,Date.parse(seed.generatedAt));assert.deepEqual(created.state,before);assert.deepEqual(merged.rooms,before.rooms);assert.equal(merged.history.length,49);core.validate(merged);const clean=clone(created.state);clean.rooms=clean.rooms.filter(r=>!r.demo);clean.history=[];assert.equal(core.mergeDemoHistory(clean,seed),clean);
});
