const {uid}=require('../core/ledger');
async function persist(path){
 if(!path)return '';
 const dir=wx.env&&wx.env.USER_DATA_PATH;
 if(dir&&path.startsWith(dir+'/queyou-avatar-'))return path;
 if(!dir||typeof wx.getFileSystemManager!=='function')throw new Error('当前环境无法保存头像，请在微信中重试');
 const manager=wx.getFileSystemManager(),extension=(path.match(/\.(png|jpe?g|webp)(?:\?.*)?$/i)||[])[1]||'png';
 const target=dir+'/queyou-avatar-'+uid()+'.'+extension;
 return new Promise((resolve,reject)=>manager.copyFile({srcPath:path,destPath:target,success:()=>resolve(target),fail:()=>reject(new Error('头像保存失败，请重新选择'))}));
}
function remove(path){const dir=wx.env&&wx.env.USER_DATA_PATH;if(!dir||!path||!path.startsWith(dir+'/queyou-avatar-'))return;try{wx.getFileSystemManager().unlink({filePath:path,fail:()=>{}});}catch(e){}}
module.exports={persist,remove};
