const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),view=require('../miniprogram/utils/ledger-view'),chart=require('../miniprogram/utils/chart'),clone=core.clone,cache=new Map(),navigation=[];
let failWrite=false;
// 写失败要同时拒绝本地文档与云端房间，才等价于真实网络/权限故障。
function failWrites(v){failWrite=v;if(global.wx)global.wx.__cloudFailWrite=v;}
// 写失败要同时拒绝本地文档与云端房间，才等价于真实网络/权限故障。
function failWrites(v){failWrite=v;if(global.wx)global.wx.__cloudFailWrite=v;}
global.wx={getFileSystemManager:require('../scripts/test-files.cjs'),getStorageSync:k=>cache.has(k)?clone(cache.get(k)):'',setStorageSync:(k,v)=>{if(failWrite)throw Error('full');cache.set(k,clone(v));},navigateTo:o=>navigation.push(o.url),navigateBack:o=>o.fail?.({}),redirectTo:o=>navigation.push(o.url),switchTab:o=>navigation.push(o.url),showToast(){}};
const ledger=require('../miniprogram/services/ledger');
function page(name){let d;global.Page=x=>d=x;const f=path.resolve(__dirname,'../miniprogram/pages',name,name+'.js');delete require.cache[require.resolve(f)];require(f);const p={data:clone(d.data)};for(const[k,v]of Object.entries(d))if(k!=='data')p[k]=typeof v==='function'?v.bind(p):clone(v);p.setData=(patch,cb)=>{for(const[k,v]of Object.entries(patch)){const keys=k.replace(/\[(\d+)\]/g,'.$1').split('.');let at=p.data;for(const key of keys.slice(0,-1))at=at[key];at[keys.at(-1)]=clone(v);}cb?.();};return p;}
const ev=(value,dataset={})=>({detail:{value},currentTarget:{dataset}});
function enter(p,i,n,end=true){const id=p.data.entries[i].id;p.sign(ev('',{id,sign:n<0?-1:1}));p.roundInput(ev(String(Math.abs(n)),{id}));if(end)p.roundEnd(ev(String(Math.abs(n)),{id}));}
async function start(){const c=core.change(core.hydrate(seed),'create',{nickname:'甲',names:['乙','丙','丁']});await ledger.importData(c.state);return c.result;}
async function scoring(id){const p=page('score');await p.onLoad({id});return p;}
async function replace(id,outId,name,inId){const r=await ledger.get(id);return ledger.mutate(id,'substitute',{version:r.version,outId,...(inId?{inId}:{name})});}

test('substitution retains each identity and prior scores, records only four participants, allows returning players, validates and rolls back failures',async()=>{
 let r=await start();const ids=r.players.map(p=>p.id);let score=await scoring(r.id);for(const [i,n]of [10,20,-20].entries())enter(score,i,n);await score.saveRound();r=await ledger.get(r.id);const before=clone(r.records[0]);const originalVersion=r.version;
 r=await replace(r.id,ids[3],'戊');const newId=r.activePlayerIds[3];assert.equal(r.players.length,5);assert.deepEqual(r.records[0],before);assert.equal(view.rawScore(r,ids[3]),-10);assert.equal(view.rawScore(r,newId),0);assert.deepEqual(core.currentPlayers(r).map(p=>p.id),[...ids.slice(0,3),newId]);assert.equal(r.lineupChanges[0].afterRound,1);
 await assert.rejects(ledger.mutate(r.id,'substitute',{version:originalVersion,outId:ids[0],name:'另一个'}),/更新/);await assert.rejects(replace(r.id,ids[0],'乙'),/已存在/);await assert.rejects(replace(r.id,ids[3],'另一个'),/上桌/);await assert.rejects(replace(r.id,ids[0],'',ids[1]),/未上桌/);
 const snapshot=await ledger.exportData();failWrites(true);await assert.rejects(replace(r.id,ids[0],'己'),/保存失败/);failWrites(false);assert.deepEqual(await ledger.exportData(),snapshot);
 score=await scoring(r.id);assert.equal(score.data.entries.length,4);assert.ok(score.data.entries.every(p=>p.id!==ids[3]));for(const [i,n]of [5,-5,0].entries())enter(score,i,n);assert.equal(score.data.entries[3].value,'0');assert.equal(score.data.entries[3].generated,true);assert.equal(score.data.ready,true);await score.saveRound();assert.equal(score.saved,true);
 r=await ledger.get(r.id);assert.deepEqual(r.records[1].playerIds,[...ids.slice(0,3),newId]);assert.equal(Object.keys(r.records[1].scores).length,4);assert.equal(r.records[1].scores[ids[3]],undefined);const shown=view.room(r,(await ledger.load()).profile);assert.equal(shown.recordViews[0].scores.find(p=>p.id===ids[3]).value,'—');assert.equal(shown.recordViews[1].scores.find(p=>p.id===newId).value,'—');
 r=await replace(r.id,newId,'',ids[3]);assert.equal(r.players.length,5);assert.equal(core.currentPlayers(r)[3].id,ids[3]);score=await scoring(r.id);for(const [i,n]of [5,-5,0].entries())enter(score,i,n);assert.equal(score.data.entries[3].value,'0');assert.equal(score.data.ready,true);assert.equal(view.rawScore(r,ids[3]),-10);assert.equal(view.rawScore(r,newId),0);
 const backup=await ledger.exportData();await ledger.importData(backup);assert.deepEqual((await ledger.get(r.id)).activePlayerIds,r.activePlayerIds);assert.deepEqual((await ledger.get(r.id)).lineupChanges,r.lineupChanges);
});

