const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),view=require('../miniprogram/utils/ledger-view'),dates=require('../miniprogram/utils/date-range');
function game(names=['B','C','D'],values=[10,20,-20,-10],multiplier=1){let c=core.change(core.hydrate(seed),'create',{nickname:'A',names});const id=c.result.id,ids=c.result.players.map(p=>p.id);c=core.change(c.state,'round',{id,scores:Object.fromEntries(ids.map((pid,i)=>[pid,values[i]]))});const raw=core.clone(c.result);c=core.change(c.state,'finish',{id,version:c.result.version,multiplier});return {...c,raw,ids};}
test('settlement multiplier scales totals, statistics and backups once while retaining raw round data',()=>{
 for(const factor of [0.01,0.1,1,1.5,2,100]){const g=game(undefined,undefined,factor),room=g.result;assert.equal(room.multiplier,factor);assert.deepEqual(room.records,g.raw.records);assert.deepEqual(g.ids.map(id=>view.score(room,id)),[10,20,-20,-10].map(n=>view.tidy(n*factor)));assert.equal(g.ids.reduce((sum,id)=>sum+Math.round(view.score(room,id)*100),0),0);
  const me=g.state.profile;assert.equal(view.room(room,me).players[0].rawScore,10);assert.equal(view.room(room,me).myScore,10*factor);assert.equal(view.stats([room],me).total,view.signed(10*factor));
  const restored=core.validate(JSON.parse(JSON.stringify(g.state)));assert.equal(view.room(restored.history[0],me).myScore,10*factor);assert.throws(()=>core.change(restored,'finish',{id:room.id,version:room.version,multiplier:2}),/结束/);
 }
 for(const invalid of ['',0,-1,101,'1.001','abc','1e2',NaN,Infinity]){assert.throws(()=>core.multiplier(invalid),/倍率/);}
 const decimal=game(undefined,[1,1,1,-3],0.1);assert.deepEqual(decimal.ids.map(id=>view.score(decimal.result,id)),[0.1,0.1,0.1,-0.3]);
});
test('calendar year/month/Monday week/custom intervals include whole end dates and reject reversed or invalid dates',()=>{
 const now=new Date(2026,11,3,15),at=(y,m,d,h=12)=>new Date(y,m-1,d,h).toISOString();
 const rows=[{id:'prev-year',status:'finished',endedAt:at(2025,12,31)},{id:'nov',status:'finished',endedAt:at(2026,11,29)},{id:'monday',status:'finished',endedAt:at(2026,11,30)},{id:'dec',status:'finished',endedAt:at(2026,12,1)},{id:'late',status:'finished',endedAt:at(2026,12,3,23)},{id:'active',status:'active',createdAt:at(2026,12,2)}];
 const filter=(range,extra={})=>dates.filter(rows,{range,...extra},now).map(r=>r.id);
 assert.deepEqual(filter('year'),['nov','monday','dec','late','active']);assert.deepEqual(filter('month'),['dec','late','active']);assert.deepEqual(filter('week'),['monday','dec','late','active']);assert.deepEqual(filter('custom',{startDate:'2026-12-03',endDate:'2026-12-03'}),['late']);assert.deepEqual(filter('all'),rows.map(r=>r.id));
 assert.throws(()=>dates.bounds('custom','2026-12-04','2026-12-03'),/开始日期/);assert.throws(()=>dates.day('2026-02-30'),/日期/);assert.throws(()=>dates.day(''),/日期/);assert.ok(dates.day('2024-02-29'));
 const january=dates.bounds('week','','',new Date(2027,0,1));assert.equal(view.dateKey(january[0]),'2026-12-28');assert.equal(view.dateKey(january[1]),'2027-01-04');
});
test('lucky/unlucky companions use my settled net score, ignore unfinished games, support ties and neutral totals',()=>{
 const me={id:'me'},room=(id,myScore,friends,multiplier=1)=>({id,status:'finished',multiplier,createdAt:new Date().toISOString(),endedAt:new Date().toISOString(),players:[{id:'m',userId:'me',name:'我'},...friends.map((name,i)=>({id:'p'+i,name}))],records:[{scores:{m:myScore}}]});
 const rows=[room('one',10,['甲','乙'],2),room('two',-5,['甲','丙']),room('three',0,['丁'])];const active={...room('unfinished',10000,['未完成']),status:'active'};const luck=view.companions([...rows,active],me);assert.equal(luck.friends.some(p=>p.name==='未完成'),false);assert.deepEqual(luck.good.map(p=>p.name),['乙']);assert.equal(luck.good[0].total,20);assert.deepEqual(luck.bad.map(p=>p.name),['丙']);assert.equal(luck.bad[0].total,-5);assert.equal(luck.friends.find(p=>p.name==='甲').total,15);
 const tie=view.companions([room('tie',10,['甲','乙'])],me);assert.equal(tie.good.length,2);assert.equal(tie.bad.length,0);assert.deepEqual(view.companions([],me),{friends:[],good:[],bad:[]});assert.equal(view.companions([room('neutral',0,['丁'])],me).good.length,0);
 assert.equal(view.companions([room('special',10,['__proto__'])],me).good[0].name,'__proto__');
});
test('new and migrated data omit compass directions; join reads profile identity, preserves explicit per-game nickname and rejects a full table',()=>{
 const initial=core.hydrate(seed);const old=core.clone(initial);old.rooms[0].players[0].seat='东';const migrated=core.normalize(old);assert.equal('seat' in migrated.rooms[0].players[0],false);assert.equal(old.rooms[0].players[0].seat,'东');
 let c=core.change(initial,'profile',{name:'微信昵称超过八个字也可以',avatar:'/user/avatar.png'});assert.equal(c.result.avatar,'/user/avatar.png');
 const room=c.state.available[0],free=room.players.find(p=>!p.name);c=core.change(c.state,'join',{code:room.code,seatId:free.id});const mine=c.result.players.find(p=>p.userId===c.state.profile.id);assert.equal(mine.name,'微信昵称超过八个字也可以');assert.equal(mine.avatar,'/user/avatar.png');
 const created=core.change(initial,'create',{names:['B','C','D']});assert.ok(created.result.players.every(p=>!('seat' in p)));assert.ok(core.lookup(created.state,created.result.code).players.every(p=>p.occupied));const full=core.receive(initial,core.invite(created.state,created.result.id));assert.throws(()=>core.change(full,'join',{code:created.result.code,seatId:created.result.players[1].id}),/已经有人/);
 const different=core.change(initial,'join',{code:initial.available[0].code,seatId:initial.available[0].players.find(p=>!p.name).id,name:'本场昵称'});assert.equal(different.state.profile.name,initial.profile.name);
 assert.throws(()=>core.change(initial,'profile',{name:'A',avatar:{}}),/头像/);
 for(const route of require('../miniprogram/app.json').pages){const source=fs.readFileSync(path.join(__dirname,'../miniprogram',route+'.wxml'),'utf8');assert.doesNotMatch(source,/item\.seat|seatIndex|选择座位|东位|南位|西位|北位/);}
});
