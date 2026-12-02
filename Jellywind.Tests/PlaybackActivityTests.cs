using Microsoft.Data.Sqlite;
using Xunit;

namespace Jellywind.Tests;

public sealed class PlaybackActivityTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly Guid Bob = Guid.NewGuid();
    private static readonly Guid Track = Guid.NewGuid();

    private readonly string _path = Path.Combine(Path.GetTempPath(), $"jellywind-{Guid.NewGuid():N}.db");
    private readonly PlaybackActivity _db;

    public PlaybackActivityTests()
    {
        // schema as created by Playback Reporting's ActivityRepository
        Execute("""
            CREATE TABLE PlaybackActivity (DateCreated DATETIME NOT NULL, UserId TEXT, ItemId TEXT, ItemType TEXT,
              ItemName TEXT, PlaybackMethod TEXT, ClientName TEXT, DeviceName TEXT, PlayDuration INT);
            """);
        _db = new PlaybackActivity(_path);
    }

    [Fact]
    public void OnlyReturnsCallersAudioPlaysWithinWindow()
    {
        Insert(Alice, "2025-06-01 12:00:00.1234567", "Audio");
        Insert(Alice, "2024-12-31 23:00:00", "Audio");
        Insert(Alice, "2025-06-02 12:00:00", "Episode");
        Insert(Bob, "2025-06-01 12:00:00", "Audio");

        var start = new DateTimeOffset(new DateTime(2025, 1, 1, 0, 0, 0, DateTimeKind.Local));
        var end = new DateTimeOffset(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Local));
        var plays = _db.GetPlays(Alice, start, end);

        var play = Assert.Single(plays);
        // stored text is server-local time; it must come back as the same instant
        Assert.Equal(new DateTimeOffset(new DateTime(2025, 6, 1, 12, 0, 0, DateTimeKind.Local).AddTicks(1234567)), play.DateCreated);
        Assert.Equal(2, _db.GetPlays(Alice, null, null).Count);
        Assert.Equal(new DateTimeOffset(new DateTime(2024, 12, 31, 23, 0, 0, DateTimeKind.Local)), _db.GetEarliestPlay(Alice));
        Assert.Null(_db.GetEarliestPlay(Guid.NewGuid()));
    }

    [Fact]
    public void OfflineImportRoundTripsAndSkipsDuplicates()
    {
        var when = new DateTimeOffset(2025, 3, 4, 5, 6, 7, TimeSpan.Zero);
        var play = new OfflinePlay(Track, "A - B (C)", when, 180, "Finamp", "Phone");

        Assert.Equal(1, _db.AddOfflinePlays(Alice, [play, play]));
        Assert.Equal(0, _db.AddOfflinePlays(Alice, [play]));
        Assert.Equal(1, _db.AddOfflinePlays(Bob, [play]));

        var stored = Assert.Single(_db.GetPlays(Alice, null, null));
        Assert.Equal(when, stored.DateCreated);
        Assert.Equal(Track.ToString("N"), stored.ItemId);
        Assert.Equal("OfflinePlay", stored.PlaybackMethod);
    }

    [Fact]
    public void OfflineImportAcceptsMissingNames()
    {
        var play = new OfflinePlay(Track, null, new DateTimeOffset(2025, 3, 4, 5, 6, 7, TimeSpan.Zero), 180, null, null);

        Assert.Equal(1, _db.AddOfflinePlays(Alice, [play]));
        Assert.Equal(string.Empty, Assert.Single(_db.GetPlays(Alice, null, null)).DeviceName);
    }

    [Fact]
    public void SkipsRowsWithUnreadableDates()
    {
        Insert(Alice, "not a date", "Audio");
        Insert(Alice, "2025-06-01 12:00:00", "Audio");

        Assert.Single(_db.GetPlays(Alice, null, null));
        Assert.Equal(new DateTimeOffset(new DateTime(2025, 6, 1, 12, 0, 0, DateTimeKind.Local)), _db.GetEarliestPlay(Alice));
    }

    [Fact]
    public void ListsItemsPlayedBeforeADate()
    {
        Insert(Alice, "2023-06-01 12:00:00", "Audio");
        Insert(Alice, "2023-06-02 12:00:00", "Audio");
        Insert(Bob, "2023-06-01 12:00:00", "Audio");

        Assert.Equal([Track.ToString("N")], _db.GetItemIds(Alice, new DateTimeOffset(2024, 1, 1, 0, 0, 0, TimeSpan.Zero)));
        Assert.Empty(_db.GetItemIds(Alice, new DateTimeOffset(2023, 1, 1, 0, 0, 0, TimeSpan.Zero)));
    }

    private void Insert(Guid user, string date, string type) =>
        Execute($"""
            INSERT INTO PlaybackActivity VALUES ('{date}', '{user:N}', '{Track:N}', '{type}', 'name', 'DirectPlay', 'client', 'device', 100)
            """);

    private void Execute(string sql)
    {
        using var connection = new SqliteConnection($"Data Source={_path}");
        connection.Open();
        using var command = connection.CreateCommand();
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        File.Delete(_path);
    }
}
