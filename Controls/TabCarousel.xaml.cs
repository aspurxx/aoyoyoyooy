using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using SyndicateLauncher.Services;

namespace SyndicateLauncher.Controls;

/// <summary>
/// The bottom tab selector (see TabCarousel.xaml). <see cref="SelectedIndex"/> is the open tab (set from the view model);
/// <see cref="TabRequested"/> fires when the player clicks an arrow or a side label. The labels slide to their new places
/// in 300 ms, except with Low End Launcher on (<see cref="SnowExtras.LowEnd"/>), where they jump at once.
/// </summary>
public partial class TabCarousel : UserControl
{
    /// <summary>The tabs, in order. Keep in step with MainViewModel.NavigateTab / CurrentTabIndex.</summary>
    public static readonly string[] Names =
        { "HOME", "SEASONS", "PLAYER", "PROGRESSION", "SETTINGS", "CREDITS", "PATCH NOTES", "DISCORD", "SUPPORT", "COMMUNITY MODS" };

    public static readonly DependencyProperty SelectedIndexProperty = DependencyProperty.Register(
        nameof(SelectedIndex), typeof(int), typeof(TabCarousel),
        new PropertyMetadata(0, OnSelectedChanged, CoerceSelected));

    public int SelectedIndex
    {
        get => (int)GetValue(SelectedIndexProperty);
        set => SetValue(SelectedIndexProperty, value);
    }

    /// <summary>The player asked for this tab (index into <see cref="Names"/>).</summary>
    public event Action<int>? TabRequested;

    private const double LabelWidth = 460;
    private const double MainFontSize = 46;
    private readonly TextBlock[] _labels = new TextBlock[Names.Length];
    private readonly TranslateTransform[] _move = new TranslateTransform[Names.Length];
    private readonly ScaleTransform[] _scale = new ScaleTransform[Names.Length];
    private int _selected;
    private bool _placed;   // false until the first layout, so the first placement never animates

    public TabCarousel()
    {
        InitializeComponent();
        var font = TryFindResource("DisplayFont") as FontFamily ?? new FontFamily("Segoe UI");
        for (int i = 0; i < Names.Length; i++)
        {
            _move[i] = new TranslateTransform();
            _scale[i] = new ScaleTransform(1, 1);
            var group = new TransformGroup();
            group.Children.Add(_scale[i]);
            group.Children.Add(_move[i]);
            int index = i;
            var label = new TextBlock
            {
                Text = Names[i],
                FontFamily = font,
                FontSize = MainFontSize,
                FontWeight = FontWeights.Bold,
                FontStyle = FontStyles.Italic,
                Foreground = Brushes.White,
                TextAlignment = TextAlignment.Center,
                Width = LabelWidth,
                RenderTransformOrigin = new Point(0.5, 0.5),
                RenderTransform = group,
                Effect = null
            };
            label.MouseLeftButtonUp += (_, e) =>
            {
                if (index != _selected) { TabRequested?.Invoke(index); e.Handled = true; }
            };
            _labels[i] = label;
            Strip.Children.Add(label);
        }
        SizeChanged += (_, _) => Place(animate: false);
        Loaded += (_, _) => { RefreshLowEnd(); Place(animate: false); ThemeService.Changed += RefreshLowEnd; };
        Unloaded += (_, _) => ThemeService.Changed -= RefreshLowEnd;
        KeyDown += OnKeyDown;
    }

    private static object CoerceSelected(DependencyObject d, object baseValue)
    {
        // A screen with no tab of its own (-1) leaves the open tab alone.
        int value = (int)baseValue;
        return value >= 0 && value < Names.Length ? value : ((TabCarousel)d)._selected;
    }

