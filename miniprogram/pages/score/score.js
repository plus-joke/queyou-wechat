const share=require('../../utils/share');
const core=require('../../core/ledger');
const ledger=require('../../services/ledger');
Page({onShareAppMessage(){return share.pageShare('score');},
 data:{room:null,rosterCount:0,needsLineup:false,entries:[],roundNumber:1,balance:'—',balanced:false,ready:false,completed:false,hint:'填写胜负分，唯一空缺的玩家会自动补齐',note:'',error:'',busy:false},
 async onLoad(options={}){this.id=options.id;await this.refresh();},
 onShow(){if(this.manageRequested){this.manageRequested=false;return this.refresh();}},
 managePlayers(){this.manageRequested=true;wx.navigateTo({url:'/pages/players/players?id='+this.id});},
 async refresh(){try{const r=await ledger.get(this.id);if(r.status!=='active')throw new Error('本场已收盘，不能继续计分');const needsLineup=r.players.length>4&&!r.activePlayerIds,playing=needsLineup?r.players:core.currentPlayers(r);const entries=playing.filter(p=>p.name).map(p=>({id:p.id,name:p.name,initial:p.name.slice(0,1),color:p.color,value:'',sign:1,done:false,generated:false}));if(entries.length<4)throw new Error('请先凑齐本局四位牌友，再开始计分');this.raw=r;this.saved=false;this.requestId=ledger.uid();this.setData({room:r,entries,needsLineup,rosterCount:r.players.filter(p=>p.name).length,roundNumber:r.records.length+1,note:'',error:''});this.updateRound();}catch(e){this.setData({error:e.message,room:null});}},
 values(){const entries=this.data.entries.filter(p=>p.value!=='');if(entries.length<this.data.entries.length-1)throw new Error('请填写其余玩家的分数，零分请填 0');return Object.fromEntries(entries.map(p=>[p.id,/^\d+$/.test(String(p.value))?p.sign*Number(p.value):'invalid']));},
 updateRound(allowFill=true){const entries=this.data.entries.map(p=>p.generated?{...p,value:'',sign:1,generated:false,done:false}:{...p});const filled=entries.filter(p=>p.value!==''),missing=entries.filter(p=>p.value==='');let ready=false,balance='—',balanced=false,hint='填写胜负分，唯一空缺的玩家会自动补齐';
  const valid=filled.every(p=>/^\d+$/.test(String(p.value))&&Number(p.value)<=100000),finished=filled.every(p=>p.done);
  if(!valid)hint=filled.some(p=>!/^\d+$/.test(String(p.value)))?'分数须为非负整数，用胜负选择方向':'单人分数超出范围';
  else if(this.data.needsLineup){const sum=filled.reduce((n,p)=>n+p.sign*Number(p.value),0),rest=-sum;hint='本场超过四位牌友，请先确认本局四人。'+(filled.length?'补分参考：'+(missing.length===1?missing[0].name:'其余未填玩家合计')+'应填'+(rest<0?'负 '+Math.abs(rest):rest>0?'胜 '+rest:'0')+' 分。':'');}
  else if(allowFill&&finished&&missing.length<=1){try{const values=Object.fromEntries(filled.map(p=>[p.id,p.sign*Number(p.value)]));
   if(missing.length===1){const sum=filled.reduce((n,p)=>n+p.sign*Number(p.value),0);if(Math.abs(sum)>100000)throw new Error('单人分数超出范围');Object.assign(missing[0],{value:String(Math.abs(sum)),sign:sum>0?-1:1,done:true,generated:true});values[missing[0].id]=-sum;}
   const total=Object.values(values).reduce((n,v)=>n+v,0);balance=String(total);balanced=total===0;core.roundScores(core.currentPlayers(this.raw),values);ready=true;hint='已平账，可以记下本局';
  }catch(e){hint=e.message;}}
  this.setData({entries,completed:allowFill&&valid&&finished&&missing.length<=1,balance,balanced,ready,hint});},
 roundInput(e){const i=this.data.entries.findIndex(p=>p.id===e.currentTarget.dataset.id);if(i<0)return;const value=String(e.detail.value??'');let entries=this.data.entries.map(p=>({...p}));
  // Clearing a different player keeps the previous result as a filled value, so the empty player can change.
  if(value===''&&!entries[i].generated)entries=entries.map(p=>({...p,generated:false}));
  Object.assign(entries[i],{value,done:false,generated:false});this.setData({entries,error:''});this.updateRound(false);},
 roundEnd(e){const i=this.data.entries.findIndex(p=>p.id===e.currentTarget.dataset.id);if(i<0)return;const p=this.data.entries[i],value=e.detail.value===undefined?p.value:String(e.detail.value);this.setData({['entries['+i+'].value']:value,['entries['+i+'].done']:value!=='',error:''});this.updateRound();},
 sign(e){const i=this.data.entries.findIndex(p=>p.id===e.currentTarget.dataset.id);if(i<0)return;this.setData({['entries['+i+'].sign']:Number(e.currentTarget.dataset.sign),['entries['+i+'].generated']:false,error:''});this.updateRound();},
 clearRound(){this.setData({entries:this.data.entries.map(p=>({...p,value:'',sign:1,done:false,generated:false})),note:'',error:''});this.updateRound();},
 input(e){this.setData({note:e.detail.value,error:''});},
 async saveRound(){if(this.data.busy||this.saved)return;this.setData({busy:true,error:''});try{if(this.data.needsLineup||this.data.entries.length!==4)throw new Error('请先确认本局四位参与者');this.setData({entries:this.data.entries.map(p=>({...p,done:p.value!==''}))});this.updateRound();const scores=core.roundScores(core.currentPlayers(this.raw),this.values());await ledger.mutate(this.id,'round',{scores,playerIds:this.data.entries.map(p=>p.id),note:this.data.note,requestId:this.requestId,version:this.raw.version});this.saved=true;wx.showToast({title:'本局已记下',icon:'success'});this.returnBoard();}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 returnBoard(){wx.navigateBack({delta:1,fail:()=>wx.redirectTo({url:'/pages/detail/detail?id='+this.id})});},
 cancel(){if(!this.data.busy)this.returnBoard();},
 home(){wx.switchTab({url:'/pages/index/index'});}
});
