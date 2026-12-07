const ledger=require('../../services/ledger');
const copy=require('../../utils/table-copy');
Page({
 data:{name:'',suggestedName:'',nickname:'',names:['','',''],busy:false,error:''},
 async onLoad(){try{const s=await ledger.load();const name=copy.name();this.setData({nickname:s.profile.name,name,suggestedName:name});}catch(e){this.setData({error:e.message});}},
 shuffleName(){if(this.data.busy)return;const name=copy.name(this.data.name);this.setData({name,suggestedName:name});},
 input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});},
 player(e){this.setData({['names['+e.currentTarget.dataset.index+']']:e.detail.value});},
 async create(){if(this.data.busy)return;this.setData({busy:true,error:''});try{if(!this.data.nickname.trim())throw new Error('请填写我的昵称');const r=await ledger.create({name:this.data.name,nickname:this.data.nickname,names:this.data.names});wx.redirectTo({url:'/pages/detail/detail?id='+r.id});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}}
});
