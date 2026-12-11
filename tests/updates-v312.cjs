const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {wxmlToJs}=require('miniprogram-compiler');
const core=require('../miniprogram/core/ledger'),seed=require('../miniprogram/mock/ledger.json'),view=require('../miniprogram/utils/ledger-view');
const render=new Function('global','window',wxmlToJs(path.resolve(__dirname,'../miniprogram')))({},{});
const nodes=n=>typeof n==='string'||!n?[]:[n,...(n.children||[]).flatMap(nodes)];
const has=(n,c)=>String(n.attr?.class||'').split(/\s+/).includes(c);
const text=n=>typeof n==='string'?n:(n.children||[]).map(text).join('');
function board(r,profile){const room=view.room(r,profile),participants=room.players.filter(p=>p.name);return render('pages/detail/detail.wxml')({room,participants,tableWidth:participants.length>4?(110+participants.length*150)+'rpx':'100%',canScore:r.status==='active',canUndo:!!r.records.length});}
function start(withRound=true){let c=core.change(core.hydrate(seed),'create',{nickname:'甲',names:['乙','丙','丁']});if(withRound)c=core.change(c.state,'round',{id:c.result.id,version:c.result.version,playerIds:c.result.players.map(p=>p.id),scores:Object.fromEntries(c.result.players.map((p,i)=>[p.id,[10,20,-20,-10][i]]))});return c;}
function finish(c,fee,multiplier=2){return core.change(c.state,'finish',{id:c.result.id,version:c.result.version,multiplier,tableFee:fee});}

test('historical fee row precedes the latest round, matches participant shares and settlement without charging twice, including no fee, legacy, empty and substituted tables',()=>{
 let opened=start();opened=core.change(opened.state,'round',{id:opened.result.id,version:opened.result.version,playerIds:opened.result.players.map(p=>p.id),scores:Object.fromEntries(opened.result.players.map((p,i)=>[p.id,[-3,0,1,2][i]]))});const activeNodes=nodes(board(opened.result,opened.state.profile));assert.equal(activeNodes.filter(n=>has(n,'table-fee')).length,0);assert.equal(activeNodes.filter(n=>has(n,'participant-fee')).length,0);
 const aa=finish(opened,{mode:'aa',total:3.01}),none=finish(opened,{mode:'none',total:0});
 const legacy=core.clone(aa);delete legacy.result.feeRecord;
 let five=start();five=core.change(five.state,'substitute',{id:five.result.id,version:five.result.version,outId:five.result.players[3].id,name:'戊'});five=finish(five,{mode:'aa',total:10});
 const empty=finish(start(false),{mode:'aa',total:4}),emptyNone=finish(start(false),{mode:'none',total:0});
 for(const c of [aa,none,legacy,five,empty,emptyNone]){
  const before=core.clone(c.result),r=c.result,profile=c.state.profile,tree=board(r,profile),all=nodes(tree),participants=r.players.filter(p=>p.name),fee=core.splitFee(r.players,r.tableFee),rows=all.filter(n=>has(n,'table-fee'));
  assert.equal(rows.length,1);const row=rows[0],cells=nodes(row).filter(n=>has(n,'score-cell'));assert.deepEqual(cells.map(text),participants.map(p=>view.signed(-fee.shares[p.id])));assert.equal(all.filter(n=>has(n,'participant-fee')).length,participants.length);
  for(const p of participants){const card=all.find(n=>has(n,'participant')&&nodes(n).some(x=>has(x,'participant-name')&&text(x).replace('房主','')===p.name));assert.equal(text(nodes(card).find(x=>has(x,'participant-fee'))),'台费 '+fee.shares[p.id]+' 分');}
  const table=all.find(n=>has(n,'score-table')),direct=table.children.filter(n=>typeof n!=='string'),feeIndex=direct.findIndex(n=>has(n,'table-fee'));assert.equal(feeIndex,1);if(r.records.length){const round=direct.find(n=>has(n,'table-row')&&!has(n,'table-head')&&!has(n,'table-fee'));assert.ok(direct.indexOf(round)>feeIndex);assert.match(text(round),new RegExp('第 '+r.records.length+' 局'));}
  const note=all.find(n=>has(n,'fee-row-note'));assert.match(text(note),fee.total?/收盘扣一次，不乘倍率/:/本场不收台费/);assert.equal(all.filter(n=>has(n,'fee-ledger')).length,0);
  assert.deepEqual(r,before);assert.equal(view.tidy(r.players.reduce((sum,p)=>sum+view.score(r,p.id),0)),-fee.total||0);
 }
 assert.deepEqual(nodes(board(aa.result,aa.state.profile)).find(n=>has(n,'table-fee')).children.filter(n=>typeof n!=='string').slice(1).map(text),['−0.76','−0.75','−0.75','−0.75']);
});
