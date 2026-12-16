#include <cmath>
#include <cstdio>
#include <cassert>
#include <windows.h>
struct FVector { float X=0,Y=0,Z=0; FVector operator+(FVector b)const{return {X+b.X,Y+b.Y,Z+b.Z};} };
namespace Syndicate {float Distance2D(FVector a,FVector b){return std::hypot(a.X-b.X,a.Y-b.Y);} }
namespace BotDifficulty {
enum { DefensiveBuilding,BuildFrequency };
float skill=1;bool disabled=false;
bool NoBuild(int){return disabled;}
float Pct(int,int){return skill;}
bool Allow(int,int,float){return true;}
}
struct Bot {
 struct Body{bool bIsInAnyStorm=false;float GetHealth(){return 100;}} body,*Pawn=&body;
 struct State{bool Active(){return false;}bool Get(){return false;}} FightBuild,WallEdit,QueuedBuild;
 bool HealingStarted=false,BoxActive=false,RampActive=false,HighGroundStage=false;
 int PC=1,Floor=1,Wall=2,mats=200,walls=0,tops=0;
 FVector LastSeen{1500,0,0};float LastSeenTime=10,LastDamageTime=10,NextBuild=0;
 int MaterialCount(){return mats;}
 bool BuildingCell(FVector& c,FVector& h,float& z){c={};h={256,256,192};z=384;return true;}
 int requested=0;
 bool Build(int kind,FVector at,float){
   assert(!requested);
   requested=kind;
   if(kind==Floor) assert(at.Z==384);
   else assert(at.Z==0);
   return true;
 }
 void Commit(bool placed){
   assert(requested);
   if(placed){if(requested==Floor)++tops;else ++walls;mats-=10;}
   requested=0;
   FinishSnowPiece(placed);
 }
 void SetFire(bool){} void SetADS(bool){}
 #include "SnowCover.h"
};
int main(int argc,char** argv){
 assert(argc==2);
 Bot b;
 if(argv[1][0]=='1' || argv[1][0]=='0'){assert(!b.TrySnowCover(13,{},false));return 0;}
 assert(b.SnowChapter()==argv[1][0]-'0');
 if(b.SnowChapter()!=5){
   int threshold=90-10*(b.SnowChapter()-2);
   BotDifficulty::skill=(threshold-1)*.01f;
   assert(!b.TrySnowCover(13,{},false));
   BotDifficulty::skill=threshold*.01f;
   assert(b.TrySnowCover(13,{},false));
   return 0;
 }
 BotDifficulty::skill=.59f;assert(!b.TrySnowCover(13,{},false));
 BotDifficulty::skill=.60f;BotDifficulty::disabled=true;assert(!b.TrySnowCover(13,{},false));
 BotDifficulty::disabled=false;b.mats=159;assert(!b.TrySnowCover(13,{},false));b.mats=200;
 for(int i=0;i<12;i++){assert(b.TrySnowCover(13+i*.24f,{},false));assert(b.SnowPiece==i);b.Commit(true);}
 assert(b.walls==8 && b.tops==4 && b.mats==80);
 b.mats=200;assert(!b.TrySnowCover(16,{},false));
 Bot c;assert(c.TrySnowCover(13,{},false));c.Commit(true);assert(!c.TrySnowCover(13.2f,{},true));assert(c.SnowPiece==0);
 Bot failed;assert(failed.TrySnowCover(13,{},false));
 assert(!failed.TrySnowCover(13.1f,{},false));
 failed.Commit(false);assert(failed.mats==200);
 assert(!failed.SnowPending && failed.SnowPiece==0 && !failed.TrySnowCover(13.3f,{},false));
 Bot d;d.LastSeen.X=400;assert(!d.TrySnowCover(13,{},false));
 puts("PASS Chapter 5 cover simulation");
}