test('any three of the active four auto-complete after swapping any player or returning, for every missing position and input order; departed scores remain unchanged',async()=>{
 const permutations=xs=>xs.length?xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>i!==j)).map(rest=>[x,...rest])):[[]];
 const expected=[10,20,-20,-10];let checked=0;
 for(let out=0;out<4;out++){
  let r=await start(),p=await scoring(r.id);for(const [i,n]of expected.slice(0,3).entries())enter(p,i,n);await p.saveRound();r=await ledger.get(r.id);const originalIds=r.players.map(p=>p.id),oldId=originalIds[out];r=await replace(r.id,oldId,'新牌友');const newId=r.activePlayerIds[out];
  for(const returning of [false,true]){
   if(returning)r=await replace(r.id,newId,'',oldId);
   const base=await ledger.exportData(),active=core.currentPlayers(r),bench=r.players.filter(p=>!active.some(x=>x.id===p.id)),oldRecords=clone(r.records);
   for(let missing=0;missing<4;missing++)for(const order of permutations([0,1,2,3].filter(i=>i!==missing))){
    await ledger.importData(base);const page=await scoring(r.id);assert.deepEqual(page.data.entries.map(p=>p.id),active.map(p=>p.id));
    for(const [step,i]of order.entries()){
     enter(page,i,expected[i],step!==2);assert.equal(page.data.entries[missing].value,'','completion waits for the third input to finish');
     if(step===2)page.roundEnd(ev(String(Math.abs(expected[i])),{id:active[i].id}));
    }
    const completed=page.data.entries[missing];assert.equal(completed.sign*Number(completed.value),expected[missing]);assert.equal(completed.generated,true);assert.equal(page.data.ready,true);assert.equal(page.data.balance,'0');await page.saveRound();assert.equal(page.saved,true);
    const saved=await ledger.get(r.id);assert.deepEqual(saved.records.slice(0,-1),oldRecords);assert.deepEqual(saved.records.at(-1).playerIds,active.map(p=>p.id));assert.deepEqual(saved.records.at(-1).scores,Object.fromEntries(active.map((p,i)=>[p.id,expected[i]])));for(const player of bench)assert.equal(view.rawScore(saved,player.id),view.rawScore(r,player.id));checked++;
   }
   await ledger.importData(base);
   const direct=await ledger.mutate(r.id,'round',{version:r.version,playerIds:active.map(p=>p.id),scores:Object.fromEntries(active.slice(0,3).map((p,i)=>[p.id,expected[i]]))});assert.equal(direct.records.at(-1).scores[active[3].id],-10);
   await ledger.importData(base);p=await scoring(r.id);enter(p,0,10);enter(p,1,20);await p.saveRound();assert.equal(p.saved,false);assert.equal((await ledger.get(r.id)).records.length,oldRecords.length);
   enter(p,2,-20);assert.equal(p.data.entries[3].value,'10');enter(p,3,-9);await p.saveRound();assert.match(p.data.error,/合计|必须为 0/);p.clearRound();assert.equal(p.data.entries.filter(e=>e.value!=='').length,0);
   for(const [i,n]of [5,-5,0].entries())enter(p,i,n,i!==2);assert.equal(p.data.entries[3].value,'');await p.saveRound();assert.equal(p.saved,true);assert.equal((await ledger.get(r.id)).records.at(-1).scores[active[3].id],0);
   await ledger.importData(base);const values=Object.fromEntries(active.map((p,i)=>[p.id,expected[i]]));await assert.rejects(ledger.mutate(r.id,'round',{version:r.version,playerIds:r.players.map(p=>p.id),scores:values}),/四位/);
  }
 }
 assert.equal(checked,192);
});

