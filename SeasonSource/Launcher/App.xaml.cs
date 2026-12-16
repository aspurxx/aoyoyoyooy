using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows;
namespace SyndicateLauncher;
public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        var root=Path.Combine(AppContext.BaseDirectory,"PreviewSettings");
        Directory.CreateDirectory(root);
        var vm=new ViewModels.MainViewModel(new Services.SettingsService(root),new Services.PresetStore(Path.Combine(root,"Presets")));
        var link = Path.Combine(AppContext.BaseDirectory,"Chapter5Folder.txt");
        if(File.Exists(link)) vm.ChapterFiveFolder=File.ReadAllText(link).Trim();
        vm.OpenPlayCommand.Execute(null);vm.SelectBrowserChapterCommand.Execute("5");
        var window=new MainWindow(vm);
        MainWindow=window;
        window.Title="Project Snow Launcher (DEV) - Local seasons";
        window.ContentRendered+=(_,_)=>{
            File.WriteAllText(Path.Combine(root,"view.txt"),vm.BrowserChapterLabel+" / "+vm.BrowserSeason?.Name+" / "+vm.BrowserSeasonStatus+" / "+vm.BrowserPlayText+" / "+vm.PlayBrowserCommand.CanExecute(null));
        };
        window.Show();
        window.Activate();
    }
}


