import {writeFile} from "node:fs/promises";
const owner="Joseg789";
async function get(path){
  const api=path.startsWith("/api/");
  const url=api?"https://api.github.com"+path.slice(4):"https://github.com"+path;
  const headers={"User-Agent":owner+"-profile","Accept-Language":"en-US"};
  if(api && process.env.GITHUB_TOKEN) headers.Authorization="Bearer "+process.env.GITHUB_TOKEN;
  const res=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error(path+" returned "+res.status);
  return api?res.json():res.text();
}

async function languages(){
  const totals=new Map();
  let repositories=0;
  for(let page=1;;page++){
    const repos=await get("/api/users/"+owner+"/repos?type=owner&per_page=100&page="+page);
    for(const repo of repos){
      if(repo.fork || repo.private || !repo.size || repo.name.toLowerCase()===owner.toLowerCase())continue;
      const stats=await get("/api/repos/"+owner+"/"+encodeURIComponent(repo.name)+"/languages");
      if(Object.keys(stats).length)repositories++;
      for(const [language,bytes] of Object.entries(stats))totals.set(language,(totals.get(language)||0)+bytes);
    }
    if(repos.length<100)break;
  }
  if(!repositories)throw Error("No language data");
  return {repositories,bytes:[...totals].sort((a,b)=>b[1]-a[1])};
}

async function activity(){
  const html=await get("/users/"+owner+"/contributions");
  const counts=new Map();
  for(const [,attrs,text] of html.matchAll(/<tool-tip\b([^>]*)>([^<]+)<\/tool-tip>/g)){
    const id=attrs.match(/\bfor="([^"]+)"/)?.[1];
    const value=text.trim().match(/^(No|[\d,]+) contributions? on /i)?.[1];
    if(id && value)counts.set(id,value==="No"?0:Number(value.replaceAll(",","")));
  }
  const calendar=[];
  for(const [tag] of html.matchAll(/<td\b[^>]*\bdata-date="[^"]+"[^>]*>/g)){
    const date=tag.match(/data-date="([\d-]+)"/)?.[1];
    const id=tag.match(/\bid="([^"]+)"/)?.[1];
    const value=counts.get(id);
    if(date && Number.isInteger(value))calendar.push([date,value]);
  }
  const days=calendar.sort(([a],[b])=>a.localeCompare(b)).slice(-365);
  if(days.length!==365 || days.some(([day],i)=>Date.parse(day)-Date.parse(days[0][0])!==i*86400000))
    throw Error("Incomplete contribution calendar. Keeping the last successful snapshot.");
  return days;
}

const colors=["#45E4EE","#7293FF","#B694FF","#FFAD78","#6EE7AF","#FF89C2"];
const escape=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const dateLabel=iso=>new Date(iso).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const text=(x,y,label,size=14,color="#EAF3FF",weight=500,anchor="start")=>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(label)}</text>`;
const box=(x,y,w,h,fill,rx=4)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
function card(title,description,content,foot){
  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="316" viewBox="0 0 460 316" role="img" aria-labelledby="title description">
<title id="title">${escape(title)}</title>
<desc id="description">${escape(description)}</desc>
<defs><linearGradient id="bg" x2="1" y2="0.5"><stop stop-color="#081424"/><stop offset="1" stop-color="#151a38"/></linearGradient>
<linearGradient id="highlight" x2="0" y2="1"><stop stop-color="#45E4EE"/><stop offset="1" stop-color="#407bff"/></linearGradient></defs>
${box(0,0,460,316,"url(#bg)",18)}
<g font-family="Arial, Helvetica, sans-serif">
${box(24,24,4,22,colors[0],2)}
${text(39,42,title,21,"#F5F9FF",700)}
${content}
${box(24,266,412,1,"#30405A")}
${text(24,294,foot,13,"#B7C7E0")}
</g></svg>\n`;
}

function languageChart({repositories,bytes},updated){
  const total=bytes.reduce((n,[,size])=>n+size,0);
  const parts=bytes.length<=6?bytes:[...bytes.slice(0,5),["Other",bytes.slice(5).reduce((n,[,size])=>n+size,0)]];
  const pct=size=>size/total<0.0005?"<0.1%":(100*size/total).toFixed(1)+"%";
  const legend=parts.map(([name,size])=>name+" "+pct(size)).join(", ");
  let start=0;
  let content=text(118,161,repositories,35,"#FFFFFF",700,"middle")+text(118,182,"public repos",14,"#B7C7E0",500,"middle");
  const perimeter=2*Math.PI*74;
  for(const [index,[name,size]] of parts.entries()){
    const color=colors[index],length=perimeter*size/total;
    const y=157+(index-(parts.length-1)/2)*31;
    const segment=length-Math.min(3,length*0.12);
    content+=`<circle cx="118" cy="156" r="74" transform="rotate(-90 118 156)" stroke="${color}" stroke-width="19" fill="none" stroke-dasharray="${segment} ${perimeter-segment}" stroke-dashoffset="${-start}"/>\n`;
    start+=length;
    content+=box(226,y-6,11,11,color,3)+text(246,y+5,name,15)+text(435,y+5,pct(size),15,color,700,"end");
  }
  return card("Most Used Languages",legend,content,"Share of code by bytes  ·  "+dateLabel(updated));
}

function activityChart(days){
  const total=days.reduce((n,[,v])=>n+v,0);
  const active=days.filter(([,v])=>v>0).length;
  const peak=Math.max(...days.map(([,v])=>v));
  const months=new Map();
  for(const [date,count] of days){
    const key=date.slice(0,7);
    months.set(key,(months.get(key)||0)+count);
  }
  const maximum=Math.max(1,...months.values());
  let content="";
  for(const [index,[label,count]] of [["Contributions",total],["Active days",active],["Best day",peak]].entries()){
    const x=24+index*148;
    content+=text(x,90,count,30,colors[index],700)+text(x,112,label,14,"#B7C7E0");
  }
  const step=412/months.size;
  content+=box(24,227,412,1,"#33415F");
  for(const [i,[date,value]] of [...months].entries()){
    const x=24+(i+0.5)*step;
    const h=value?Math.max(3,80*value/maximum):0;
    const label=new Date(date+"-01").toLocaleDateString("en-US",{month:"short",timeZone:"UTC"});
    if(value)content+=box(x-9,227-h,18,h,value===maximum?"url(#highlight)":"#708CFA",Math.min(h/2,4))+text(x,220-h,value,12,"#DFEAFF",600,"middle");
    content+=text(x,247,label,11.5,"#B7C7E0",500,"middle");
  }
  return card("Last 365 Days",total+" contributions on "+active+" active days. Peak of "+peak+" in one day.",content,
    dateLabel(days[0][0])+" – "+dateLabel(days.at(-1)[0])+"  ·  Monthly totals");
}

async function render(days,stats){
  await writeFile("profile/languages.svg",languageChart(stats,days.at(-1)[0]));
  await writeFile("profile/contributions.svg",activityChart(days));
}

await render(await activity(),await languages());
