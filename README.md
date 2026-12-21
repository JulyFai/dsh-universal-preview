# dsh-universal-preview

DSH（DeepSeek Harness）右侧栏「全能预览」插件：内置文档预览不支持的格式，在这里补上，点开文件就能看，不用再跳到文件夹里用系统程序打开。

纯客户端解析 + 一个小宿主路由，零第三方运行时依赖：视频音频走 HTTP Range 流式传输，压缩包/字体/模型/EPUB 全部在页面里解。

## 支持的格式

| 类别 | 后缀 | 预览内容 |
| --- | --- | --- |
| 视频 | `mp4` `m4v` `mov` `webm` `ogv` `mkv` `3gp` `avi` `wmv` `flv` | 自绘控制条（播放/暂停、可拖进度条、缓冲条、音量、全屏、CC），走 HTTP Range 流式传输；同名字幕 `.vtt` / `.srt` 自动挂上 |
| 音频 | `mp3` `wav` `ogg` `oga` `opus` `m4a` `aac` `flac` `weba` `wma` `aiff` `aif` `amr` `mka` | 音频台 + 同一套自绘控制条（进度可拖、字幕可开关） |
| 压缩包 | `zip` `jar` `war` `apk` `tar` `tgz` `gz` `tar.gz` | 条目树；点条目看文本、图片或二进制大小 |
| 压缩包（仅识别） | `7z` `rar` `xz` `bz2` `zst` `lz4` | 说明浏览器端不支持解压，给出下载链接 |
| 字体 | `ttf` `otf` `ttc` `woff` `woff2` | 实际加载后渲染样张（中英文、数字、标点、字号阶梯） |
| 字幕 | `srt` `vtt` `ass` `ssa` | 时间轴 + 原文两种视图 |
| 3D 模型 | `stl` `obj` `ply` `glb` `gltf` | Canvas 渲染，拖拽旋转、滚轮缩放、线框切换、三角面统计 |
| 电子书 | `epub` | 解析 OPF 书脊，按章节阅读 |
| 配置/数据 | `toml` | 键值树 + 原文 |
| 固件 | `hex` | Intel HEX 记录校验、分段地址与十六进制转储 |
| 特殊图片 | `avif` `heic` `heif` `tif` `tiff` `jxl` | 交给浏览器解码；解不了时说明原因并给下载链接 |

内置预览已经覆盖的格式（Markdown、代码、纯文本、PNG/JPEG/WebP/GIF/BMP/ICO/SVG、PDF、CSV/TSV、Office 文档）不会被本插件抢走。

## 安装

三种来源任选：

```sh
# GitHub 仓库
dsh plugin --profile desktop add github:JulyFai/dsh-universal-preview

# 本地目录（开发时用，改成 link: 安装）
dsh plugin --profile desktop add D:\path\to\dsh-universal-preview

# 发布包
dsh plugin --profile desktop add https://github.com/JulyFai/dsh-universal-preview/releases/latest/download/dsh-universal-preview.tgz
```

也可以在 DSH 的「设置 → 插件 → 添加插件」里填仓库地址或目录绝对路径。装完刷新页面；宿主侧那条 `/dsh-universal-preview/media` 路由要重启一次 DSH 才会挂上。

## 结构

```
package.json          # dsh.bundle.patch + dsh.client（platform=web, inject 提示）
cordis.patch.yml      # bundle patch：挂一行 Loader 条目
lib/index.js          # 宿主半侧：/dsh-universal-preview/media（Range 流式）、/subtitle
lib/client.js         # 浏览器半侧（scripts/build.mjs 生成，不要手改）
src/client/*.js       # 浏览器源码，按文件名顺序拼接
scripts/build.mjs     # 拼接 + 套 __ModuleLoader__ 工厂
test/parsers.mjs      # TOML / HEX / STL / OBJ / PLY / SRT / ASS / HTML 解析自测
test/archives.mjs     # 内存里造 zip / tar / tgz 验证解析（仓库自包含，不依赖本机文件）
.github/workflows/check.yml  # CI：重建 bundle、比对产物、语法检查、跑自测
```

## 实现要点

- 注册走 DSH 的文档预览契约：`documentPreviews.register({ id, extensions, priority, title, loading })`，
  同时把正文注册进 `sidebar.right.tab.document` 这个 keyed slot（同一个 id），与内置图片/PDF 预览同一套打开方式。
- `loading: 'bytes-complete'` 的格式直接拿 `content.data`（宿主已读好的字节）；视频/音频用 `loading: 'renderer'`，
  只从 `useResource()` 拿绝对路径，由宿主路由流式送出。
