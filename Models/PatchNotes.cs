using System.Collections.Generic;

namespace SyndicateLauncher.Models;

/// <summary>One group of changes on the Patch Notes page ("Bots", "Pre-season", ...).</summary>
public sealed record PatchNoteSection(string Title, IReadOnlyList<string> Items)
{
    public string Count => Items.Count == 1 ? "1 change" : Items.Count + " changes";
}

/// <summary>A headline card at the top of a release.</summary>
public sealed record PatchHighlight(string Title, string Text)
{
    /// <summary>"01", "02", ... set by <see cref="PatchNotes"/> so the cards can be numbered.</summary>
    public string Number { get; init; } = "";
}

/// <summary>One launcher release on the Patch Notes page.</summary>
public sealed record PatchRelease(
    string Version,
    string Date,
    string Title,
    string Summary,
    IReadOnlyList<PatchHighlight> Highlights,
    IReadOnlyList<PatchNoteSection> Sections,
    IReadOnlyList<string> KnownIssues)
{
    public bool HasKnownIssues => KnownIssues.Count > 0;
    public string VersionLabel => Version.Length > 0 && char.IsDigit(Version[0]) ? "v" + Version : Version;
    public int ChangeCount
    {
        get { int n = 0; foreach (var s in Sections) n += s.Items.Count; return n; }
    }
    public string ChangeCountText => ChangeCount + " changes";
    /// <summary>Highlights with their card numbers filled in.</summary>
    public IReadOnlyList<PatchHighlight> NumberedHighlights
    {
        get
        {
            var list = new List<PatchHighlight>();
            for (int i = 0; i < Highlights.Count; i++) list.Add(Highlights[i] with { Number = (i + 1).ToString("00") });
            return list;
        }
    }
}

/// <summary>
/// The text players read on the Patch Notes tab. Newest release first. Add a new PatchRelease at the top of
/// <see cref="Releases"/> for every public release and bump &lt;Version&gt; in SyndicateLauncher.csproj to match:
/// the launcher opens this page once after it updates to a version the player hasn't seen.
/// </summary>
public static class PatchNotes
{
    // Empty until the public release. The Patch Notes page shows "Will update on Public Release".
    public static IReadOnlyList<PatchRelease> Releases { get; } = new[]
    {
        new PatchRelease(
            Version: "BETA",
            Date: "",
            Title: "WILL UPDATE ON PUBLIC RELEASE",
            Summary: "",
            Highlights: System.Array.Empty<PatchHighlight>(),
            Sections: System.Array.Empty<PatchNoteSection>(),
            KnownIssues: System.Array.Empty<string>()),
    };

    public static PatchRelease Latest => Releases[0];
}
