using System.Reflection;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Model.Serialization;
using Xunit;

namespace Jellywind.Tests;

public class PluginTests
{
    [Fact]
    public void HasWhatJellyfinReadsWhenLoadingIt()
    {
        var plugin = new Plugin(DispatchProxy.Create<IApplicationPaths, TempPaths>(), DispatchProxy.Create<IXmlSerializer, TempPaths>());

        Assert.NotNull(plugin.Version);
        Assert.Equal("Jellywind", plugin.GetPluginInfo().Name);
        var page = Assert.Single(plugin.GetPages());
        Assert.NotNull(typeof(Plugin).Assembly.GetManifestResourceStream(page.EmbeddedResourcePath));
    }

    public class TempPaths : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? method, object?[]? args) => Path.GetTempPath();
    }
}
