# WebDAV for YesPlayMusic

[English](README.md) · 简体中文

[YesPlayMusic](https://github.com/qier222/YesPlayMusic) 官方 WebDAV 音乐源插件（需要 3.1.0 及以上版本）。把 NAS、Nextcloud、rclone、OpenList / AList 等 WebDAV 服务器上的音乐当作音乐库来听。

## 安装

- **方式一（推荐）**：打开 YesPlayMusic → **设置 → 插件 → 官方插件**，找到 **WebDAV** 点击安装。
- **方式二**：打开 **设置 → 插件 → 安装插件**，粘贴 `github.com/qier222/ypm-plugin-webdav`。

## 配置

1. 在 **设置 → 插件 → WebDAV → ⋯ → 插件设置…** 中填写：
   - **WebDAV 地址**：可以直接写到音乐所在的文件夹，例如 `http://192.168.1.2:5005/music`
   - **用户名** 和 **密码**
2. 在「音乐来源」里切换到 **WebDAV**。第一次会扫描整个文件夹，曲库在扫描过程中逐步出现。

### OpenList / AList

- 地址填 `http://服务器:5244/dav`，后面可以接着写音乐所在的目录，例如 `http://服务器:5244/dav/阿里云盘/音乐`。
- 账号要有「WebDAV 读取」权限。
- 网盘类存储默认的「WebDAV 策略」是 302 重定向，文件会跳转到网盘的直链。插件只能访问你填的服务器，读不到这些文件的标签，只能按文件夹和文件名显示（播放不受影响）。想要完整的标签、封面和歌词，把这个存储的 WebDAV 策略改成「本地代理」，再到 设置 → 插件 → WebDAV 点「测试连接」重新扫描。代价是播放时音频也要经过 OpenList 服务器。

## 功能

- 读取 MP3、FLAC、M4A、OGG、Opus、WAV、AIFF、APE、WavPack 的标签（ID3v2 / ID3v1、Vorbis Comment、MP4、APEv2），支持 GBK 编码的老式中文标签
- 只用 Range 请求读文件头部的标签，不下载整首歌；之后的扫描只读新增和改动过的文件
- 专辑封面：文件夹里的 `cover.jpg`、`folder.jpg` 等，或标签里内嵌的封面，保存在本地，不需要带密码加载
- 歌词：同名 `.lrc`（以及 `.trans.lrc` 翻译，UTF-8 或 GBK），或标签里内嵌的带时间轴歌词
- 音乐库、搜索、专辑和艺人页
- 设置里的「测试连接」会列出文件夹里有多少文件夹和歌曲；地址和账号是已保存的那组时，还会在后台重新扫描
- 应用每次启动扫描一次（距上次超过一小时也会重新扫描）
- 跳过 `.` 开头的文件夹和群晖的 `@eaDir`、`#recycle` 等

## 开发

`test/` 里是用 Node 跑插件的脚本，`test/host.mjs` 模拟了应用的 `host` 对象：

```sh
node test/try.mjs "http://127.0.0.1:5244/dav/音乐" 用户名 密码      # 扫描并打印曲库
node test/rescan.mjs "http://127.0.0.1:5244/dav/音乐" 用户名 密码    # 扫描一次，再用「测试连接」重新扫描，打印请求数和流量
node test/errors.mjs "http://127.0.0.1:5244/dav/音乐" 用户名 密码    # 常见设置错误的提示
```

`gbk.js` 由 `node tools/gen-gbk.mjs > gbk.js` 生成，`locales/` 由 `node tools/locales.mjs` 生成，图标源文件是 `tools/icon.swift`。

## 协议

[MIT](LICENSE)
