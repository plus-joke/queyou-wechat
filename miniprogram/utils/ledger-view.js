const { delta,splitFee,currentPlayers,recordPlayers } = require('../core/ledger');
const tidy=n=>Math.round(n*100)/100;
const signed=n=>{n=tidy(n);return n>0?'+'+n:n<0?'−'+Math.abs(n):'0';};
const rawScore=(r,id)=>r.records.reduce((a,t)=>a+delta(t,id),0);
const factor=r=>r.status==='finished'?(r.multiplier||1):1;
const feeShare=(r,id)=>r.status==='finished'?(splitFee(r.players,r.tableFee).shares[id]||0):0;
const grossScore=(r,id)=>tidy(rawScore(r,id)*factor(r));
const score=(r,id)=>tidy(grossScore(r,id)-feeShare(r,id));
const pad=n=>String(n).padStart(2,'0');
const dateKey=at=>{const d=new Date(at);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
const when=at=>{const d=new Date(at);return dateKey(at)+' '+pad(d.getHours())+':'+pad(d.getMinutes());};
function room(r,profile){
 const me=r.players.find(p=>p.userId===profile.id)||r.players[0],n=score(r,me.id);
 const host=r.players.find(p=>p.userId===r.hostId||p.id===r.hostId)||null,hostName=r.hostName||(host&&host.name)||'';
 return {...r,hostName,isHost:!!(profile&&r.hostId===profile.id),lineupViews:(r.lineupChanges||[]).map(t=>{const out=r.players.find(p=>p.id===t.outId)||{},incoming=r.players.find(p=>p.id===t.inId)||{},swap=!!out.name;return {...t,phase:t.afterRound?'第 '+t.afterRound+' 局后':'开局前',time:when(t.at),kind:swap?'swap':'add',label:swap?'换人':'添加',outName:out.name||'空位',inName:incoming.name||'牌友'};}),multiplier:r.multiplier||1,feeTotal:splitFee(r.players,r.tableFee).total,feeRecordView:r.status==='finished'&&splitFee(r.players,r.tableFee).total?{time:when(r.feeRecord?r.feeRecord.at:r.endedAt),total:splitFee(r.players,r.tableFee).total,players:r.players.filter(p=>p.name).map(p=>({id:p.id,name:p.name,signed:signed(-feeShare(r,p.id))}))}:null,myScore:n,mySigned:signed(n),tone:n>0?'positive':n<0?'negative':'muted',date:when(r.endedAt||r.createdAt),count:r.records.length,players:r.players.map(p=>{const n=score(r,p.id);return {...p,host:!!r.hostId&&(p.userId===r.hostId||p.id===r.hostId),onTable:currentPlayers(r).some(x=>x.id===p.id),avatar:p.userId===profile.id?profile.avatar||p.avatar||'':p.avatar||'',initial:p.name?p.name.slice(0,1):'待',feeShare:feeShare(r,p.id),feeSigned:signed(-feeShare(r,p.id)),grossSigned:signed(grossScore(r,p.id)),rawScore:rawScore(r,p.id),rawSigned:signed(rawScore(r,p.id)),signed:signed(n),score:n,tone:n>0?'positive':n<0?'negative':'muted',mine:p.id===me.id};}),recordViews:r.records.slice().reverse().map((t,i)=>({...t,index:r.records.length-i,feeText:t.tableFee?(t.tableFee.mode==='aa'?'本场台费均 A '+t.tableFee.total+' 分 · 收盘扣除':'本场不收台费'):'',scores:r.players.filter(p=>p.name).map(p=>({id:p.id,name:p.name,value:recordPlayers(r,t).includes(p.id)?signed(delta(t,p.id)):'—',tone:delta(t,p.id)>0?'positive':delta(t,p.id)<0?'negative':'muted'})),time:when(t.at)}))};
}
function latest(rows){return rows.filter(r=>r.status==='active').slice().sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))[0]||null;}
function stats(rows,profile){
 const games=rows.map(r=>room(r,profile)).sort((a,b)=>Date.parse(b.endedAt||b.createdAt)-Date.parse(a.endedAt||a.createdAt)),total=tidy(games.reduce((a,r)=>a+r.myScore,0)),wins=games.filter(r=>r.myScore>0).length;
 const best=games.filter(r=>r.myScore>0).sort((a,b)=>b.myScore-a.myScore)[0],loss=games.filter(r=>r.myScore<0).sort((a,b)=>a.myScore-b.myScore)[0];
 return {count:games.length,wins,total:signed(total),rate:games.length?Math.round(wins/games.length*100):0,best:best?signed(best.myScore):'0',worst:loss?String(Math.abs(loss.myScore)):'0',bestId:best?best.id:'',lossId:loss?loss.id:'',average:games.length?signed(total/games.length):'0'};
}
function sharedInfo(r,profile,name){
 const me=r.players.find(p=>p.userId===profile.id),friend=r.players.find(p=>p.name===name&&(!me||p.id!==me.id));
 if(!me||!friend)return {count:0,score:0};
 const mine=r.records.filter(t=>recordPlayers(r,t).includes(me.id)),shared=mine.filter(t=>recordPlayers(r,t).includes(friend.id));
 if(!shared.length)return {count:0,score:0};
 const raw=shared.reduce((sum,t)=>sum+delta(t,me.id),0),fee=feeShare(r,me.id)*(shared.length/Math.max(1,mine.length));
 return {count:shared.length,score:tidy(raw*factor(r)-fee)};
}
function companions(rows,profile){
 const map=Object.create(null);
 for(const r of rows){if(r.status!=='finished')continue;const me=r.players.find(p=>p.userId===profile.id);if(!me)continue;for(const p of r.players.filter(p=>p.name&&p.id!==me.id)){const shared=sharedInfo(r,profile,p.name);if(!shared.count)continue;const key=p.name;if(!map[key])map[key]={name:p.name,count:0,total:0,initial:p.name.slice(0,1),color:p.color};map[key].count++;map[key].total=tidy(map[key].total+shared.score);}}
 const friends=Object.values(map).map(p=>({...p,signed:signed(p.total)})).sort((a,b)=>b.count-a.count);
 const max=Math.max(0,...friends.map(p=>p.total)),min=Math.min(0,...friends.map(p=>p.total));
 return {friends,good:max>0?friends.filter(p=>p.total===max):[],bad:min<0?friends.filter(p=>p.total===min):[]};
}
module.exports={sharedInfo,signed,score,rawScore,grossScore,feeShare,factor,tidy,dateKey,when,room,stats,companions,latest};
