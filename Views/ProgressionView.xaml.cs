using System.Windows.Controls;

namespace SyndicateLauncher.Views;

/// <summary>The Progression tab (see ProgressionView.xaml): Total Playtime, 7-Day Activity and career stats.
/// DataContext is MainViewModel, inherited from the window.</summary>
public partial class ProgressionView : UserControl
{
    public ProgressionView() => InitializeComponent();
}
