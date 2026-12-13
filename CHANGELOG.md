# Changelog

## Unreleased

- Added the MIT license text, an English README, contribution and security guides, and issue forms.
- Added tests for playlist, guide and subtitle parsing and for log masking.
- Updated the packaging tools' `glob` and `minimatch` to versions without known vulnerabilities. They are not part of the app. Building now needs Node.js 22.12 or later.

## 1.1.1 (2026-12-13)

Security update for Windows and macOS.

- Stream addresses are no longer written to the diagnostic log. Previously, opening a stream from a plain M3U playlist in VLC could log the username and password in its address.
- Addresses in older logs are removed on first launch.
- The OpenSubtitles username is now stored encrypted, and an unencrypted copy of the IPTV username was removed.

If you shared a log from 1.1.0, change your IPTV password.

## 1.1.0 (2026-12-13)

First public release, for Windows, macOS and Samsung TV.
