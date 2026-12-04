using System.ComponentModel.DataAnnotations;
using System.Net.Mime;
using Jellyfin.Data;
using Jellyfin.Data.Enums;
using Jellyfin.Database.Implementations.Entities;
using Jellyfin.Database.Implementations.Enums;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Net;
using MediaBrowser.Model.Plugins;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;
using AudioItem = MediaBrowser.Controller.Entities.Audio.Audio;

namespace Jellywind;

public record PlaybackReportingStatus(
    bool Installed,
    string? Version,
    string? Status,
    int? RetentionMonths,
    DateTimeOffset? EarliestPlay,
    bool HideServerAddress);

public record OfflineImportResult(int Received, int Inserted, int Rejected);

[ApiController]
[Route("Jellywind")]
public class JellywindController(
    IApplicationPaths appPaths,
    IAuthorizationContext authContext,
    IPluginManager pluginManager,
    IConfigurationManager configManager,
    ILibraryManager libraryManager,
    IUserDataManager userDataManager,
    IUserManager userManager) : ControllerBase
{
    private static readonly Guid PlaybackReportingId = new("5c534381-91a3-43cb-907a-35aa02eb9d2c");
    private static readonly FileExtensionContentTypeProvider ContentTypes = new();
    private const int MaxOfflinePlays = 5000;
    private const int MinYear = 2000;

    private static bool HideServerAddress => Plugin.Instance?.Configuration.HideServerAddress ?? false;

    private PlaybackActivity Db => new(Path.Combine(appPaths.DataPath, "playback_reporting.db"));

    [HttpGet]
    [HttpGet("{file}")]
    [AllowAnonymous]
    public IActionResult GetFile(string? file)
    {
        if (string.IsNullOrEmpty(file) && !Request.Path.Value!.EndsWith('/'))
        {
            // the page loads its files relatively, so it has to live at "Jellywind/"
            return Redirect(Request.PathBase + Request.Path + "/" + Request.QueryString);
        }

        var name = "web/" + (string.IsNullOrEmpty(file) ? "index.html" : file);
        var stream = typeof(Plugin).Assembly.GetManifestResourceStream(name);
        if (stream is null)
        {
            return NotFound();
        }

        if (!ContentTypes.TryGetContentType(name, out var contentType))
        {
            contentType = MediaTypeNames.Application.Octet;
        }

        return File(stream, contentType);
    }

    [HttpGet("Report")]
    [Authorize]
    public async Task<ActionResult<Report>> GetReport([FromQuery, Required, Range(MinYear, 9998)] int year, [FromQuery] string? timeZone, [FromQuery] Guid? userId)
    {
        var db = Db;
        if (!db.Exists)
        {
            return NoPlaybackReporting();
        }

        var (user, error) = await ResolveUser(userId);
        if (user is null)
        {
            return error!;
        }

        var zone = FindZone(timeZone);
        var start = YearStart(year, zone);
        var end = YearStart(year + 1, zone);

        var favorites = libraryManager.GetItemList(new InternalItemsQuery(user)
            {
                IncludeItemTypes = [BaseItemKind.Audio],
                IsFavorite = true,
                Recursive = true,
            })
            .OfType<AudioItem>()
            .Select(track => new Favorite(ToTrackInfo(track), userDataManager.GetUserData(user, track)?.LastPlayedDate));

        return ReportBuilder.Build(
            year,
            user.Username,
            zone,
            db.GetPlays(user.Id, start, end),
            db.GetPlays(user.Id, YearStart(year - 1, zone), start),
            db.GetItemIds(user.Id, YearStart(year - 1, zone)),
            id => Guid.TryParse(id, out var guid) && libraryManager.GetItemById<AudioItem>(guid, user) is { } track
                ? ToTrackInfo(track)
                : null,
            favorites);
    }

    [HttpGet("Status")]
    [Authorize]
    public async Task<ActionResult<PlaybackReportingStatus>> GetStatus([FromQuery] Guid? userId)
    {
        var (user, error) = await ResolveUser(userId);
        if (user is null)
        {
            return error!;
        }

        var plugin = pluginManager.Plugins
            .Where(p => p.Id == PlaybackReportingId)
            .OrderByDescending(p => p.Version)
            .FirstOrDefault();
        if (plugin is null)
        {
            return new PlaybackReportingStatus(false, null, null, null, null, HideServerAddress);
        }

        var db = Db;
        return new PlaybackReportingStatus(
            true,
            plugin.Version.ToString(),
            plugin.Manifest.Status.ToString(),
            plugin.Manifest.Status == PluginStatus.Active ? GetRetentionMonths() : null,
            db.Exists ? db.GetEarliestPlay(user.Id) : null,
            HideServerAddress);
    }

    [HttpPost("Plays/Offline")]
    [Authorize]
    public async Task<ActionResult<OfflineImportResult>> ImportOfflinePlays([FromBody, Required] List<OfflinePlay?> plays)
    {
        if (plays.Count > MaxOfflinePlays)
        {
            return BadRequest($"At most {MaxOfflinePlays} plays per request.");
        }

        var db = Db;
        if (!db.Exists)
        {
            return NoPlaybackReporting();
        }

        var auth = await authContext.GetAuthorizationInfo(Request);
        if (auth.User is null)
        {
            return NoUser();
        }

        var now = DateTimeOffset.UtcNow;
        var earliest = new DateTimeOffset(MinYear, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var accepted = new List<OfflinePlay>();
        foreach (var play in plays)
        {
            if (play is null
                || play.DateCreated > now
                || play.DateCreated < earliest
                || libraryManager.GetItemById<AudioItem>(play.ItemId, auth.User) is not { } track)
            {
                continue;
            }

            var runtime = (long)TimeSpan.FromTicks(track.RunTimeTicks ?? 0).TotalSeconds;
            var duration = runtime <= 0 ? Math.Max(0, play.PlayDuration)
                : play.PlayDuration > 0 ? Math.Min(play.PlayDuration, runtime)
                : runtime;
            accepted.Add(play with
            {
                ItemName = $"{string.Join(", ", track.Artists)} - {track.Name} ({track.Album})",
                // offline players record when playback stopped; Playback Reporting stores when it started
                DateCreated = play.DateCreated.AddSeconds(-duration),
                PlayDuration = duration,
                ClientName = Truncate(play.ClientName, "Unknown app"),
                DeviceName = Truncate(play.DeviceName),
            });
        }

        var inserted = db.AddOfflinePlays(auth.UserId, accepted);
        return new OfflineImportResult(plays.Count, inserted, plays.Count - accepted.Count);
    }

    // the caller, or for administrators any user they name
    private async Task<(User? User, ActionResult? Error)> ResolveUser(Guid? userId)
    {
        var caller = (await authContext.GetAuthorizationInfo(Request)).User;
        if (caller is null)
        {
            return (null, NoUser());
        }

        if (userId is not { } id || id == caller.Id)
        {
            return (caller, null);
        }

        if (!caller.HasPermission(PermissionKind.IsAdministrator))
        {
            return (null, StatusCode(StatusCodes.Status403Forbidden, "Only administrators can view other users' reports."));
        }

        return userManager.GetUserById(id) is { } other ? (other, null) : (null, NotFound("No such user."));
    }

    // API keys authenticate without a user, and every endpoint here is per-user
    private BadRequestObjectResult NoUser() => BadRequest("This endpoint needs a user session, not an API key.");

    private ObjectResult NoPlaybackReporting() =>
        Problem("Playback Reporting database not found.", statusCode: StatusCodes.Status503ServiceUnavailable);

    private static TrackInfo ToTrackInfo(AudioItem track) => new(
        track.Id,
        track.Name,
        track.Artists.Count > 0 ? track.Artists : track.AlbumArtists,
        track.AlbumEntity?.Id,
        track.Album,
        track.AlbumArtists.FirstOrDefault(),
        track.Genres,
        TimeSpan.FromTicks(track.RunTimeTicks ?? 0).TotalSeconds);

    private static TimeZoneInfo FindZone(string? id) =>
        id is not null && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : TimeZoneInfo.Utc;

    private static DateTimeOffset YearStart(int year, TimeZoneInfo zone)
    {
        var local = new DateTime(year, 1, 1);
        return new DateTimeOffset(local, zone.GetUtcOffset(local));
    }

    private int? GetRetentionMonths()
    {
        try
        {
            // ReportPlaybackOptions lives in Playback Reporting's assembly, so read it by name
            var options = configManager.GetConfiguration("playback_reporting");
            return options.GetType().GetProperty("MaxDataAge")?.GetValue(options) as int?;
        }
        catch (Exception)
        {
            return null;
        }
    }

    private static string Truncate(string? value, string fallback = "Unknown") =>
        string.IsNullOrWhiteSpace(value) ? fallback : value.Length > 200 ? value[..200] : value;
}
