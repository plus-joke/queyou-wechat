// Generate the committed JSON once. Runtime only reads the file.
const fs=require('node:fs'),path=require('node:path'),core=require('../miniprogram/core/ledger');
const file=path.resolve(__dirname,'../miniprogram/mock/ledger.json'),seed=JSON.parse(fs.readFileSync(file,'utf8')),asOf=new Date(process.argv[2]||Date.now());
if(!Number.isFinite(asOf.getTime()))throw Error('Use an ISO date as the optional argument.');
if(!seed.retiredMocks)seed.retiredMocks=seed.history.map(r=>({id:r.id,signature:core.demoSignature(r)}));
if(seed.mockDatasetVersion<3)seed.retiredMocks.push(...seed.history.map(r=>({id:r.id,signature:core.demoSignature(r)})));
const shift=asOf.getTime()-Date.parse(seed.generatedAt);
for(const room of [...seed.rooms,...seed.available]){for(const key of ['createdAt','endedAt'])if(room[key])room[key]=new Date(Date.parse(room[key])+shift).toISOString();for(const record of room.records)record.at=new Date(Date.parse(record.at)+shift).toISOString();}
seed.history=[];seed.generatedAt=asOf.toISOString();seed.mockDatasetVersion=3;
const colors=['green','amber','blue','rose'],names=['小满','老陈','圆圆','小周','阿哲','阿宁','小夏','豆豆','阿杰','小鹿','小禾','老许'];
const combinations=[];for(let a=0;a<12;a++)for(let b=a+1;b<12;b++)for(let c=b+1;c<12;c++)if(!(a===0&&b===1&&c===2))combinations.push([a,b,c]);
const monthly=['冬日茶叙','新春相聚','春风小聚','雨后闲谈','初夏清欢','仲夏晚风','盛夏时光','八月茶局','秋日重逢','金秋小叙','初冬暖局','岁末欢聚'];
const days=[],start=new Date(Date.UTC(asOf.getUTCFullYear(),asOf.getUTCMonth()-23,1));
for(let n=0;n<24;n++){const d=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+n,1)),year=d.getUTCFullYear(),month=d.getUTCMonth(),current=n===23;for(const day of current?[1,Math.max(2,asOf.getUTCDate()-1)]:[3,18])days.push({year,month,day});if(n===22)for(const day of [8,26])days.push({year,month,day});}
let random=20261203;const rand=n=>{random=(Math.imul(random,1664525)+1013904223)>>>0;return random%n;},netScores=new Set();
for(const [i,day]of days.entries()){
 const n=i+1,id='mock50-'+String(n).padStart(3,'0'),created=Date.UTC(day.year,day.month,day.day,10+i%3),count=8+rand(9),combo=combinations[(i*17)%combinations.length];
 const players=[{id:id+'-p0',name:seed.profile.name,userId:seed.profile.id,color:colors[0]},...combo.map((j,k)=>({id:id+'-p'+(k+1),name:names[j],userId:'mock-friend-'+j,color:colors[k+1]}))];
 const multiplier=[1,2,3,2,1][i%5],tableFee=n%3===0&&n!==25?{mode:'aa',total:4*(2+n)}:{mode:'none',total:0};let target=n===25?0:(n%2?1:-1)*(23+n*7);
 while(netScores.has(Math.round((target*multiplier-(tableFee.mode==='aa'?Math.ceil(tableFee.total*100/4)/100:0))*100)))target+=n%2?1:-1;
 const scores=[];let running=0;for(let j=0;j<count;j++){let a=(rand(25)-12)*5,b=(rand(21)-10)*5,c=(rand(19)-9)*5;if(j===count-1)a=target-running;running+=a;if(a===0&&b===0&&c===0)b=5;scores.push([a,b,c,-a-b-c]);}
 const records=scores.map((values,j)=>({id:id+'-r'+j,at:new Date(created+(j+1)*8*60000).toISOString(),scores:Object.fromEntries(players.map((p,k)=>[p.id,values[k]])),note:j===0?'本场开始':j===count-1?'本场最后一局':'',actorId:seed.profile.id}));
 const room={id,code:String(820000+n),name:day.year+'年'+(day.month+1)+'月·'+monthly[day.month]+'·'+(i%2?'晚叙':'午聚'),hostId:seed.profile.id,demo:true,version:0,status:'finished',createdAt:new Date(created).toISOString(),endedAt:new Date(created+(count+1)*8*60000).toISOString(),players,records,multiplier,tableFee};
 if(tableFee.mode==='aa'){const fee=core.splitFee(players,tableFee);room.feeRecord={id:id+'-fee',at:room.endedAt,total:fee.total,shares:fee.shares};}
 // Additional November tables get their own titles as well as unique dates and rooms.
 if(n===47||n===48)room.name+='·重逢';
 netScores.add(Math.round(require('../miniprogram/utils/ledger-view').room(room,seed.profile).myScore*100));seed.history.push(room);
}
seed.history.sort((a,b)=>Date.parse(b.endedAt)-Date.parse(a.endedAt));core.validate(seed);
if(seed.history.length!==50||new Set(seed.history.map(r=>r.name)).size!==50)throw Error('Expected 50 unique games.');
fs.writeFileSync(file,JSON.stringify(seed,null,2)+'\n');console.log('Generated 50 unique games, '+seed.history.reduce((n,r)=>n+r.records.length,0)+' rounds.');
