using System;
using System.IO;
using System.Threading;

namespace SyndicateLauncher.Services;

/// <summary>
/// Settings &gt; Project Snow Extras. The switches, kept here so Play can send them to the backend at every
/// launch (like the menu flag) without needing the view model. The backend does the work for the first two
/// (Utils/syndicateProgression.js pays the V-Bucks, Utils/syndicateShopWallet.js charges the shop).
///
/// Infinite ammo and Infinite materials use the match server's own switch files: the server reads
/// %LOCALAPPDATA%\ProjectTilted\menu-infinite-ammo.txt and menu-infinite-mats.txt and honours a file only while it is
/// less than 3 seconds old (so a closed launcher or crashed game never leaves one on), and only for the one real
/// player. The cheat menu writes the same files; here the launcher refreshes them every second while the game runs.
/// </summary>
public static class SnowExtras
{
    public static bool VbuckOverload { get; set; }
    public static bool FreeItemShop { get; set; }
    public static bool InfiniteAmmo { get; set; }
    public static bool InfiniteMaterials { get; set; }
    public static bool TournamentMode { get; set; }
    public static bool NewHealingMechanics { get; set; }
    public static bool DoublePump { get; set; }
    public static bool GliderRedeploy { get; set; }
    /// <summary>Controller Layout on Keyboard: the player client (SyndicateConsoleRecovery.dll) keeps the Xbox prompts on.</summary>
    public static bool ControllerLayout { get; set; }
    /// <summary>Low End Launcher: the launcher draws no snow, glow or retro wash (read by ThemeEffectsLayer and MainWindow).</summary>
    public static bool LowEnd { get; set; }

    private const string AmmoFile = "menu-infinite-ammo.txt";
    private const string MaterialsFile = "menu-infinite-mats.txt";
    private const string TournamentFile = "menu-tournament.txt";
    private const string HealWalkFile = "menu-healwalk.txt";
    private const string DoublePumpFile = "menu-doublepump.txt";
    private const string GliderRedeployFile = "menu-gliderredeploy.txt";
    private const string ControllerLayoutFile = "menu-controller-layout.txt";
    private static System.Threading.Timer? _keepAlive;

    /// <summary>Starts the once-a-second refresh of the two switch files (safe to call more than once).</summary>
    public static void StartSwitches()
    {
        if (_keepAlive is not null) return;
        _keepAlive = new System.Threading.Timer(_ => Refresh(), null, 1000, 1000);
    }

    private static void Refresh()
    {
        try
        {
            // The server only looks in this exact folder (not the launcher's fallback copy).
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ProjectTilted");
            bool running = GameLauncher.IsRunning;
            Apply(folder, AmmoFile, InfiniteAmmo && running);
            Apply(folder, MaterialsFile, InfiniteMaterials && running);
            Apply(folder, TournamentFile, TournamentMode && running);
            Apply(folder, HealWalkFile, NewHealingMechanics && running);
            Apply(folder, DoublePumpFile, DoublePump && running);
            Apply(folder, GliderRedeployFile, GliderRedeploy && running);
            Apply(folder, ControllerLayoutFile, ControllerLayout && running);
        }
        catch { /* the next tick tries again */ }
    }

    private static void Apply(string folder, string name, bool on)
    {
        string path = Path.Combine(folder, name);
        if (on)
        {
            Directory.CreateDirectory(folder);
            File.WriteAllText(path, "1");
        }
        else if (File.Exists(path))
        {
            File.Delete(path);
        }
    }
}
