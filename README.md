# WebDAV for YesPlayMusic

English · [简体中文](README.zh-CN.md)

Official WebDAV music source plugin for [YesPlayMusic](https://github.com/qier222/YesPlayMusic) (3.1.0 or later). Plays the music on a WebDAV server (a NAS, Nextcloud, rclone, OpenList / AList…) as a library.

## Installation

- **Option 1 (Recommended)**: Open YesPlayMusic → **Settings → Plugins → Official Plugins**, then install **WebDAV**.
- **Option 2**: Open **Settings → Plugins → Install Plugin** and paste `github.com/qier222/ypm-plugin-webdav`.

## Configuration

1. In **Settings → Plugins → WebDAV → ⋯ → Plugin Settings…**, fill in:
   - **WebDAV address**: can point straight at your music folder, e.g. `http://192.168.1.2:5005/music`
   - **Username** and **Password**
2. Switch to **WebDAV** in Music Source. The first scan walks the whole folder; the library fills in as it goes.

### OpenList / AList

- Use `http://server:5244/dav`, optionally followed by the music folder, e.g. `http://server:5244/dav/drive/Music`.
- The account needs the "WebDAV read" permission.
- Cloud drive storages default to the "302 redirect" WebDAV policy, which sends files to the drive's own links. The plugin may only talk to your server, so it can't read those files' tags and names them after their folders and files (playback still works). For full tags, covers and lyrics, set the storage's WebDAV policy to "Native proxy" then press "Test Connection" in Settings → Plugins → WebDAV to scan again. Audio then streams through the OpenList server.

## Features

- Reads tags from MP3, FLAC, M4A, OGG, Opus, WAV, AIFF, APE and WavPack (ID3v2 / ID3v1, Vorbis comments, MP4, APEv2), including old GBK-encoded Chinese tags
- Reads only the tags, with Range requests, never whole songs; later scans only read new and changed files
- Album covers from `cover.jpg`, `folder.jpg` etc. or embedded in the tags, saved locally so images never need the password
- Lyrics from a matching `.lrc` (and `.trans.lrc` translation, UTF-8 or GBK), or timed lyrics embedded in the tags
- Library, search, album and artist pages
- "Test Connection" in the settings counts the folders and songs at the address; with the saved address and account it also scans again in the background
- Scans once per app start (and again when the last scan is over an hour old)
- Skips folders starting with `.` and Synology's `@eaDir`, `#recycle` and the like

## Development

`test/` has scripts that run the plugin under Node; `test/host.mjs` stands in for the app's `host` object:

```sh
node test/try.mjs "http://127.0.0.1:5244/dav/Music" user password      # scan and print the library
node test/rescan.mjs "http://127.0.0.1:5244/dav/Music" user password   # a scan, then a rescan via Test Connection: requests and bytes
node test/errors.mjs "http://127.0.0.1:5244/dav/Music" user password   # messages for common setup mistakes
```

`gbk.js` comes from `node tools/gen-gbk.mjs > gbk.js`, `locales/` from `node tools/locales.mjs`, and the icon's source is `tools/icon.swift`.

## License

[MIT](LICENSE)
