const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),view=require('../miniprogram/utils/ledger-view');
const setup=()=>{const initial=core.hydrate(seed),created=core.change(initial,'create',{name:'输赢测试桌',nickname:'A',names:['B','C','D']});return {state:created.state,room:created.result,ids:created.result.players.map(p=>p.id)};};
const input=(ids,values)=>Object.fromEntries(ids.map((id,i)=>[id,values[i]]));
test('A +10, B +20, C -20 automatically completes D -10; all seats may be the automatic seat',()=>{
 const {room,ids}=setup();const expected=[10,20,-20,-10];
 for(let auto=0;auto<4;auto++){const values=expected.map((n,i)=>i===auto?null:n);const scores=core.roundScores(room.players,input(ids,values));assert.deepEqual(ids.map(id=>scores[id]),expected);}
 assert.deepEqual(ids.map(id=>core.roundScores(room.players,input(ids,expected))[id]),expected);
 assert.deepEqual(ids.map(id=>core.roundScores(room.players,input(ids,[0,-10,10,null]))[id]),[0,-10,10,0]);
});
test('reject partial, fractional, oversized, unbalanced, all-zero and unknown-player scores',()=>{
 const {state,room,ids}=setup(),before=core.clone(state);
 for(const values of [[10,'','',null],[1.5,0,0,null],[100001,0,0,null],[100000,1,0,null],[10,20,-20,10],[0,0,0,null],[Infinity,0,0,null],['1e2',0,0,null],[true,0,0,null]]){
  assert.throws(()=>core.change(state,'round',{id:room.id,scores:input(ids,values)}));assert.deepEqual(state,before);
 }
 assert.throws(()=>core.roundScores(room.players,{...input(ids,[10,20,-20,null]),stranger:0}),/格式/);
 const empty=core.change(core.hydrate(seed),'create',{names:['','','']});assert.throws(()=>core.roundScores(empty.result.players,{}),/至少两位/);
 const two=core.change(core.hydrate(seed),'create',{names:['朋友','','']});const t=two.result.players.map(p=>p.id);assert.deepEqual(t.map(id=>core.roundScores(two.result.players,{[t[0]]:10})[id]),[10,-10,0,0]);assert.throws(()=>core.roundScores(two.result.players,{[t[0]]:10,[t[2]]:10}),/空座/);
});
test('rounds accumulate, persist and archive; duplicate submit is idempotent; undo restores everyone',()=>{
 let {state,room,ids}=setup();let change=core.change(state,'round',{id:room.id,scores:input(ids,[10,20,-20,null]),note:'第一局',requestId:'first'});state=change.state;room=change.result;
 assert.equal(room.records.length,1);assert.equal('from' in room.records[0],false);assert.equal('amount' in room.records[0],false);assert.deepEqual(room.players.map(p=>view.score(room,p.id)),[10,20,-20,-10]);
 assert.equal(core.change(state,'round',{id:room.id,scores:{},requestId:'first'}).result.records.length,1);
 assert.throws(()=>core.change(state,'round',{id:room.id,scores:input(ids,[-5,0,10,null]),version:room.version-1}),/刚刚更新/);
 change=core.change(state,'round',{id:room.id,scores:input(ids,[-5,0,10,null]),requestId:'second'});state=change.state;room=change.result;assert.deepEqual(room.players.map(p=>view.score(room,p.id)),[5,20,-10,-15]);
 assert.throws(()=>core.change(state,'undo',{id:room.id,recordId:room.records[0].id}),/刚刚更新/);
 change=core.change(state,'undo',{id:room.id,recordId:room.records[1].id});state=change.state;room=change.result;assert.deepEqual(room.players.map(p=>view.score(room,p.id)),[10,20,-20,-10]);
 assert.throws(()=>core.change(state,'finish',{id:room.id,version:room.version-1}),/刚刚更新/);
 change=core.change(state,'finish',{id:room.id,version:room.version});state=core.validate(JSON.parse(JSON.stringify(change.state)));room=core.get(state,room.id);assert.equal(room.status,'finished');assert.deepEqual(room.players.map(p=>view.score(room,p.id)),[10,20,-20,-10]);assert.throws(()=>core.change(state,'round',{id:room.id,scores:input(ids,[10,20,-20,null])}),/已结束/);assert.equal(view.stats(state.history,state.profile).total,view.signed(seed.history.reduce((n,r)=>n+view.room(r,seed.profile).myScore,0)+10));
});
test('old backups remain readable and can be continued with per-player round records',()=>{
 let {state,room,ids}=setup();const legacy={id:'legacy',from:ids[0],to:ids[1],amount:30,at:new Date().toISOString(),note:'旧记录'};state.rooms[0].records.push(legacy);core.validate(state);assert.deepEqual(room.players.map(p=>view.score(state.rooms[0],p.id)),[-30,30,0,0]);
 const continued=core.change(state,'round',{id:room.id,scores:input(ids,[10,20,-20,null])});assert.deepEqual(room.players.map(p=>view.score(continued.result,p.id)),[-20,50,-20,-10]);const rows=view.room(continued.result,state.profile).recordViews;assert.deepEqual(rows[1].scores.map(p=>p.value),['−30','+30','0','0']);
 const bad=core.clone(continued.state);bad.rooms[0].records[1].scores[ids[3]]=1;assert.throws(()=>core.validate(bad),/胜负记录/);
 const badKey=core.clone(continued.state);delete badKey.rooms[0].records[1].scores[ids[3]];assert.throws(()=>core.validate(badKey),/胜负记录/);
});