test('settlement, trend, fee records, historical details and companions use the correct shared rounds after substitution',async()=>{
 let r=await start();const ids=r.players.map(p=>p.id),score=await scoring(r.id);for(const [i,n]of [10,20,-20].entries())enter(score,i,n);await score.saveRound();r=await replace(r.id,ids[3],'戊');const eid=r.activePlayerIds[3],p=await scoring(r.id);for(const [i,n]of [5,-5,0,0].entries())enter(p,i,n);await p.saveRound();r=await ledger.get(r.id);const board=page('detail');board.onLoad({id:r.id});await board.refresh();assert.equal(board.data.participants.length,5);assert.equal(board.data.participants.find(p=>p.id===ids[3]).onTable,false);board.finish();board.multiplierInput(ev('2'));board.feeMode(ev('',{value:'aa'}));board.feeInput(ev('10'));await board.confirmSettlement();r=await ledger.get(r.id);const profile=(await ledger.load()).profile;
 assert.deepEqual(r.players.map(p=>view.score(r,p.id)),[28,28,-42,-22,-2]);assert.equal(Object.values(r.feeRecord.shares).reduce((a,n)=>a+n,0),10);const model=chart.model(r);assert.equal(model.series.length,5);for(const line of model.series)assert.equal(line.points.at(-1),view.score(r,line.id));assert.deepEqual(model.series.find(s=>s.id===eid).dash,[5,3]);
 const luck=view.companions([r],profile);assert.equal(luck.friends.find(p=>p.name==='丁').total,19);assert.equal(luck.friends.find(p=>p.name==='戊').total,9);assert.equal(luck.friends.find(p=>p.name==='乙').total,28);const companion=page('companion');await companion.onLoad({name:'丁'});assert.equal(companion.data.total,'+19');assert.equal(companion.data.rows[0].sharedSigned,'+19');assert.equal(companion.data.rows[0].mySigned,'+28');
 const history=page('history');await history.refresh();assert.equal(history.data.rows.find(x=>x.id===r.id).myScore,28);const analysis=page('analysis');await analysis.refresh();assert.equal(analysis.data.bars.find(x=>x.id===r.id).value,'+28');const bad=await ledger.exportData();bad.history.find(x=>x.id===r.id).records[1].playerIds[3]=ids[3];await assert.rejects(ledger.importData(bad),/四位/);
});

test('management page swaps new/returning players, cancels safely, resolves an ambiguous roster and refreshes scoring after return',async()=>{
 let r=await start();const p=page('players');await p.onLoad({id:r.id});const score=await scoring(r.id);score.managePlayers();assert.equal(navigation.at(-1),'/pages/players/players?id='+r.id);p.openSwap(ev('',{id:r.players[3].id}));p.nameInput(ev('戊'));p.closeSwap();assert.equal((await ledger.get(r.id)).players.length,4);p.openSwap(ev('',{id:r.players[3].id}));await p.confirmSwap();assert.match(p.data.error,/昵称/);p.nameInput(ev('戊'));await p.confirmSwap();assert.equal(p.data.swapping,false);assert.equal(p.data.resting[0].name,'丁');await score.onShow();assert.equal(score.data.rosterCount,5);assert.equal(score.data.entries.length,4);assert.ok(score.data.entries.some(p=>p.name==='戊'));
 const added=p.data.playing.find(p=>p.name==='戊');p.openSwap(ev('',{id:added.id}));p.selectIncoming(ev('',{id:r.players[3].id}));await p.confirmSwap();assert.equal(p.data.resting[0].name,'戊');assert.equal(p.data.playing[3].name,'丁');p.back();assert.match(navigation.at(-1),/detail\?id=/);
 const state=await ledger.exportData(),raw=state.rooms.find(x=>x.id===r.id);delete raw.activePlayerIds;await ledger.importData(state);const ambiguous=await scoring(r.id);assert.equal(ambiguous.data.needsLineup,true);for(let i=0;i<4;i++)enter(ambiguous,i,[10,20,-20,-10][i]);assert.equal(ambiguous.data.entries[4].value,'');assert.match(ambiguous.data.hint,/先确认.*补分参考/);await ambiguous.saveRound();assert.equal(ambiguous.saved,false);await p.refresh();assert.equal(p.data.needsLineup,true);const extra=p.data.choices.find(x=>!x.selected);p.selectPlayer(ev('',{id:extra.id}));assert.match(p.data.error,/只能选择四位/);p.selectPlayer(ev('',{id:p.data.selection[0]}));p.selectPlayer(ev('',{id:extra.id}));await p.confirmLineup();assert.equal(p.data.needsLineup,false);assert.equal(core.currentPlayers(await ledger.get(r.id)).length,4);
});

test('fun table names change without repetition, persist on create, and cannot change the historical title on refresh',async()=>{
 await start();const copy=require('../miniprogram/utils/table-copy');assert.ok(copy.names.length>=12);for(const name of copy.names){assert.ok(name.length<=20);assert.notEqual(copy.name(name,()=>0),name);}const create=page('create');await create.onLoad();assert.ok(copy.names.includes(create.data.name));const first=create.data.name;create.shuffleName();assert.notEqual(create.data.name,first);const chosen=create.data.name;await create.create();const r=(await ledger.load()).rooms[0];assert.equal(r.name,chosen);const board=page('detail');board.onLoad({id:r.id});await board.refresh();await board.refresh();assert.equal(board.data.room.name,chosen);
});
