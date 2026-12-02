using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Jellywind;

public record Play(long RowId, string ItemId, string ItemName, DateTimeOffset DateCreated, long PlayDuration, string DeviceName, string ClientName, string PlaybackMethod);

public record OfflinePlay(Guid ItemId, string? ItemName, DateTimeOffset DateCreated, long PlayDuration, string? ClientName, string? DeviceName);

/// <summary>
/// Reads and writes the Playback Reporting plugin's database (playback_reporting.db).
/// Playback Reporting stores ids as Guid "N" strings and DateCreated as server-local
/// time text ("yyyy-MM-dd HH:mm:ss.FFFFFFF"), so every query here converts at the boundary.
/// </summary>
public class PlaybackActivity(string dbPath)
{
    private const string LocalFormat = "yyyy-MM-dd HH:mm:ss.FFFFFFF";

    public bool Exists => File.Exists(dbPath);

    public List<Play> GetPlays(Guid userId, DateTimeOffset? start, DateTimeOffset? end)
    {
        using var connection = Open(SqliteOpenMode.ReadOnly);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT rowid, ItemId, ItemName, DateCreated, PlayDuration, DeviceName, ClientName, PlaybackMethod
            FROM PlaybackActivity
            WHERE UserId = @user AND ItemType = 'Audio'
            """;
        command.Parameters.AddWithValue("@user", userId.ToString("N"));
        if (start is { } s)
        {
            command.CommandText += " AND DateCreated >= @start";
            command.Parameters.AddWithValue("@start", ToStored(s));
        }

        if (end is { } e)
        {
            command.CommandText += " AND DateCreated < @end";
            command.Parameters.AddWithValue("@end", ToStored(e));
        }

        command.CommandText += " ORDER BY DateCreated";

        var plays = new List<Play>();
        using var reader = command.ExecuteReader();
        while (reader.Read())
        {
            if (reader.IsDBNull(3) || !TryFromStored(reader.GetString(3), out var date))
            {
                continue;
            }

            plays.Add(new Play(
                reader.GetInt64(0),
                reader.IsDBNull(1) ? string.Empty : reader.GetString(1),
                reader.IsDBNull(2) ? string.Empty : reader.GetString(2),
                date,
                reader.IsDBNull(4) ? 0 : reader.GetInt64(4),
                reader.IsDBNull(5) ? string.Empty : reader.GetString(5),
                reader.IsDBNull(6) ? string.Empty : reader.GetString(6),
                reader.IsDBNull(7) ? string.Empty : reader.GetString(7)));
        }

        return plays;
    }

    public DateTimeOffset? GetEarliestPlay(Guid userId)
    {
        using var connection = Open(SqliteOpenMode.ReadOnly);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT MIN(DateCreated) FROM PlaybackActivity WHERE UserId = @user AND ItemType = 'Audio' AND DateCreated >= '2000'";
        command.Parameters.AddWithValue("@user", userId.ToString("N"));
        return command.ExecuteScalar() is string value && TryFromStored(value, out var date) ? date : null;
    }

    public HashSet<string> GetItemIds(Guid userId, DateTimeOffset end)
    {
        using var connection = Open(SqliteOpenMode.ReadOnly);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT DISTINCT ItemId FROM PlaybackActivity WHERE UserId = @user AND ItemType = 'Audio' AND DateCreated < @end AND ItemId IS NOT NULL";
        command.Parameters.AddWithValue("@user", userId.ToString("N"));
        command.Parameters.AddWithValue("@end", ToStored(end));
        var ids = new HashSet<string>();
        using var reader = command.ExecuteReader();
        while (reader.Read())
        {
            ids.Add(reader.GetString(0));
        }

        return ids;
    }

    /// <returns>Number of rows inserted; rows already present (same user, item, timestamp) are skipped.</returns>
    public int AddOfflinePlays(Guid userId, IReadOnlyList<OfflinePlay> plays)
    {
        if (plays.Count == 0)
        {
            return 0;
        }

        var user = userId.ToString("N");
        using var connection = Open(SqliteOpenMode.ReadWrite);

        var existing = new HashSet<(string, string)>();
        using (var query = connection.CreateCommand())
        {
            query.CommandText = "SELECT ItemId, DateCreated FROM PlaybackActivity WHERE UserId = @user AND DateCreated >= @from AND DateCreated <= @to";
            query.Parameters.AddWithValue("@user", user);
            query.Parameters.AddWithValue("@from", ToStored(plays.Min(p => p.DateCreated)));
            query.Parameters.AddWithValue("@to", ToStored(plays.Max(p => p.DateCreated)));
            using var reader = query.ExecuteReader();
            while (reader.Read())
            {
                existing.Add((reader.IsDBNull(0) ? string.Empty : reader.GetString(0), reader.GetString(1)));
            }
        }

        using var transaction = connection.BeginTransaction();
        using var insert = connection.CreateCommand();
        insert.Transaction = transaction;
        insert.CommandText = """
            INSERT INTO PlaybackActivity
              (DateCreated, UserId, ItemId, ItemType, ItemName, PlaybackMethod, ClientName, DeviceName, PlayDuration)
            VALUES (@date, @user, @item, 'Audio', @name, 'OfflinePlay', @client, @device, @duration)
            """;
        var insertDate = insert.Parameters.Add("@date", SqliteType.Text);
        var insertUser = insert.Parameters.Add("@user", SqliteType.Text);
        var insertItem = insert.Parameters.Add("@item", SqliteType.Text);
        var insertName = insert.Parameters.Add("@name", SqliteType.Text);
        var insertClient = insert.Parameters.Add("@client", SqliteType.Text);
        var insertDevice = insert.Parameters.Add("@device", SqliteType.Text);
        var insertDuration = insert.Parameters.Add("@duration", SqliteType.Integer);

        var inserted = 0;
        foreach (var play in plays)
        {
            var item = play.ItemId.ToString("N");
            var date = ToStored(play.DateCreated);
            if (!existing.Add((item, date)))
            {
                continue;
            }

            insertDate.Value = date;
            insertUser.Value = user;
            insertItem.Value = item;
            insertName.Value = play.ItemName ?? string.Empty;
            insertClient.Value = play.ClientName ?? string.Empty;
            insertDevice.Value = play.DeviceName ?? string.Empty;
            insertDuration.Value = play.PlayDuration;
            inserted += insert.ExecuteNonQuery();
        }

        transaction.Commit();
        return inserted;
    }

    private SqliteConnection Open(SqliteOpenMode mode)
    {
        var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = dbPath,
            Mode = mode,
            // Playback Reporting writes to the same file; wait out its locks instead of failing
            DefaultTimeout = 30,
        }.ToString());
        connection.Open();
        return connection;
    }

    private static string ToStored(DateTimeOffset value) =>
        value.LocalDateTime.ToString(LocalFormat, CultureInfo.InvariantCulture);

    private static bool TryFromStored(string value, out DateTimeOffset date)
    {
        var ok = DateTime.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal | DateTimeStyles.AdjustToUniversal, out var utc);
        date = ok ? new DateTimeOffset(utc, TimeSpan.Zero) : default;
        return ok;
    }
}
