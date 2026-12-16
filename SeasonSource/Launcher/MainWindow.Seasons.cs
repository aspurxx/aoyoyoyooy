using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using SyndicateLauncher.Services;
using SyndicateLauncher.Models;

namespace SyndicateLauncher;

public partial class MainWindow
{
    private Process? seasonBackend;
    private BuildInfo? sessionClient;
    private Process? sessionHost;
    private bool changing, closing;
    private static readonly string LocalRoot=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    private static string SelectionFile(SeasonInfo s) => Path.Combine(AppContext.BaseDirectory,"PreviewSettings","build-"+s.ChapterNumber+"-"+s.Code+".txt");
    private string? SelectedPath(SeasonInfo s)
    {
        var file=SelectionFile(s);
        if(File.Exists(file))return File.ReadAllText(file).Trim();
        return s.ChapterNumber==5 && s.Code=="1" ? _model.ChapterFiveFolder : null;
    }
    private void UpdateSeasonControls()
    {
        if(_model.BrowserSeason is not {} s)return;
        SeasonPlay.Content=changing?"PLEASE WAIT":sessionClient==null?"PLAY":"CLOSE GAME";
        SeasonPlay.IsEnabled=!changing;
        SeasonSelect.IsEnabled=!changing && sessionClient==null;
        if(changing)return;
        if(sessionClient!=null){
            SeasonPlay.ToolTip="Close this game session and stop SnowBackend.";
            LocalStatus.ToolTip=sessionClient.ExecutablePath;
            LocalStatus.Text=$"Session host started for {sessionClient.Version}.";
            return;
        }
        var folder=SelectedPath(s);
        LocalStatus.Text=Directory.Exists(folder)?folder:"Choose a local build for this season.";
        LocalStatus.ToolTip=LocalStatus.Text;
        SeasonPlay.ToolTip=sessionClient==null?"Start SnowBackend and the configured local session host.":"Close the selected game and stop this session's backend.";
    }
    private async Task<BuildInfo?> ValidateLocal(SeasonInfo s, bool select)
    {
        var path=SelectedPath(s);
        if(select || !Directory.Exists(path)){
            var picker=new Microsoft.Win32.OpenFolderDialog { Title=$"Select build for {s.ChapterText} · {s.Name}",Multiselect=false };
            if(Directory.Exists(path))picker.InitialDirectory=path;
            if(picker.ShowDialog(this)!=true)return null;
            path=picker.FolderName;
        }
        LocalStatus.Text="Checking game files…";
        var result=await Task.Run(()=>BuildDetector.Detect(path!));
        var build=result.Build;
        if(build==null || build.Source!=DetectionSource.GameFiles || !build.IsKnown)
            throw new InvalidOperationException(result.Error??"The game files do not identify a build. Select the folder containing the game client.");
        if(!int.TryParse(s.BuildVersion.Split('.')[0],out var major) || major!=build.Major)
            throw new InvalidOperationException($"This folder contains {build.Version}. Select a {s.BuildVersion.Split('.')[0]}.x build for {s.Name}.");
        File.WriteAllText(SelectionFile(s),path);
        return build;
    }
    private async void ChooseLocal(object sender,RoutedEventArgs e) => await LocalAction(true);
    private async void PlayLocal(object sender,RoutedEventArgs e) => await LocalAction(false);
    private async Task LocalAction(bool choose)
    {
        if(changing || _model.BrowserSeason is not {} season)return;
        string? launchIssue=null; changing=true; UpdateSeasonControls();
        try {
            if(sessionClient!=null){await CloseLocal();return;}
            var build=await ValidateLocal(season,choose);
            if(build==null || closing || season!=_model.BrowserSeason)return;
            var bots=_model.ExportSnowBots(build);
            AddDiagnosticsLine($"Bot settings saved for {build.Version}. The game host must support Snow profiles.");
            if(choose)return;
            var key=$"{build.Version}-{build.Changelist}";
            AddDiagnosticsLine($"Verified game client {key} at {build.ExecutablePath}");
            var config=Path.Combine(LocalRoot,"Project Snow","SnowBackend","hosts.json");
            string? host=null;
            if(File.Exists(config)){
                using var profiles=System.Text.Json.JsonDocument.Parse(File.ReadAllText(config));
                if(profiles.RootElement.TryGetProperty(key,out var entry))host=entry.GetString();
            }
            if(string.IsNullOrWhiteSpace(host)){
                AddDiagnosticsLine($"Missing offline match host for {key}. No entry in {config}. No game or backend started.");
                launchIssue=$"Build {build.Version} verified. A compatible offline match host is missing. See Diagnostics.";
                return;
            }
            if(!Path.IsPathFullyQualified(host)||!File.Exists(host)||
                !string.Equals(Path.GetExtension(host),".exe",StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException($"Invalid session host for {key}. Check {config}.");
            AddDiagnosticsLine($"Found session host for {key}. Starting SnowBackend.");
            LocalStatus.Text="Starting local backend…";
            await BeginBackend();
            if(closing || season!=_model.BrowserSeason){ EndBackend();return; }
            AddDiagnosticsLine("SnowBackend ready. Starting session host.");
            var start=new ProcessStartInfo(host){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(host)!};
            start.Environment["SNOW_CLIENT"]=build.ExecutablePath;
            start.Environment["SNOW_BOT_PROFILE"]=bots;
            start.Environment["SNOW_BACKEND"]="http://127.0.0.1:3551";
            start.Environment["SNOW_GAME_PORT"]="7777";
            sessionHost=Process.Start(start)??throw new InvalidOperationException("Session host did not start.");
            var owned=sessionHost;
            owned.Exited+=(_,_)=>Dispatcher.InvokeAsync(()=>{
                if(sessionHost!=owned || closing)return;
                sessionHost=null;sessionClient=null;EndBackend();owned.Dispose();UpdateSeasonControls();
                LocalStatus.Text="The session host exited. Snow stopped its backend.";
            });
            owned.EnableRaisingEvents=true;
            AddDiagnosticsLine($"Session host started (PID {owned.Id}).");
            sessionClient=build;
        }catch(Exception ex){
            if(sessionClient==null)EndBackend();
            if(!closing){AddDiagnosticsLine("Launch error: "+ex.Message); MessageBox.Show(this,ex.Message,"Project Snow");}
        }finally{changing=false;if(!closing){UpdateSeasonControls();if(launchIssue!=null && _model.BrowserSeason==season)LocalStatus.Text=launchIssue;}}
    }
    private async Task BeginBackend()
    {
        if(await SeasonReady())return;
        if(closing)return;
        var root=Path.Combine(LocalRoot,"Project Snow","SnowBackend");
        var bun=Path.Combine(root,"runtime","bun.exe");
        if(!File.Exists(bun)||!File.Exists(Path.Combine(root,"managed.ts")))
            throw new InvalidOperationException("The local season backend is missing. Run Install.ps1 from the season source package.");
        foreach(var listener in System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
            if(listener.Port is 3551 or 5555)throw new InvalidOperationException("Close the other backend using port 3551 or 5555 first.");
        var info=new ProcessStartInfo(bun,"run managed.ts"){
            UseShellExecute=false, WorkingDirectory=root, RedirectStandardInput=true, CreateNoWindow=true
        };
        info.Environment["ATLAS_INSTALL_ROOT"]=info.Environment["ATLAS_DATA_ROOT"]=root;
        info.Environment["ATLAS_PORT"]="3551";
        info.Environment["MATCHMAKER_IP"]="ws://127.0.0.1:5555";
        info.Environment["GAME_SERVER_IP"]="127.0.0.1:7777";
        var child=seasonBackend=Process.Start(info)??throw new InvalidOperationException("Backend startup failed.");
        for(int i=0;i<30 && !closing && !child.HasExited;i++){
            await Task.Delay(300);
            if(closing)return;
            if(await SeasonReady())return;
        }
        throw new InvalidOperationException("The local backend did not become ready.");
    }
    private void EndBackend()
    {
        var child=seasonBackend;
        seasonBackend=null;
        if(child==null)return;
        try{if(!child.HasExited){child.StandardInput.WriteLine("stop");child.StandardInput.Close();child.WaitForExit(1800);}}
        catch(IOException){}finally{child.Dispose();}
    }
    private async Task CloseLocal()
    {
        if(sessionClient==null)return;
        var owned=sessionHost;
        if(owned!=null){
            sessionHost=null;
            if(!owned.HasExited && !owned.CloseMainWindow() && !owned.HasExited){
                sessionHost=owned;
                throw new IOException("Close the session host first. Snow will then stop its backend.");
            }
            if(!await Task.Run(()=>owned.WaitForExit(5000))){
                sessionHost=owned;
                throw new IOException("The host is still closing. Finish closing it before stopping SnowBackend.");
            }
            owned.Dispose();
        }
        EndBackend();sessionClient=null;
    }
}



