using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;

namespace Jellywind;

public class Plugin : BasePlugin
{
    public Plugin(IApplicationPaths paths)
    {
        // only BasePlugin<TConfiguration> fills these in; Jellyfin reads Version as soon as it creates the plugin
        var assembly = GetType().Assembly;
        SetAttributes(assembly.Location, Path.Combine(paths.PluginsPath, Name), assembly.GetName().Version!);
    }

    public override string Name => "Jellywind";

    public override Guid Id => new("0b5ef0a8-6935-44db-a9cb-dca4146e8d20");

    public override string Description => "Your year in music, from your own Jellyfin server.";
}
