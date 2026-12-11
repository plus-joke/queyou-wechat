const share=require('../../utils/share');
const core=require('../../core/ledger');
const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
Page({onShareAppMessage(){return share.pageShare('players');},
 data:{room:null,playing:[],resting:[],choices:[],needsLineup:false,selection:[],selectionCount:0,swapping:false,adding:false,vacantCount:0,outId:'',outName:'',inId:'',newName:'',error:'',busy:false},
 onLoad(options={}){this.id=options.id;return this.refresh();},
 async refresh(){try{const r=await ledger.get(this.id);if(r.status!=='active')throw new Error('本场已经收盘，不能换人');this.raw=r;const playing=core.currentPlayers(r),ids=playing.map(p=>p.id),decorate=p=>({...p,initial:p.name?p.name.slice(0,1):'待',empty:!p.name,signed:view.signed(view.rawScore(r,p.id))});const selection=ids.filter(id=>r.players.some(p=>p.id===id&&p.name));this.setData({room:r,playing:playing.map(decorate),vacantCount:playing.filter(p=>!p.name).length,resting:r.players.filter(p=>p.name&&!ids.includes(p.id)).map(decorate),choices:r.players.filter(p=>p.name).map(p=>({...decorate(p),selected:selection.includes(p.id)})),needsLineup:r.players.length>4&&!r.activePlayerIds,selection,selectionCount:selection.length,error:''});}catch(e){this.setData({room:null,error:e.message});}},
 // 空位走「添加」，有人的座位走「换人」，弹层文案与按钮都按这个开关切换。
 openSwap(e){if(this.data.busy)return;const out=this.data.playing.find(p=>p.id===e.currentTarget.dataset.id);if(!out)return;this.setData({swapping:true,adding:!out.name,outId:out.id,outName:out.name||'',inId:'',newName:'',error:''});},
 closeSwap(){if(!this.data.busy)this.setData({swapping:false,error:''});},
 stopEvent(){},
 nameInput(e){this.setData({newName:e.detail.value,inId:'',error:''});},
 selectIncoming(e){this.setData({inId:e.currentTarget.dataset.id,newName:'',error:''});},
 async confirmSwap(){if(this.data.busy)return;const adding=this.data.adding;this.setData({busy:true,error:''});try{await ledger.mutate(this.id,'substitute',{version:this.raw.version,outId:this.data.outId,...(this.data.inId?{inId:this.data.inId}:{name:this.data.newName})});this.setData({swapping:false});await this.refresh();wx.showToast({title:adding?'已添加，开始记分':'已换人，旧分数保留',icon:'none'});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 selectPlayer(e){if(this.data.busy)return;const id=e.currentTarget.dataset.id;if(!this.data.choices.some(p=>p.id===id))return;const ids=this.data.selection.includes(id)?this.data.selection.filter(x=>x!==id):[...this.data.selection,id];if(ids.length>4){this.setData({error:'每局只能选择四位玩家，请先取消一位'});return;}this.setData({selection:ids,selectionCount:ids.length,choices:this.data.choices.map(p=>({...p,selected:ids.includes(p.id)})),error:''});},
 async confirmLineup(){if(this.data.busy)return;this.setData({busy:true,error:''});try{await ledger.mutate(this.id,'lineup',{playerIds:this.data.selection,version:this.raw.version});await this.refresh();wx.showToast({title:'本局四人已确认',icon:'success'});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}},
 back(){if(this.data.busy)return;wx.navigateBack({delta:1,fail:()=>wx.redirectTo({url:'/pages/detail/detail?id='+this.id})});},
 onHide(){if(!this.data.busy)this.setData({swapping:false});}
});
