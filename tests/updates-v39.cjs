const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),clone=core.clone,cache=new Map();
global.wx={getFileSystemManager:require('../scripts/test-files.cjs'),getStorageSync:k=>cache.has(k)?clone(cache.get(k)):'',setStorageSync:(k,v)=>cache.set(k,clone(v)),showToast(){},navigateBack(){},navigateTo(){},switchTab(){}};
const ledger=require('../miniprogram/services/ledger');
function page(name){let def;global.Page=d=>def=d;const file=path.resolve(__dirname,'../miniprogram/pages',name,name+'.js');delete require.cache[require.resolve(file)];require(file);const p={data:clone(def.data)};for(const[k,v]of Object.entries(def))if(k!=='data')p[k]=typeof v==='function'?v.bind(p):clone(v);p.setData=(patch,cb)=>{for(const[k,v]of Object.entries(patch)){const keys=k.replace(/\[(\d+)\]/g,'.$1').split('.');let at=p.data;for(const key of keys.slice(0,-1))at=at[key];at[keys.at(-1)]=clone(v);}cb?.();};return p;}
const ev=(value,dataset={})=>({detail:{value},currentTarget:{dataset}});
function permutations(arr){return arr.length?arr.flatMap((v,i)=>permutations(arr.filter((_,j)=>i!==j)).map(p=>[v,...p])):[[]];}
async function start(count=4){const c=core.change(core.hydrate(seed),'create',{nickname:'甲',names:['乙',count>2?'丙':'',count>3?'丁':'']});await ledger.importData(c.state);const p=page('score');await p.onLoad({id:c.result.id});return p;}
function enter(p,i,n,done=true){const id=p.data.entries[i].id;p.sign(ev('',{id,sign:n<0?-1:1}));p.roundInput(ev(String(Math.abs(n)),{id}));if(done)p.roundEnd(ev(String(Math.abs(n)),{id}));}

test('every missing player and input order auto-balances on completion for four players; saving before blur persists the same score',async()=>{
 for(const count of [4])for(let missing=0;missing<count;missing++)for(const order of permutations(Array.from({length:count},(_,i)=>i).filter(i=>i!==missing))){
  const p=await start(count),expected=count===4?[10,20,-20,-10]:count===3?[10,-20,10]:[10,-10];
  for(let j=0;j<order.length;j++)enter(p,order[j],expected[order[j]],j!==order.length-1);
  assert.equal(p.data.entries[missing].value,'','does not complete while the final input is typing');assert.equal(p.data.ready,false);
  const last=order.at(-1);p.roundEnd(ev(String(Math.abs(expected[last])),{id:p.data.entries[last].id}));assert.equal(p.data.ready,true);assert.deepEqual(p.data.entries.map(e=>e.sign*Number(e.value)),expected);
  // Ordinary changes recalculate the same remaining player; all fields stay editable.
  enter(p,last,expected[last]+5);assert.equal(p.data.entries[missing].sign*Number(p.data.entries[missing].value),expected[missing]-5);
  p.clearRound();for(const i of order)enter(p,i,expected[i],false);await p.saveRound();assert.equal(p.saved,true);const room=await ledger.get(p.id);assert.deepEqual(room.players.filter(x=>x.name).map(x=>room.records[0].scores[x.id]),expected);assert.equal(room.records[0].tableFee,undefined);
 }
});

test('clearing any filled player moves completion to that player; manual overrides, invalid values, zero and reset are validated',async()=>{
 const p=await start();enter(p,0,10);enter(p,1,20);enter(p,2,-20);const ids=p.data.entries.map(e=>e.id);
 p.roundInput(ev('',{id:ids[1]}));assert.equal(p.data.entries[3].value,'10');assert.equal(p.data.ready,false);p.roundEnd(ev('',{id:ids[1]}));assert.equal(p.data.entries[1].value,'20');assert.equal(p.data.entries[1].generated,true);assert.equal(p.data.entries[3].generated,false);assert.equal(p.data.ready,true);
 enter(p,1,21);assert.equal(p.data.ready,false);await p.saveRound();assert.match(p.data.error,/合计|平账|为 0/);assert.equal(p.saved,false);enter(p,1,20);assert.equal(p.data.ready,true);
 p.clearRound();enter(p,0,10);enter(p,2,-10);enter(p,3,0);assert.equal(p.data.entries[1].value,'0');assert.equal(p.data.ready,true);
 p.clearRound();enter(p,0,100000);enter(p,2,1);enter(p,3,0);assert.equal(p.data.ready,false);await p.saveRound();assert.match(p.data.error,/超出/);
 p.clearRound();assert.ok(p.data.entries.every(e=>e.value===''&&!e.generated));enter(p,0,0);enter(p,2,0);enter(p,3,0);await p.saveRound();assert.match(p.data.error,/全为 0/);
});

