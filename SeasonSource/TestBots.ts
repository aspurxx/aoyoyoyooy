const assert=(await import("node:assert/strict")).default;
fs.mkdirSync("bot-profiles",{recursive:true});
let n=0;
for (const filename of fs.readdirSync("../BotArchive/Presets")){
 const preset=JSON.parse(fs.readFileSync("../BotArchive/Presets/"+filename,"utf8"));
 for (let major=19;major<=32;major++){
  const release=major===28?"28.30":major+".00";
  const file="bot-profiles/"+release+"-31511038.json";
  const p={schema:1,release,changelist:31511038,minimumBots:4,maximumBots:20,preset,roster:["Demo"],customNames:[],highTickFullLobbies:false};
  fs.writeFileSync(file,JSON.stringify(p));
  const response=await app.request("/fortnite/api/game/v2/matchmakingservice/ticket/player/test?bucketId=31511038:0:NAE:Playlist_DefaultSolo",{headers:{"user-agent":"Fortnite/++Fortnite+Release-"+release+"-CL-31511038"}});
  assert.equal(response.status,200);
  const ticket=await response.json();
  assert.equal(ticket.serviceUrl,"ws://127.0.0.1:5555");
  assert.equal(ticket.ticketType,"mms-player");
  assert.equal(JSON.stringify(ticket).includes("Demo"),false);
  const session=await (await app.request("/fortnite/api/matchmaking/session/test",{headers:{"user-agent":"Fortnite/++Fortnite+Release-"+release+"-CL-31511038"}})).json();
  assert.equal(session.serverAddress,"127.0.0.1");
  assert.equal(session.serverPort,7777);
  assert.equal(session.attributes.REGION_s,"NAE");
  assert.equal(session.attributes.PLAYLISTNAME_s,"Playlist_DefaultSolo");
  assert.equal(session.buildUniqueId,"31511038");
  assert.deepEqual(JSON.parse(fs.readFileSync(file+".queued","utf8")),p);
  n++;
 }
}
const {captureSnowBots}=await import("./utils/snowBots");
assert.equal(captureSnowBots(process.cwd(),"28.30","99999999"),false);
const bad=JSON.parse(fs.readFileSync("bot-profiles/28.30-31511038.json","utf8"));
bad.preset.Values.looting=101;
fs.writeFileSync("bot-profiles/28.30-31511038.json",JSON.stringify(bad));
assert.throws(()=>captureSnowBots(process.cwd(),"28.30","31511038"));
assert.equal(fs.existsSync("bot-profiles/28.30-31511038.json.queued"),false);
assert.equal(fs.existsSync("bot-profiles/19.00-31511038.json.queued"),true);
console.log("PASS",n,"tickets plus mismatch and invalid slider checks");
process.exit(0);

