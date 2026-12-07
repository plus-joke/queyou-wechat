const core=require('../core/ledger');
let seed;
function loadSeed(){
 if(seed)return seed;
 try{const json=wx.getFileSystemManager().readFileSync('mock/ledger.json','utf8');seed=core.validate(JSON.parse(json));return seed;}
 catch(e){throw new Error('读取示例 JSON 失败，请重新编译或重试');}
}
const KEY='queyou-native-local-v3';
function read(){
 let saved;try{saved=wx.getStorageSync(KEY);}catch(e){throw new Error('读取本地记录失败，请检查微信存储设置');}
 if(saved){let current;try{current=core.normalize(core.validate(saved));}catch(e){throw new Error('本地记录格式异常，原数据已保留，请检查备份');}
  const next=core.mergeDemoHistory(current,loadSeed());if(next!==current)write(next);return next;
 }
 const first=core.hydrate(loadSeed());write(first);return first;
}
function write(next){try{wx.setStorageSync(KEY,core.clone(next));}catch(e){throw new Error('保存失败，请检查微信存储空间；本次修改未写入');}}
function commit(action,input){const changed=core.change(read(),action,input);write(changed.state);return changed.result;}
async function load(){return core.read(read());}
async function profile(input){commit('profile',typeof input==='string'?{name:input}:input);return load();}
async function create(input){return commit('create',input);}
async function get(id){return core.get(read(),id);}
async function mutate(id,action,data){return commit(action,{...data,id});}
async function lookup(code){return core.lookup(read(),code);}
async function join(code,seatId,name){return commit('join',{code,seatId,name});}
async function invite(id){return core.invite(read(),id);}
async function receive(invite){write(core.receive(read(),invite));return invite.room.code;}
async function exportData(){return read();}
async function importData(input){const data=core.normalize(core.validate(core.clone(input)));write(data);return load();}
module.exports={load,profile,create,get,mutate,lookup,join,invite,receive,exportData,importData,uid:core.uid,KEY};
