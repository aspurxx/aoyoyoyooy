using System;
using System.Threading.Tasks;
using SyndicateLauncher.Services;

namespace SyndicateLauncher.ViewModels;

/// <summary>Settings &gt; Project Snow Extras: Vbuck Overload and Free Item Shop.</summary>
public sealed partial class MainViewModel
{
    public bool VbuckOverload
    {
        get => _settings.VbuckOverload;
        set
        {
            if (value == _settings.VbuckOverload) return;
            _settings.VbuckOverload = value;
            SnowExtras.VbuckOverload = value;
            Save();
            OnPropertyChanged();
            _ = ApplyExtrasAsync(value ? "Vbuck Overload is on: 250 V-Bucks a kill, 2,000 a win." : "Vbuck Overload is off.");
        }
    }

    public bool FreeItemShop
    {
        get => _settings.FreeItemShop;
        set
        {
            if (value == _settings.FreeItemShop) return;
            _settings.FreeItemShop = value;
            SnowExtras.FreeItemShop = value;
            Save();
            OnPropertyChanged();
            _ = ApplyExtrasAsync(value ? "Free Item Shop is on: everything in the shop costs 0 V-Bucks." : "Free Item Shop is off.");
        }
    }

    public bool InfiniteAmmo
    {
        get => _settings.InfiniteAmmo;
        set
        {
            if (value == _settings.InfiniteAmmo) return;
            _settings.InfiniteAmmo = value;
            SnowExtras.InfiniteAmmo = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "Infinite ammo is on while the game runs." : "Infinite ammo is off.";
        }
    }

    public bool TournamentMode
    {
        get => _settings.TournamentMode;
        set
        {
            if (value == _settings.TournamentMode) return;
            _settings.TournamentMode = value;
            SnowExtras.TournamentMode = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "Tournament Mode is on for normal Solo while the game runs." : "Tournament Mode is off.";
        }
    }

    public bool DoublePump
    {
        get => _settings.DoublePump;
        set
        {
            if (value == _settings.DoublePump) return;
            _settings.DoublePump = value;
            SnowExtras.DoublePump = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "Double Pump is on while the game runs." : "Double Pump is off.";
        }
    }

    public bool MuteLobbyMusic
    {
        get => _settings.MuteLobbyMusic;
        set
        {
            if (value == _settings.MuteLobbyMusic) return;
            _settings.MuteLobbyMusic = value;
            LobbyMusic.Muted = value;
            LobbyMusic.Refresh();
            Save();
            OnPropertyChanged();
        }
    }

    public bool GliderRedeploy
    {
        get => _settings.GliderRedeploy;
        set
        {
            if (value == _settings.GliderRedeploy) return;
            _settings.GliderRedeploy = value;
            SnowExtras.GliderRedeploy = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "Glider Redeploy is on while the game runs." : "Glider Redeploy is off.";
        }
    }

    private bool _extrasSnowMods;
    /// <summary>The Gameplay / Snow Mods switch at the top of Project Snow Extras (not saved).</summary>
    public bool ExtrasGameplay { get => !_extrasSnowMods; set { if (value && _extrasSnowMods) { _extrasSnowMods = false; OnPropertyChanged(); OnPropertyChanged(nameof(ExtrasSnowMods)); } } }
    public bool ExtrasSnowMods { get => _extrasSnowMods; set { if (value && !_extrasSnowMods) { _extrasSnowMods = true; OnPropertyChanged(); OnPropertyChanged(nameof(ExtrasGameplay)); } } }

    public bool ControllerLayoutOnKeyboard
    {
        get => _settings.ControllerLayoutOnKeyboard;
        set
        {
            if (value == _settings.ControllerLayoutOnKeyboard) return;
            _settings.ControllerLayoutOnKeyboard = value;
            SnowExtras.ControllerLayout = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "Controller Layout on Keyboard is on while the game runs." : "Controller Layout on Keyboard is off.";
        }
    }

    public bool NewHealingMechanics
    {
        get => _settings.NewHealingMechanics;
        set
        {
            if (value == _settings.NewHealingMechanics) return;
            _settings.NewHealingMechanics = value;
            SnowExtras.NewHealingMechanics = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "New healing mechanics are on while the game runs." : "New healing mechanics are off.";
        }
    }

    public bool LowEndLauncher
    {
        get => _settings.LowEndLauncher;
        set
        {
            if (value == _settings.LowEndLauncher) return;
            _settings.LowEndLauncher = value;
            SnowExtras.LowEnd = value;
            Save();
            OnPropertyChanged();
            ThemeService.NotifyEffectsChanged();   // the snow layer re-reads SnowExtras.LowEnd now
            StatusMessage = value ? "Low End Launcher is on." : "Low End Launcher is off.";
        }
    }

    public bool InfiniteMaterials
    {
        get => _settings.InfiniteMaterials;
        set
        {
            if (value == _settings.InfiniteMaterials) return;
            _settings.InfiniteMaterials = value;
            SnowExtras.InfiniteMaterials = value;
            Save();
            OnPropertyChanged();
            StatusMessage = value ? "Infinite materials is on while the game runs." : "Infinite materials is off.";
        }
    }

    /// <summary>Tells the backend now (Play sends it again at every launch, so a failure here is not lost).</summary>
    private async Task ApplyExtrasAsync(string saved)
    {
        var profile = SelectedProfile;
        if (profile is null) { StatusMessage = saved; return; }
        try
        {
            await EnsureBackendForPlayersAsync();
            await SyndicateBackend.SetExtrasAsync(profile.Name, _settings.VbuckOverload, _settings.FreeItemShop);
            StatusMessage = saved;
        }
        catch (Exception error)
        {
            StatusMessage = "Saved. It takes effect the next time you press Play (" + error.Message + ")";
        }
    }
}
