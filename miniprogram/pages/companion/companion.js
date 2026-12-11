const share=require('../../utils/share');
const ledger=require('../../services/ledger');
const view=require('../../utils/ledger-view');
const dates=require('../../utils/date-range');
Page({onShareAppMessage(){return share.pageShare('companion');},
 data:{name:'',rows:[],total:'0',count:0,periodLabel:'全部时间',error:''},
 onLoad(options={}){this.options=options;this.setData({name:String(options.name||'')});return this.refresh();},
 onShow(){if(this.options)return this.refresh();},
 async refresh(){try{if(!this.data.name)throw new Error('请选择一位牌友');const state=await ledger.load(),options=this.options||{};let name=this.data.name;const known=new Set(state.history.flatMap(r=>r.players.map(p=>p.name)));if(!known.has(name)){try{const decoded=decodeURIComponent(name);if(known.has(decoded))name=decoded;}catch(e){}}this.setData({name});let rows=state.history,periodLabel='全部时间';if(options.range==='year'){const y=Number(options.year);if(!Number.isInteger(y)||y<1900||y>9999)throw new Error('年份不正确');rows=dates.filter(rows,{range:'year'},new Date(y,0,1));periodLabel=y+' 年';}if(options.range==='month'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(options.month||''))throw new Error('月份不正确');const [y,m]=options.month.split('-').map(Number);rows=dates.filter(rows,{range:'month'},new Date(y,m-1,1));periodLabel=options.month;}
 rows=rows.filter(r=>{const mine=r.players.find(p=>p.userId===state.profile.id);return mine&&view.sharedInfo(r,state.profile,this.data.name).count>0;}).sort((a,b)=>Date.parse(b.endedAt)-Date.parse(a.endedAt));this.setData({rows:rows.map(r=>({...view.room(r,state.profile),sharedSigned:view.signed(view.sharedInfo(r,state.profile,this.data.name).score)})),count:rows.length,total:view.signed(rows.reduce((sum,r)=>sum+view.sharedInfo(r,state.profile,this.data.name).score,0)),periodLabel,error:''});}catch(e){this.setData({error:e.message,rows:[],count:0,total:'0'});}},
 open(e){wx.navigateTo({url:'/pages/detail/detail?id='+e.currentTarget.dataset.id});},
 back(){wx.navigateBack({delta:1,fail:()=>wx.switchTab({url:'/pages/analysis/analysis'})});}
});
