# EA Player

**English** · [Türkçe](README.tr.md)

An open-source IPTV player for Windows and macOS (Electron), with a separate remote-controlled app for Samsung TVs (Tizen). It plays M3U / M3U_PLUS links, local M3U files and Xtream Codes accounts that you already have.

> EA Player is only a player. It does **not** include or provide channels, films, playlists or accounts. Add only playlists you have the right to use.

The interface is currently in Turkish.

## Install

Download from [**Releases**](https://github.com/life4kill/ea-player/releases/latest):

| Device | File |
|---|---|
| Windows 10/11 (64-bit) | `EAPlayer-Setup-….exe` (installer) or `EAPlayer-Portable-….exe` |
| Mac, Apple Silicon | `EAPlayer-…-mac-arm64.dmg` |
| Mac, Intel | `EAPlayer-…-mac-x64.dmg` |
| Samsung TV (Tizen) | `EAPlayer-TV-imzasiz.wgt` (unsigned, see [Samsung TV](#samsung-tv-tizen)) |

The desktop builds are not signed with a paid developer certificate, so the system warns you on first launch:

- **Windows:** "More info" › "Run anyway".
- **macOS:** try to open the app once, then System Settings › Privacy & Security › "Open Anyway".

You can check a download against `SHA256.txt` in the same release. The release notes say which packages were tested on real devices.

## Features

- Live TV, films and series with virtualised lists that stay smooth with 100,000+ items
- XMLTV programme guide: now/next, schedule and catch-up
- Playback of MPEG-TS (mpegts.js), HLS (hls.js) and MP4/MKV, with automatic reconnect, format fallback and VLC as a last resort
- A local FFmpeg bridge that converts audio Chromium handles badly (MP2, AC-3, E-AC-3) while leaving the picture untouched
- External subtitles (SRT, VTT, ASS, MicroDVD, OpenSubtitles) with automatic synchronisation against the audio track
- Resume, next episode, favourites, history, global search, picture-in-picture and sleep timer
- Optional film details from TMDB and OMDb, using your own API keys
- PIN-protected parental controls

## Privacy and security

- No usage data is collected. The app connects to the servers you add, to the addresses inside your playlists (such as logos), and to TMDB, OMDb and OpenSubtitles if you enter keys for them.
- On desktop, account details and cached stream addresses are stored encrypted (Windows DPAPI / macOS Keychain).
- Stream addresses are removed from the diagnostic log.
- Addresses from playlists are treated as untrusted, and the window runs sandboxed with context isolation and a strict CSP.
- **On TV, account details are stored unencrypted** in the app's local storage.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Development

Requires Node.js 22.12 or later.

```
npm install
npm start          # run the app
npm test           # run the tests
npm run dist       # Windows installer + portable exe
npm run dist:mac   # macOS dmg + zip
```

You do not need an IPTV account: `node tools/mock/server.js` starts a fake Xtream server at `http://127.0.0.1:8099` (user `test`, password `test`).

| Folder | Contents |
|---|---|
| `src/main/` | Electron main process: playlists, guide, storage, networking, FFmpeg bridge |
| `src/renderer/` | Desktop interface and player |
| `tv/` | Samsung TV app |
| `test/` | Tests |
| `tools/` | Mock server, release and measurement scripts |

NSIS cannot build from paths longer than 260 characters, so use a short folder path on Windows.

## Samsung TV (Tizen)

```
tools/tv/build.sh              # build the unsigned package
tools/tv/build.sh 192.168.1.x  # build, sign, install and open on your TV
```

Samsung TVs only install packages signed with a Samsung certificate issued for that TV, so the downloaded `.wgt` cannot be installed directly. Enable Developer Mode on the TV, create a Samsung certificate profile named `EAPlayer` in Tizen Studio, then run the second command.

**Do not share your signed `.wgt`:** its signature contains your Samsung account e-mail and your TV's device ID.

## Contributing

Bug reports and pull requests are welcome in English or Turkish. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). Third-party components, including FFmpeg (GPL), keep their own licenses: see [THIRD-PARTY.md](THIRD-PARTY.md).
