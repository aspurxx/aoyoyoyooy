using System;
using System.IO;
using System.Text.Json;
using SyndicateLauncher.Models;
using SyndicateLauncher.Services;

namespace SyndicateLauncher.ViewModels;

public sealed partial class MainViewModel
{
    internal string ExportSnowBots(BuildInfo build)
    {
        var options=MatchOptions.Parse(_settings.BotCountRange,_settings.EditOnRelease);
        var preset=_currentPreset.Copy();
        preset.Validate();
        var directory=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Project Snow","SnowBackend","bot-profiles");
        Directory.CreateDirectory(directory);
        var path=Path.Combine(directory,build.Version+"-"+build.Changelist+".json");
        var profile=new {
            schema=1, release=build.Version, changelist=build.Changelist,
            minimumBots=options.MinimumBots, maximumBots=options.MaximumBots,
            preset, roster=RosterForMatch(), customNames=SavedCustomBotNames,
            highTickFullLobbies=_settings.HighTickFullLobbies
        };
        var tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            File.WriteAllText(tmp,JsonSerializer.Serialize(profile));
            File.Move(tmp,path,true);
        } finally {if(File.Exists(tmp))File.Delete(tmp);}
        return path;
    }
}