test('native nickname form value wins over stale input state; missing blur values and late events cannot erase the saved name',async()=>{
 await ledger.importData(core.hydrate(seed));const p=page('me');await p.refresh();p.edit();const old=p.data.name;p.input({detail:{}});assert.equal(p.data.name,old);
 const nickname='微信昵称 · 小满😊';await p.save({detail:{value:{nickname:'  '+nickname+'  '}}});assert.equal(p.data.profile.name,nickname);assert.equal(p.data.name,nickname);assert.equal(p.data.edit,false);p.input(ev('过期失焦值'));assert.equal(p.data.name,nickname);
 const create=page('create');await create.onLoad();assert.equal(create.data.nickname,nickname);const join=page('join');await join.onLoad({});assert.equal(join.data.name,nickname);
 p.edit();await p.save({detail:{value:{nickname:''}}});assert.equal(p.data.edit,true);assert.match(p.data.error,/不能为空/);p.input(ev('新的昵称'));p.nicknameReview({detail:{pass:false}});p.input(ev('新的昵称'));await p.save({detail:{value:{nickname:'新的昵称'}}});assert.match(p.data.error,/校验/);p.input(ev('通过的昵称'));p.nicknameReview({detail:{pass:true}});await p.save({detail:{value:{nickname:'通过的昵称'}}});assert.equal(p.data.profile.name,'通过的昵称');
});

test('history keeps ten history rows and six friends on primary pages when more navigates to secondary lists',async()=>{
 await ledger.importData(core.hydrate(seed));const h=page('history');await h.refresh();assert.equal(h.data.rows.length,10);assert.equal(h.data.total,51);h.more();assert.equal(h.data.rows.length,10);const all=page('games');await all.onLoad({});assert.equal(all.data.rows.length,51);assert.equal(new Set(all.data.rows.map(r=>r.id)).size,51);h.status(ev('',{value:'finished'}));assert.equal(h.data.rows.length,10);assert.equal(h.data.total,50);h.range(ev('',{value:'month'}));assert.ok(h.data.rows.length<=10);h.reset();assert.equal(h.data.rows.length,10);h.range(ev('',{value:'custom'}));h.date(ev('2099-01-01',{field:'startDate'}));assert.equal(h.data.total,0);assert.equal(h.data.hasMore,false);h.reset();assert.equal(h.data.rows.length,10);
 const a=page('analysis');await a.refresh();assert.equal(a.data.friends.length,6);assert.ok(a.data.friendCount>6);a.moreFriends();assert.equal(a.data.friends.length,6);const friends=page('friends');await friends.onLoad({});assert.equal(friends.data.friends.length,a.data.friendCount);assert.equal(new Set(friends.data.friends.map(p=>p.name)).size,a.data.friendCount);a.range(ev('',{value:'year'}));assert.ok(a.data.friends.length<=6);a.moreFriends();a.yearChange(ev(a.data.years.indexOf('2025')));assert.ok(a.data.friends.length<=6);a.range(ev('',{value:'month'}));a.monthChange(ev('2099-01'));assert.equal(a.data.friendCount,0);assert.equal(a.data.hasMoreFriends,false);a.range(ev('',{value:'all'}));assert.equal(a.data.friends.length,6);
});

test('integer JSON update replaces untouched v3.8 examples while retaining edited games and identities',()=>{
 const old=clone(seed);old.mockDatasetVersion=2;const retired=seed.retiredMocks.find(r=>r.id==='mock50-001');assert.ok(retired);const room=old.history.find(r=>r.id===retired.id);room.multiplier=1; // first example kept its integer multiplier in v3.8
 // v3.8 first record included an explicit fee selection; this reproduces its exact signature.
 room.records[0].tableFee={...room.tableFee};assert.equal(core.demoSignature(room),retired.signature);
 old.history=[room];const hydrated=core.hydrate(old,Date.parse(seed.generatedAt));const updated=core.mergeDemoHistory(hydrated,seed,Date.parse(seed.generatedAt));assert.equal(updated.history.length,50);assert.equal(updated.mockDatasetVersion,3);assert.equal(updated.history.find(r=>r.id===room.id).records[0].tableFee,undefined);
 hydrated.history[0].name='已改桌名';const kept=core.mergeDemoHistory(hydrated,seed,Date.parse(seed.generatedAt));assert.equal(kept.history.length,50);assert.equal(kept.history.find(r=>r.id===room.id).name,'已改桌名');assert.equal(kept.profile.id,hydrated.profile.id);
});
