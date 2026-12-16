using System;
using System.IO;
using System.Linq;
using System.Windows.Media;
using System.Windows.Threading;

namespace SyndicateLauncher.Services;

/// <summary>
/// The calm lobby theme that loops in the launcher. It fades out and stops the moment Fortnite is running (like the snow does)
/// and starts again when the game closes. Settings > Launcher &amp; Files > "Mute Lobby Music" turns it off.
/// The song is the first audio file found in Assets\Music (next to the exe) or named lobby-music.* next to the exe:
/// .mp3, .wav, .wma, .m4a or .aac.
/// </summary>
public static class LobbyMusic
{
    private const double Volume = 0.06;   // quiet and calm, never blasting
    private static readonly string[] Extensions = { ".mp3", ".wav", ".wma", ".m4a", ".aac" };

    private static MediaPlayer? _player;
    private static DispatcherTimer? _timer;
    private static bool _playing;
    private static string? _file;

    /// <summary>Settings > Launcher &amp; Files > Mute Lobby Music.</summary>
    public static bool Muted { get; set; }

    public static bool HasSong => FindSong() is not null;

    public static void Start()
    {
        if (_timer is not null) return;
        _timer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromMilliseconds(700) };
        _timer.Tick += (_, _) => Update();
        _timer.Start();
        Update();
    }

    public static void Stop()
    {
        _timer?.Stop();
        _timer = null;
        Halt();
        if (_player is not null)
        {
            try { _player.Close(); } catch { /* shutting down */ }
            _player = null;
        }
    }

    /// <summary>Call after the mute setting changes so the music follows at once.</summary>
    public static void Refresh() => Update();

    private static void Update()
    {
        try
        {
            bool want = !Muted && !GameLauncher.IsRunning && FindSong() is not null;
            if (want && !_playing) Begin();
            else if (!want && _playing) Halt();
        }
        catch
        {
            // Music is a nicety: a missing codec or audio device must never affect the launcher.
            _playing = false;
        }
    }

    private static void Begin()
    {
        string? file = FindSong();
        if (file is null) return;
        if (_player is null || !string.Equals(_file, file, StringComparison.OrdinalIgnoreCase))
        {
            _player?.Close();
            _player = new MediaPlayer { Volume = Volume };
            _player.MediaEnded += (_, _) =>
            {
                if (_playing && _player is not null)
                {
                    _player.Position = TimeSpan.Zero;   // loop
                    _player.Play();
                }
            };
            _player.MediaFailed += (_, _) => _playing = false;
            _player.Open(new Uri(file, UriKind.Absolute));
            _file = file;
        }
        _player.Volume = Volume;
        _player.Play();
        _playing = true;
    }

    private static void Halt()
    {
        _playing = false;
        try { _player?.Pause(); } catch { /* audio device gone */ }
    }

    private static string? FindSong()
    {
        try
        {
            string baseDir = AppContext.BaseDirectory;
            string music = Path.Combine(baseDir, "Assets", "Music");
            if (Directory.Exists(music))
            {
                var song = Directory.EnumerateFiles(music).OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                    .FirstOrDefault(f => Extensions.Contains(Path.GetExtension(f), StringComparer.OrdinalIgnoreCase));
                if (song is not null) return song;
            }
            return Directory.EnumerateFiles(baseDir, "lobby-music.*")
                .FirstOrDefault(f => Extensions.Contains(Path.GetExtension(f), StringComparer.OrdinalIgnoreCase));
        }
        catch
        {
            return null;
        }
    }
}
