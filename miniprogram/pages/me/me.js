const ledger=require('../../services/ledger');const view=require('../../utils/ledger-view');
const avatar=require('../../utils/profile-avatar');
Page({
 data:{profile:{name:'雀友'},stats:{},edit:false,name:'',draftAvatar:'',profileAvatarBroken:false,draftAvatarBroken:false,reviewFailed:false,help:'',error:'',local:true,backup:false,backupText:'',backupInfo:'',busy:false},
 stopEvent(){},
 onShow(){this.refresh();},async refresh(){try{const s=await ledger.load();this.setData({profileAvatarBroken:false,profile:s.profile,initial:s.profile.name.slice(0,1),stats:view.stats(s.history,s.profile),demo:!!s.demo,error:''});}catch(e){this.setData({error:e.message});}},
 edit(){this.setData({edit:true,name:this.data.profile.name,draftAvatar:this.data.profile.avatar||'',draftAvatarBroken:false,reviewFailed:false,error:''});},
 input(e){const value=e.detail&&e.detail.value;if(typeof value!=='string'||this.data.busy||!this.data.edit)return;this.setData({name:value,reviewFailed:value===this.data.name?this.data.reviewFailed:false,error:value===this.data.name&&this.data.reviewFailed?this.data.error:''});},
 nicknameReview(e){this.setData({reviewFailed:e.detail.pass===false,error:e.detail.pass===false?'昵称未通过微信校验，请修改后重试':''});},
 chooseAvatar(e){if(this.data.busy)return;if(e.detail.avatarUrl)this.setData({draftAvatar:e.detail.avatarUrl,draftAvatarBroken:false,error:''});},
 avatarError(e){const data=e.currentTarget&&e.currentTarget.dataset||{},draft=data.kind==='draft',current=draft?this.data.draftAvatar:this.data.profile.avatar;if(data.src&&data.src!==current)return;this.setData({[draft?'draftAvatarBroken':'profileAvatarBroken']:true});},
 close(){if(this.data.busy)return;this.setData({edit:false,help:'',backup:false,error:''});},
 async save(e){
  if(this.data.busy)return;const submitted=e&&e.detail&&e.detail.value;const name=submitted&&typeof submitted.nickname==='string'?submitted.nickname:this.data.name;this.setData({name:typeof name==='string'?name.trim():'',busy:true,error:''});let savedPath='';
  try{if(!this.data.name.trim())throw new Error('昵称不能为空');if(this.data.reviewFailed)throw new Error('昵称未通过微信校验，请修改后重试');if(this.data.name.trim().length>32)throw new Error('昵称最多 32 个字');
   const old=this.data.profile.avatar||'';savedPath=this.data.draftAvatar===old?old:await avatar.persist(this.data.draftAvatar);
   await ledger.profile({name:this.data.name,avatar:savedPath});if(old!==savedPath)avatar.remove(old);this.setData({edit:false});await this.refresh();wx.showToast({title:'个人资料已保存',icon:'success'});
  }catch(e){if(savedPath&&savedPath!==this.data.profile.avatar)avatar.remove(savedPath);this.setData({error:e.message});}finally{this.setData({busy:false});}
 },
 history(){wx.switchTab({url:'/pages/history/history'});},analysis(){wx.switchTab({url:'/pages/analysis/analysis'});},help(e){this.setData({help:e.currentTarget.dataset.kind,error:''});},
 async export(){try{const s=await ledger.load();const text=s.history.map(r=>{const x=view.room(r,s.profile);return x.date+' '+x.name+' 我的得分 '+x.mySigned;}).join('\n')||'还没有已结束牌局';wx.setClipboardData({data:'雀友记 · 我的牌局\n'+text,fail:()=>wx.showToast({title:'复制失败，请重试',icon:'none'})});}catch(e){this.setData({error:e.message});}},
 openBackup(){this.setData({backup:true,backupText:'',backupInfo:'',error:''});},
 async copyBackup(){try{const data=await ledger.exportData();wx.setClipboardData({data:JSON.stringify(data,null,2),success:()=>this.setData({backupInfo:'JSON 备份已复制，请粘贴到文件或备忘录保存。',error:''}),fail:()=>this.setData({error:'复制失败，请重试'})});}catch(e){this.setData({error:e.message});}},
 backupInput(e){this.setData({backupText:e.detail.value,backupInfo:'',error:''});},
 restore(){if(this.data.busy)return;let data;try{data=require('../../core/ledger').validate(JSON.parse(this.data.backupText));}catch(e){this.setData({error:'备份格式不正确，请粘贴完整的雀友记 JSON 备份。'});return;}this.setData({error:''});wx.showModal({title:'确认恢复备份？',content:'备份包含 '+data.rooms.length+' 张进行中牌桌、'+data.history.length+' 场历史。恢复会替换本机全部记录，请先备份当前数据。',success:async result=>{if(!result.confirm)return;this.setData({busy:true});try{await ledger.importData(data);this.setData({backupText:'',backupInfo:'备份已恢复，所有模块已更新。'});await this.refresh();wx.showToast({title:'备份已恢复',icon:'success'});}catch(e){this.setData({error:e.message});}finally{this.setData({busy:false});}}});}
});
