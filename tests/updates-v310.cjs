const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),view=require('../miniprogram/utils/ledger-view'),clone=core.clone,cache=new Map(),navigation=[];
let failRead=false;
global.wx={getFileSystemManager:require('../scripts/test-files.cjs'),getStorageSync:k=>{if(failRead)throw Error('read');return cache.has(k)?clone(cache.get(k)):'';},setStorageSync:(k,v)=>cache.set(k,clone(v)),navigateTo:o=>navigation.push(o.url),navigateBack:o=>o.fail?.({}),switchTab:o=>navigation.push(o.url)};
const ledger=require('../miniprogram/services/ledger');
function page(name){let d;global.Page=x=>d=x;const f=path.resolve(__dirname,'../miniprogram/pages',name,name+'.js');delete require.cache[require.resolve(f)];require(f);const p={data:clone(d.data)};for(const[k,v]of Object.entries(d))if(k!=='data')p[k]=typeof v==='function'?v.bind(p):clone(v);p.setData=(patch,cb)=>{Object.assign(p.data,clone(patch));cb?.();};return p;}
const ev=(value,dataset={})=>({detail:{value},currentTarget:{dataset}}),params=()=>Object.fromEntries(new URLSearchParams(navigation.at(-1).split('?')[1]));

test('secondary games retain every history filter, exact counts and detail routes; back keeps parent filters and errors/empty states recover',async()=>{
 await ledger.importData(core.hydrate(seed));const h=page('history');await h.refresh();const all=page('games');
 for(const status of ['all','active','finished'])for(const range of ['all','year','month','week','custom']){
  h.status(ev('',{value:status}));h.range(ev('',{value:range}));if(range==='custom'){h.date(ev('2025-01-01',{field:'startDate'}));h.date(ev(h.data.today,{field:'endDate'}));}
  const before=clone(h.data);if(h.data.hasMore){h.more();assert.match(navigation.at(-1),/^\/pages\/games\/games\?/);assert.equal(params().status,status);assert.equal(params().range,range);await all.onLoad(params());}else await all.onLoad({status,range,startDate:h.data.startDate,endDate:h.data.endDate});
  assert.equal(all.data.error,'');assert.equal(all.data.total,h.data.total);assert.deepEqual(all.data.rows.slice(0,10),h.data.rows);assert.equal(new Set(all.data.rows.map(r=>r.id)).size,all.data.total);if(all.data.rows.length){const r=all.data.rows.at(-1);all.open(ev('',{id:r.id}));assert.equal(navigation.at(-1),'/pages/detail/detail?id='+r.id);}
  all.back();assert.equal(navigation.at(-1),'/pages/history/history');await h.refresh();assert.equal(h.data.range,before.range);assert.equal(h.data.status,before.status);assert.equal(h.data.startDate,before.startDate);
 }
 await all.onLoad({range:'custom',startDate:'1990-01-01',endDate:'1990-01-02'});assert.equal(all.data.total,0);assert.equal(all.data.error,'');for(const opts of [{status:'bad'},{range:'bad'},{range:'custom',startDate:'2026-12-03',endDate:'2026-01-01'}]){await all.onLoad(opts);assert.ok(all.data.error);assert.equal(all.data.loading,false);assert.equal(all.data.rows.length,0);}
 await all.onLoad({});failRead=true;await all.onShow();failRead=false;assert.match(all.data.error,/读取/);assert.equal(all.data.rows.length,0);await all.refresh();assert.equal(all.data.total,51);assert.equal(all.data.error,'');
});

test('secondary friends retain analysis periods, ranking, special names and two-step drilldown; empty/error refresh and fallback back work',async()=>{
 await ledger.importData(core.hydrate(seed));const a=page('analysis'),f=page('friends');await a.refresh();
 for(const range of ['all','year','month']){
  a.range(ev('',{value:range}));if(range==='year')a.yearChange(ev(a.data.years.indexOf('2025')));if(range==='month')a.monthChange(ev('2026-11'));const before=clone(a.data);assert.ok(a.data.hasMoreFriends);a.moreFriends();assert.match(navigation.at(-1),/^\/pages\/friends\/friends\?/);await f.onLoad(params());assert.equal(f.data.error,'');assert.equal(f.data.total,a.data.friendCount);assert.deepEqual(f.data.friends,a.data.luck.friends);assert.deepEqual(f.data.friends.slice(0,6),a.data.friends);
  const last=f.data.friends.at(-1);f.open(ev('',{name:last.name}));assert.equal(params().range,range);assert.equal(params().year,a.data.year);assert.equal(params().month,a.data.month);const companion=page('companion');await companion.onLoad(params());assert.equal(companion.data.count,last.count);assert.equal(companion.data.total,last.signed);const room=companion.data.rows[0];companion.open(ev('',{id:room.id}));assert.equal(navigation.at(-1),'/pages/detail/detail?id='+room.id);const detail=page('detail');detail.onLoad({id:room.id});await detail.refresh();assert.equal(detail.data.room.mySigned,room.mySigned);
  f.back();assert.equal(navigation.at(-1),'/pages/analysis/analysis');await a.refresh();assert.equal(a.data.range,before.range);assert.equal(a.data.year,before.year);assert.equal(a.data.month,before.month);assert.ok(a.data.friends.length<=6);
 }
 const state=await ledger.exportData();state.history[0].players[1].name='百分%20&牌友';await ledger.importData(state);await f.onLoad({});const named=f.data.friends.find(x=>x.name==='百分%20&牌友');f.open(ev('',{name:named.name}));const companion=page('companion');await companion.onLoad(params());assert.equal(companion.data.name,named.name);assert.equal(companion.data.count,named.count);
 await f.onLoad({range:'month',month:'2099-01'});assert.equal(f.data.total,0);assert.equal(f.data.error,'');for(const opts of [{range:'year',year:'bad'},{range:'month',month:'2026-13'},{range:'bad'}]){await f.onLoad(opts);assert.ok(f.data.error);assert.equal(f.data.loading,false);assert.deepEqual(f.data.friends,[]);}
 await f.onLoad({});failRead=true;await f.onShow();failRead=false;assert.match(f.data.error,/读取/);await f.refresh();assert.equal(f.data.error,'');assert.equal(f.data.total,view.companions((await ledger.load()).history,state.profile).friends.length);
});
