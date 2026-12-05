# Jellywind

*insert platform* Rewind, but for Jellyfin.

Jellywind is a Jellyfin plugin that gives every user a slideshow recap of their year in music: top songs, artists, albums and genres, when they listened, what they discovered, and what they skipped. It builds the recap from the history the [Playback Reporting](https://github.com/jellyfin/jellyfin-plugin-playbackreporting) plugin records, so it works for any past year that history covers.

Heavily inspired by Chaphasilor's [jellyfin-rewind](https://github.com/Chaphasilor/jellyfin-rewind).

## What's in a recap

- Minutes listened, plays, days listened and longest daily streak, compared with the year before
- Listening by month (with each month's top song and artist) and by hour of the day
- The app you listened with most
- A quiz to guess your song of the year before it's revealed
- Top songs, artists, albums and genres
- New artists you found, artists you came back to, and artists that stayed in your top 10
- Your most-skipped songs, and favorites you didn't play all year
- Song previews on each slide, which you can mute
- A summary you can save as an image, and a button that saves your top 50 songs as a private playlist

## Screenshots

| | | |
|:-:|:-:|:-:|
| ![Start screen with a year picker](docs/screenshots/start.png) | ![Minutes listened, compared with last year](docs/screenshots/minutes.png) | ![Bar chart of listening by month](docs/screenshots/busiest-month.png) |
| ![Quiz to guess your top song](docs/screenshots/quiz.png) | ![Top 10 songs with covers and play counts](docs/screenshots/top-songs.png) | ![New artists discovered this year](docs/screenshots/new-artists.png) |
| ![Summary slide with totals, playlist and share buttons](docs/screenshots/summary.png) | ![The shareable summary image](docs/screenshots/share-image.png) | |

## Requirements

- Jellyfin 12.0 or newer
- The **Playback Reporting** plugin, installed and active. Jellywind reads its database and can't do anything without it.
- Enough Playback Reporting history. Playback Reporting deletes old plays after a set time. For year-over-year comparisons and discovery, set its retention to at least 2 years. Jellywind warns administrators if it's set lower.

## Installation

### From the plugin repository

1. In the Jellyfin dashboard, go to **Plugins → Repositories** and add:
   ```
   https://github.com/MagiShira/JellyWind/releases/latest/download/manifest.json
   ```
2. Install **Jellywind** from the catalog.
3. Restart Jellyfin.

### Manually

Download `jellywind_<version>.zip` from the [releases page](https://github.com/MagiShira/JellyWind/releases). Extract `Jellywind.dll` into a `Jellywind` folder in your server's `plugins` directory, then restart Jellyfin.

## Usage

Open `<your server address>/Jellywind/` in a browser.  To open a specific year directly, add `?year=2025`. Otherwise it opens last year, or the current year once December starts.

### Adding a link to the Jellyfin sidebar

To give your users a link in the Jellyfin web client's menu, add this to jellyfin-web's `config.json`:

```json
"menuLinks": [{ "name": "Jellywind", "icon": "replay", "url": "/Jellywind/" }]
```

### Importing offline plays from Finamp

On Jellywind's start page, open **Listened offline in Finamp?**, export your playback history from Finamp, and import the file. Jellywind adds those plays to Playback Reporting's database under your account, where they show up as playback method `OfflinePlay`. Importing the same file again doesn't add duplicates.

## Configuration

In **Dashboard → Plugins → Jellywind**:

- **Hide the server address on shared images:** by default the summary image includes your server's address. Turn this on to leave it off.

## How listening is counted

- Each play counts for no more than the length of the track. This stops paused or stalled sessions from inflating the totals.
- A play is a **skip** if it lasted under 30 seconds and under half the track. Skips count toward minutes listened but not toward play counts.
- Years start and end at midnight in the viewer's time zone.
- A track is left out if it was removed from the library, or if the user can't access it anymore.

## Building from source

You need the .NET 10 SDK.

```sh
dotnet build -c Release        # bin/Release/net10.0/Jellywind.dll
dotnet test Jellywind.Tests
```

The web page (`web/`) and the settings page (`Configuration/configPage.html`) are compiled into the DLL as embedded resources, so the DLL is the only file you need to install.


## License

[GPL-3.0](LICENSE)
