const assert=require('node:assert/strict');
(async()=>{
 const u='http://127.0.0.1:3551';
 assert.equal((await (await fetch(u+'/snow/health')).json()).service,'SnowBackend');
 const releases=[...Array.from({length:22},(_,i)=>(i+11)+'.00'),'12.50','28.30'];
 for(const v of releases){
 const get=async path=>{const r=await fetch(u+'/fortnite/api/'+path,{headers:{'user-agent':'Fortnite/++Fortnite+Release-'+v+'-CL-31511038'}});assert.equal(r.status,200);return r.json()};
 const id=String(100000+releases.indexOf(v));
 const t=await get('game/v2/matchmakingservice/ticket/player/test?bucketId='+id+':0:NAE:Playlist_DefaultSolo');
 assert.equal(t.serviceUrl,'ws://127.0.0.1:5555');
 const m=await get('matchmaking/session/snowtest');
 assert.equal(m.serverAddress,'127.0.0.1');assert.equal(m.serverPort,7777);assert.equal(m.buildUniqueId,id);assert.equal(m.attributes.REGION_s,'NAE');
 assert.equal(m.attributes.PLAYLISTNAME_s,'Playlist_DefaultSolo');
 }
 console.log('Passed '+releases.length+' ticket and session cases');
 const r=await fetch(u+'/fortnite/api/cloudstorage/system'); console.log((await r.json()).map(x=>x.filename));
})().catch(err=>{console.error(err);process.exitCode=1});

