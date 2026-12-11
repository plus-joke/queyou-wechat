const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
const lists=require('../../utils/list-filter');
Page({onShareAppMessage(){return share.pageShare('analysis');},onShareTimeline(){return share.pageTimeline('analysis');},
 data:{range:'all',year:'',month:'',years:[],yearIndex:0,stats:{},friends:[],friendCount:0,hasMoreFriends:false,bars:[],luck:{good:[],bad:[]},error:''},
 onShow(){this.refresh();},
 async refresh(){try{this.state=await ledger.load();const now=new Date(),years=[...new Set([String(now.getFullYear()),...this.state.history.map(r=>String(new Date(r.endedAt).getFullYear()))])].sort().reverse(),year=this.data.year||String(now.getFullYear());this.setData({years,year,yearIndex:Math.max(0,years.indexOf(year)),month:this.data.month||view.dateKey(now).slice(0,7),demo:!!this.state.demo,error:''});this.compute();}catch(e){this.setData({error:e.message});}},
 range(e){this.setData({range:e.currentTarget.dataset.value,error:''});this.compute();},
 yearChange(e){const year=this.data.years[Number(e.detail.value)];if(!year)return;this.setData({year,yearIndex:Number(e.detail.value),error:''});this.compute();},
 monthChange(e){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(e.detail.value)){this.setData({error:'请选择有效月份'});return;}this.setData({month:e.detail.value,error:''});this.compute();},
 compute(){if(!this.state)return;const s=this.state;const rows=lists.periodRows(s.history,this.data).rows;
  const games=rows.map(r=>view.room(r,s.profile)).sort((a,b)=>Date.parse(a.endedAt)-Date.parse(b.endedAt)),luck=view.companions(rows,s.profile),max=Math.max(1,...games.map(r=>Math.abs(r.myScore)));
  const bars=games.map(r=>({id:r.id,date:r.date.slice(5,10).replace('-','/'),value:r.mySigned,tone:r.tone,height:Math.round(Math.abs(r.myScore)/max*150)+3}));this.setData({stats:view.stats(rows,s.profile),friends:luck.friends.slice(0,6),friendCount:luck.friends.length,hasMoreFriends:luck.friends.length>6,luck,bars});
 },
 moreFriends(){if(!this.data.hasMoreFriends)return;wx.navigateTo({url:'/pages/friends/friends?'+lists.query(this.data,['range','year','month'])});},
 openCompanion(e){const name=e.currentTarget.dataset.name;if(!name)return;wx.navigateTo({url:'/pages/companion/companion?name='+encodeURIComponent(name)+'&range='+this.data.range+'&year='+this.data.year+'&month='+this.data.month});},
 openRecord(e){const id=e.currentTarget.dataset.kind==='loss'?this.data.stats.lossId:this.data.stats.bestId;if(id)wx.navigateTo({url:'/pages/detail/detail?id='+id});},
 openGame(e){wx.navigateTo({url:'/pages/detail/detail?id='+e.currentTarget.dataset.id});}
});
