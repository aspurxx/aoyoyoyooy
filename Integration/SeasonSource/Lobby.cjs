const fs=require("node:fs"),path=require("node:path");
const root=process.argv[2],route=path.join(root,"src/routes/data.ts");
let src=fs.readFileSync(route,"utf8");
function cut(start,end){
 const a=src.indexOf(start),b=src.indexOf(end,a);
 if(a<0||b<a)throw Error("Unexpected CMS route layout");
 src=src.slice(0,a)+src.slice(b);
}
if(src.includes("const atlasDiscordUrl")){
 cut("const atlasDiscordUrl","function setCmsNoCacheHeaders");
 cut("    content = Object.assign(","    if (version.build == 7.4)");
 src=src.replace(/ *applyAtlasLobbyMessaging\(content\);/g,"")
 .replace('const targetIslandCode = "set_br_playlists";','')
 .replace('createDynamicMotdCollection(targetIslandCode)','{contentType:"collection",contentId:"fortnite-br-br-motd-collection",contentMeta:"{}",contentItems:[]}')
 .replaceAll("atlas-tracking","snow-tracking");
}
if(/applyAtlasLobbyMessaging|createDynamicMotdCollection|@cipherfps|GqgakxU6bm/.test(src))throw Error("Unresolved promotion");
const cms=path.join(root,"static/cms"),changes=[];
for(const f of fs.readdirSync(cms).filter(f=>f.endsWith(".json"))){
 const p=path.join(cms,f),raw=fs.readFileSync(p,"utf8");
 if(!/cipherfps|GqgakxU6bm/i.test(raw))continue;
 const data=JSON.parse(raw,(key,v)=>{
  if(typeof v!=="string")return v;
  if(/^atlas$/i.test(v))return "Project Snow";
  if(/cipherfps|GqgakxU6bm|join our discord/i.test(v))return /^https?:/i.test(v)?"":"Project Snow";
  return v;
 });
 if(f==="fortnite-game_s15.json" && Array.isArray(data.contentItems)){
  const original=JSON.parse(raw);
  data.contentItems=data.contentItems.filter((_,i)=>!/cipherfps|GqgakxU6bm/i.test(JSON.stringify(original.contentItems[i])));
  if(!data.contentItems.length)data.contentMeta="{}";
 }
 changes.push([p,JSON.stringify(data)]);
}
for(const [p,value] of changes)fs.writeFileSync(p,value);
fs.writeFileSync(route,src);
console.log("Updated CMS files:",changes.length);
