    // The host sets this per process. Older hosts and unknown builds opt out.
    static int SnowChapter()
    {
        static const int Chapter=[] {
            wchar_t Value[2]{};
            if (::GetEnvironmentVariableW(L"SNOW_BOT_CHAPTER",Value,2)!=1 ||
                Value[0]<L'2' || Value[0]>L'5') return 0;
            return int(Value[0]-L'0');
        }();
        return Chapter;
    }
    int SnowPiece=0;
    bool SnowPending=false;
    void FinishSnowPiece(bool Placed)
    {
        if(!SnowPending) return;
        SnowPending=false;
        SnowPiece=Placed ? (SnowPiece+1)%12 : 0;
    }
    float SnowUntil=0, SnowRetry=0, SnowHeight=0;
    FVector SnowCenter{}, SnowHalf{};

    bool TrySnowCover(float Now, FVector Here, bool Visible)
    {
        const int Chapter=SnowChapter();
        if(!Chapter || SnowPending) return false;
        const auto Distance=Syndicate::Distance2D(Here,LastSeen);
        if(Visible || Distance<950.f || Distance>3200.f || Now-LastSeenTime>7.f ||
           Pawn->bIsInAnyStorm || Pawn->GetHealth()<70.f || HealingStarted || BoxActive ||
           FightBuild.Active() || RampActive || HighGroundStage || WallEdit.Active() ||
           QueuedBuild.Get() || BotDifficulty::NoBuild(PC) || MaterialCount()<10)
        { SnowPiece=0; return false; }
        if(!SnowPiece)
        {
            if(Now<SnowRetry || Now<NextBuild || MaterialCount()<160 ||
               Now-LastDamageTime>5.f ||
               BotDifficulty::Pct(PC,BotDifficulty::DefensiveBuilding)*100.f+.001f < 90-10*(Chapter-2) ||
               !BotDifficulty::Allow(PC,BotDifficulty::BuildFrequency,Now) ||
               !BuildingCell(SnowCenter,SnowHalf,SnowHeight)) return false;
            SnowLeft=LastSeen.X>SnowCenter.X; SnowDown=LastSeen.Y>SnowCenter.Y;
            SnowUntil=Now+3.8f;
            SnowRetry=Now+16.f;
        }
        if(Now>SnowUntil || Syndicate::Distance2D(Here,SnowCenter)>430.f ||
           std::abs(Here.Z-SnowCenter.Z)>SnowHeight)
        { SnowPiece=0; return false; }
        // Half-cell coordinates. Expand away from the last observed opponent.
        struct Step { int X,Y,Yaw; };
        static constexpr Step Plan[]={
            {-1,0,270},{0,-1,360},{-1,2,270},{2,-1,360},
            {3,0,90},{0,3,180},{3,2,90},{2,3,180},
            {0,0,0},{0,2,0},{2,0,0},{2,2,0}
        };
        const auto S=Plan[SnowPiece];
        const bool Ceiling=SnowPiece>=8;
        const int X=SnowLeft?-1:1, Y=SnowDown?-1:1;
        auto At=SnowCenter+FVector(X*S.X*SnowHalf.X,Y*S.Y*SnowHalf.Y,Ceiling?SnowHeight:0.f);
        int Yaw=S.Yaw;
        if(!Ceiling && ((S.Yaw%180==90)?SnowLeft:SnowDown)) Yaw=(Yaw+180)%360;
        if(!Build(Ceiling?Floor:Wall,At,float(Yaw)))
        { SnowPiece=0; return false; }
        SetFire(false);SetADS(false);
        SnowPending=true;
        return true;
    }
    bool SnowLeft=false,SnowDown=false;



