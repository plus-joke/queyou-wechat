const core=require('../core/ledger');
const view=require('./ledger-view');
const PALETTE={green:'#427452',amber:'#ad8747',blue:'#628da6',rose:'#b77869'};
function model(room){
 const players=room.players.filter(p=>p.name),closed=room.status==='finished';
 const series=players.map((p,index)=>{let cents=0;const points=[0];for(const record of room.records){cents+=Math.round(core.delta(record,p.id)*view.factor(room)*100);points.push(cents/100);}if(closed)points.push(view.score(room,p.id));return {id:p.id,name:p.name,color:PALETTE[p.color]||PALETTE.green,dash:index>=4?[5,3]:[],points};});
 const values=[0,...series.flatMap(s=>s.points)],lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||2,pad=span*.12;
 return {series,min:lo===hi?-1:lo-pad,max:lo===hi?1:hi+pad,steps:room.records.length+(closed?1:0),endLabel:closed?'收盘':'第 '+room.records.length+' 局'};
}
function label(n){if(Math.abs(n)>=1e8)return view.tidy(n/1e8)+'亿';if(Math.abs(n)>=1e4)return view.tidy(n/1e4)+'万';return String(view.tidy(n));}
function drawTrend(page,room,isActive=()=>true){return new Promise((resolve,reject)=>{
 try{const chart=model(room);if(!isActive()){resolve(false);return;}page.createSelectorQuery().select('#trend-canvas').fields({node:true,size:true}).exec(result=>{
  try{if(!isActive()){resolve(false);return;}const item=result&&result[0];if(!item||!item.node||item.width<100||item.height<80)throw new Error('走势图尚未就绪，请重试');
   const canvas=item.node,ctx=canvas.getContext('2d'),info=typeof wx.getWindowInfo==='function'?wx.getWindowInfo():typeof wx.getSystemInfoSync==='function'?wx.getSystemInfoSync():{},ratio=info.pixelRatio||1,w=item.width,h=item.height;
   canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);ctx.scale(ratio,ratio);ctx.clearRect(0,0,w,h);ctx.font='11px sans-serif';
   const ticks=[chart.min,(chart.min+chart.max)/2,chart.max];const widths=ticks.map(n=>{const text=label(n),measure=ctx.measureText(text);return measure&&Number.isFinite(measure.width)?measure.width:text.length*7;});
   const left=Math.min(w*.42,Math.max(38,...widths)+12),right=w-18,top=20,bottom=h-34;
   const x=i=>left+i/Math.max(1,chart.steps)*(right-left),y=n=>top+(chart.max-n)/(chart.max-chart.min)*(bottom-top);
   ctx.lineWidth=1;ctx.fillStyle='#62765a';ctx.textAlign='right';ctx.textBaseline='middle';
   for(const n of ticks){ctx.strokeStyle='#e2e9da';ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(left,y(n));ctx.lineTo(right,y(n));ctx.stroke();ctx.fillText(label(n),left-8,y(n));}
   ctx.setLineDash([]);ctx.strokeStyle='#c8d9bb';ctx.beginPath();ctx.moveTo(left,y(0));ctx.lineTo(right,y(0));ctx.stroke();
   for(const s of chart.series){ctx.setLineDash(s.dash);ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineWidth=2;ctx.beginPath();s.points.forEach((n,i)=>i?ctx.lineTo(x(i),y(n)):ctx.moveTo(x(i),y(n)));ctx.stroke();ctx.beginPath();ctx.arc(x(s.points.length-1),y(s.points[s.points.length-1]),3,0,Math.PI*2);ctx.fill();}
   ctx.setLineDash([]);ctx.fillStyle='#62765a';ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillText('开局',left,h-10);ctx.textAlign='right';ctx.fillText(chart.endLabel,right,h-10);resolve(true);
  }catch(e){reject(e);}
 });}catch(e){reject(e);}
});}
module.exports={model,label,drawTrend,PALETTE};