    private static void OnSelectedChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        var carousel = (TabCarousel)d;
        int value = (int)e.NewValue;
        if (value == carousel._selected) return;
        carousel._selected = value;
        carousel.Place(animate: true);
    }

    /// <summary>Called when Low End Launcher is switched: drops or restores the glow around the bubble.</summary>
    public void RefreshLowEnd()
    {
        // Low End Launcher keeps the original round arrow buttons; otherwise a plain bold < >.
        bool round = SnowExtras.LowEnd;
        PrevButton.SetResourceReference(StyleProperty, round ? "BubbleArrow" : "BubbleArrowPlain");
        NextButton.SetResourceReference(StyleProperty, round ? "BubbleArrow" : "BubbleArrowPlain");
        PrevButton.Content = round ? "\uE76B" : "<";
        NextButton.Content = round ? "\uE76C" : ">";
        PrevButton.Margin = round ? new Thickness(30, 0, 0, 22) : new Thickness(36, 0, 0, 14);
        NextButton.Margin = round ? new Thickness(0, 0, 30, 22) : new Thickness(0, 0, 36, 14);
        Bubble.Effect = SnowExtras.LowEnd
            ? null
            : new DropShadowEffect { Color = GlowColor(), BlurRadius = 24, ShadowDepth = 0, Opacity = 0.75 };
    }

    private static Color GlowColor() =>
        Application.Current?.Resources["LookBubble1Color"] is Color c ? c : Color.FromRgb(0x3C, 0x9B, 0xFF);

    private static int Wrap(int offset)
    {
        int n = Names.Length;
        offset = ((offset % n) + n) % n;
        return offset > n / 2 ? offset - n : offset;
    }

    private void Place(bool animate)
    {
        double width = ActualWidth;
        if (width <= 0) return;
        bool smooth = animate && _placed && !SnowExtras.LowEnd;
        double centre = width / 2;
        double spacing = Math.Min(380, width * 0.30);
        for (int i = 0; i < Names.Length; i++)
        {
            int d = Wrap(i - _selected);
            int clamped = Math.Clamp(d, -2, 2);
            double x = clamped * spacing;
            double y = d == 0 ? 0 : 20;
            double scale = d == 0 ? 1.0 : (Math.Abs(d) == 1 ? 0.5 : 0.4);
            double opacity = d == 0 ? 1.0 : (Math.Abs(d) == 1 ? 0.8 : 0.0);
            var label = _labels[i];
            Canvas.SetLeft(label, centre - LabelWidth / 2);
            Canvas.SetTop(label, 20);
            label.IsHitTestVisible = Math.Abs(d) == 1;
            label.Cursor = Math.Abs(d) == 1 ? Cursors.Hand : Cursors.Arrow;
            Set(_move[i], TranslateTransform.XProperty, x, smooth);
            Set(_move[i], TranslateTransform.YProperty, y, smooth);
            Set(_scale[i], ScaleTransform.ScaleXProperty, scale, smooth);
            Set(_scale[i], ScaleTransform.ScaleYProperty, scale, smooth);
            if (smooth)
                label.BeginAnimation(OpacityProperty, Ease(opacity));
            else
            {
                label.BeginAnimation(OpacityProperty, null);
                label.Opacity = opacity;
            }
        }
        _placed = true;
    }

    private static void Set(Animatable target, DependencyProperty property, double value, bool smooth)
    {
        if (smooth)
        {
            target.BeginAnimation(property, Ease(value));
            return;
        }
        target.BeginAnimation(property, null);   // drop any running slide, then jump
        target.SetValue(property, value);
    }

    private static DoubleAnimation Ease(double to) => new(to, TimeSpan.FromMilliseconds(300))
    {
        EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
    };

    private void Request(int index) => TabRequested?.Invoke(((index % Names.Length) + Names.Length) % Names.Length);
    private void PrevButton_Click(object sender, RoutedEventArgs e) => Request(_selected - 1);
    private void NextButton_Click(object sender, RoutedEventArgs e) => Request(_selected + 1);

    private void OnKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Left) { Request(_selected - 1); e.Handled = true; }
        else if (e.Key == Key.Right) { Request(_selected + 1); e.Handled = true; }
    }
}
