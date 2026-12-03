using System.Reflection;
using MediaBrowser.Common.Configuration;
using Xunit;

namespace Jellywind.Tests;

public class PluginTests
{
    [Fact]
    public void HasWhatJellyfinReadsWhenLoadingIt()
    {
        var plugin = new Plugin(DispatchProxy.Create<IApplicationPaths, TempPaths>());

        Assert.NotNull(plugin.Version);
        Assert.Equal("Jellywind", plugin.GetPluginInfo().Name);
    }

    public class TempPaths : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? method, object?[]? args) => Path.GetTempPath();
    }
}