- 宿主路由 `auth: 'required'`，未登录一律 401；只接受 `GET`/`HEAD`，支持 `Range` 与 `416`，不写任何缓存。

## 已知限制

- 完整字节加载受宿主 32 MiB 上限限制，更大的压缩包/字体/模型只能下载后看。
- 视频音频能不能解码取决于 Chromium：MKV / HEVC / AVI / WMA 常放不了，播放器会给出提示和下载入口。
- 自绘控制条没有画中画按钮；替换原生控制条是有意的——原生进度条在部分宿主布局里拖不动。
- 压缩包内部条目文本最多 200 KB；7z/rar/xz/bz2/zst 只识别不解压。
- 3D 为 Canvas2D 软件渲染，没有 WebGL；超大模型会掉帧。glTF 只画三角形，忽略蒙皮/动画。
- EPUB 只渲染文字，样式、图片、目录层级不还原。

## 开发

```sh
node scripts/build.mjs    # 改完 src/client/*.js 后重建 lib/client.js
node test/parsers.mjs
node test/archives.mjs

# 真浏览器验证（本机 Edge + 一个音视频文件）
node tools/ui-seek.mjs "D:\path\to\sample.mp4"    # 用真实 bundle 渲染播放器、模拟拖动进度条并断言 seeked
node tools/media-seek.mjs "D:\path\to\sample.mp4" # 只验证宿主 Range 路由在 Chromium 里可拖
```

改完源码要重建 `lib/client.js` 并让 DSH 重新组合一次（插件页里把这一行开关拨一下，或重启 DSH）；客户端代码通过 Client HMR 到达已打开的页面。

`tools/ui-seek.mjs` 首次运行会从 jsDelivr 拉一次 React 18 UMD（缓存在 `tools/.vendor/`，已 gitignore），并用无头 MS Edge 驱动。

## 更新日志

### 0.1.3

- 拖动后不再轻易报「跳转没有生效」：确认窗口从 1.2 秒放宽到 4 秒（正在加载的元素本来就慢），
  失败时先用 `fastSeek`（关键帧跳转）自动重试一次，仍失败才提示，并按原因分两种文案（元素拒绝 / 尚无可跳转范围）。
- **播放位置记忆**：同一文件 10 分钟内记住上次位置；侧栏重新挂载预览体（资源刷新、切页签）后，
  播放器恢复到该位置而不是回到 0:00 —— 这正是「有时生效有时不生效」的常见原因。
- 元素还没有可跳转范围时，改用媒体片段 `#t=<秒>` 重新加载到目标位置。
- 进度条拖拽加了 pointer capture，拖到滑块外松手也不会再冻结时间显示。
- `tools/ui-seek.mjs` 增加「卸载后重挂载，位置是否保留」断言。

### 0.1.2

- 播放失败不再笼统地说「MKV / HEVC / AVI」：错误卡现在显示 Chromium 媒体错误码的含义（中断 / 网络 / 解码 / 编码不受支持）、
  宿主路由返回的 HTTP 状态与 Content-Type 与字节数，以及 WAV 头解析出的真实音频格式（编码 / 声道 / 采样率 / 位深）。
- 错误卡新增「重试」按钮（带缓存穿透参数，重新拉一次媒体）和「用系统播放器打开」按钮。
- 新增宿主路由 `POST /dsh-universal-preview/open`：同源校验 + 扩展名白名单（只允许媒体与图片），交给系统默认程序打开。
- 补充解析器自测：WAV 头描述、媒体错误码文案。

### 0.1.1

- 视频/音频播放器换成自绘控制条：播放/暂停、可拖进度条（普通 DOM range 输入）、缓冲进度、音量、全屏、字幕 CC、快捷键；
  修复原生 `<video controls>` 进度条在右侧栏窄容器里无法拖动的问题。
- 元信息条新增「可拖 0:00–1:30」徽标显示浏览器报告的 seekable 区间；跳转 1.2 秒未生效时播放器下方直接提示。
- 新增 `tools/ui-seek.mjs`：用真实 `lib/client.js` + React 18 UMD + 无头 Edge 渲染播放器并模拟拖动进度条，断言 seeked。
- 测试改为自包含（zip/tar/tgz 在内存里生成），新增 GitHub Actions `check` 工作流（重建比对 + 语法检查 + 测试）。

### 0.1.0

- 首个版本：右侧栏预览视频/音频、压缩包、字体、字幕、3D 模型、EPUB、TOML、Intel HEX、HEIC/AVIF/TIFF。

## License

MIT
