# 红果短剧平板版（Android APK）

把桌面版的「浏览 / 搜索 / 播放」复刻到平板上，通过 GitHub Actions 云端自动构建 APK。

## 功能

- **浏览**：分类（真人剧/漫剧/AI剧/漫画）+ 题材筛选，卡片带简介/评分/标签
- **搜索**：按剧名搜索
- **播放**：在线取源（1080P HEVC）+ 自动解密 + 选集，播放前先加载到内存

## 工作原理

- 列表/搜索：抓取官网 `hongguoduanju.com` 的服务端渲染数据
- 取源/解密：复用桌面版签名模块（`app-source` 等），通过 esbuild + 浏览器 shim 打包，走 Capacitor 原生 HTTP 绕过跨域
- 视频是加密的（CENC-AES-CTR），播放前需在设备内存里解密，每集约需数秒

## 已知限制

- 每集播放前要下载并解密，首次约几秒到十几秒（取决于网络和平板性能）
- 片源是 HEVC 编码，少数不支持 HEVC 硬解的平板可能无法播放（播放器会提示）
- 视频只在内存缓存，退出应用后需重新加载；不支持保存到本地

## 构建 APK（云端）

### 第一步：创建 GitHub 仓库

1. 打开 https://github.com/new
2. 仓库名随便填，比如 `hongguo-tablet`，选 **Public**
3. **不要**勾选 "Add a README"（本地已有）
4. 点 Create repository

### 第二步：推送代码

在项目目录 `D:\hongguo-tablet` 打开命令行，执行（把 `你的用户名` 换成你的）：

```
git init
git add .
git commit -m "init"
git remote add origin https://github.com/你的用户名/hongguo-tablet.git
git branch -M main
git push -u origin main
```

> 如果提示输入用户名密码：用户名填 GitHub 账号，密码要用 **Personal Access Token**（不是登录密码）。
> 生成方法：GitHub 头像 → Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token，勾选 `repo` 权限。

### 第三步：等待构建并下载 APK

1. 打开你的仓库页面，点顶部 **Actions** 标签
2. 会看到 "Build Android APK" 正在运行（黄色圆点），点进去看进度
3. 完成后（绿色对勾），滑到页面底部 **Artifacts** 区域，点 `hongguo-tablet-apk` 下载
4. 解压得到一个 `.apk` 文件

### 第四步：安装到平板

- 把 APK 传到平板（U 盘 / 微信 / 网盘都行），点开安装
- 首次安装需要在系统设置里允许「安装未知来源应用」
- 安装后打开即可用

## 重新构建

每次改代码后，重新 push 就会自动重新构建：

```
git add .
git commit -m "描述改动"
git push
```

## 本地开发（可选）

如果有 Node 环境，可以在电脑上预览界面（播放功能需在真机 APK 里才完整）：

```
npm install
npm run dev
```

浏览器打开提示的地址即可。

## 目录说明

- `src/api.js`：统一数据层（列表/搜索/取源/解密）
- `src/native/`：打包后的签名取源模块与视频解密模块
- `src/shims/`：Node API 的浏览器兼容层（crypto/zlib/axios/timers）
- `src/pages/`：浏览、搜索、播放三个页面
- `scripts/build-native.mjs`：把桌面版签名模块打包成浏览器 bundle
- `android/`：Capacitor 生成的 Android 工程
- `.github/workflows/build-apk.yml`：云端构建配置

## 内置播放器与 HEVC

红果片源多为 HEVC(H.265)，WebView 的 `<video>` 不支持，部分平板自带的系统播放器也解不出来。
所以 App 内置了播放页 `PlayerActivity`，按下面顺序尝试，前一档失败或 8 秒无画面会自动降级，
也可以点底部按钮手动切换：

1. `软解` — libVLC + ffmpeg 软件解码（默认，完全不依赖设备解码能力，HEVC 8/10bit 都能解）
2. `硬解` — libVLC 走硬件解码（省电，能硬解时优先用它更省资源）
3. `Exo` — ExoPlayer(media3)，带解码器回退
4. `系统` — 交给外部播放器

顶部黄色文字是链路诊断（下载字节数/BOX 结构/轨道编码/设备解码器列表），点一下可展开。

第三方组件：libVLC (`org.videolan.android:libvlc-all`) 以 LGPLv2.1 授权随 APK 分发，源码见 https://code.videolan.org/videolan/vlc-android 。

## 黑屏根因（2026-12-08 定位）

真机截图证据：四种内置播放模式都是「右上角抓帧小窗有画面、主画面纯黑 (0,0,0)」，
而系统播放器完全正常。ffprobe 与 ffmpeg 也确认文件是普通 HEVC Main 1080x1920，
全片解码零错误。所以解码、文件、设备都没问题，是**显示层被盖住**。

根因：`AppTheme.VideoPlayer` 里写了 `<item name="android:background">@android:color/black</item>`。
theme 级 `android:background` 会作为「所有 View 的默认背景」应用到该 Activity 的每一个
View，包括 VLC / ExoPlayer 创建的 `SurfaceView` 和 PlayerView 的 shutter。SurfaceView 的
视频内容在独立图层、靠窗口"打洞"透出，一旦被刷上不透明黑底，洞口就被涂死 → 全黑；
而 `PixelCopy` / `TextureView.getBitmap` 读的是底层 Surface 缓冲，不受 View 背景影响，
所以小窗能拿到真实帧。切到「系统」时 `videoHost.removeAllViews()` 清空视频 View，
容器自身的深蓝灰底色立刻可见，进一步印证。

修复：
1. 删除播放页主题的 `android:background`（只保留 `android:windowBackground`）；
2. 递归把视频容器内的 SurfaceView / TextureView 显式设为透明背景，PlayerView 的
   shutter 设为透明；
3. 新增「画面兜底」：把抓到的帧以 ~20fps 画进铺满全屏的普通 `ImageView`
   （复用一块 540x960 Bitmap，零持续分配）。普通 View 一定参与窗口合成，
   即使某些机型的原生 Surface 图层仍不显示，也能保证出画。

播放页底部「画面兜底:开/关」可切换：开启时必定有画面（分辨率/帧率略低于原生），
关闭后走修复后的原生 Surface（画质与流畅度最好）。首次验证建议两个状态都试一下。

## 默认播放器：Exo表层（ExoPlayer + SurfaceView）

真机四路对比结论（小米平板 7，HEVC Main 1080x1920 30fps）：

| 模式 | 解码 | 画质/流畅度 | 资源占用 | 进度条 |
| --- | --- | --- | --- | --- |
| **Exo表层（默认）** | MediaCodec 硬解（`c2.qti.hevc.decoder`） | 原生 1080p/30fps，零拷贝 | 最低，硬件解码器直出 Surface | 有（拖动/倍速/暂停） |
| Exo纹理 | 同上，但走 TextureView | 多一次 GPU 纹理上传，略逊 | 略高 | 有 |
| 软解（libVLC） | ffmpeg 软件解码 | 可用但依赖 CPU | 最高，1080p 软解持续占 CPU | 无 |
| 硬解（libVLC） | 硬解，但多一层封装 | 可用 | 中 | 无 |

因此默认档位改为 `exo-sv`，降级链 `exo-sv → exo → vlc-sw → vlc-hw`，
「画面兜底」默认关闭（不需要额外抓帧开销）。诊断面板默认折叠为 3 行，点一下展开。

## 打开速度

原来写文件每 32KB 跨 Capacitor 桥接往返一次并 flush 磁盘，8.1MB 要 **249 次**，
是"正在解密视频转圈很久"的主因。现在：

- 每块 128KB（63 次往返，约 4 倍提速），base64 用 8KB 子块 `fromCharCode.apply`
- 原生侧改 `BufferedOutputStream(64KB)`，不再每块 flush
- 写文件阶段也会回报进度百分比；诊断里新增下载/解密耗时（ms）

APK 只保留 `arm64-v8a`（去掉 armv7 的 libVLC），体积约减少 12MB。

## 播放页（2026-12-08 简化，只有一个播放器）

黑屏问题彻底解决后，四路 A/B 与诊断面板全部移除，只保留实测最优的一条路：

- **ExoPlayer + SurfaceView + MediaCodec 硬件解码**（`c2.qti.hevc.decoder`），零拷贝、占用最低、画质最好
- 自带控制器：播放/暂停、拖动、倍速、全屏；系统栏自动隐藏，滑动边缘唤出
- **播放期间保持屏幕常亮**（`FLAG_KEEP_SCREEN_ON`），不会息屏
- 界面只剩下画面和左上角淡出的「第 N 集」，没有诊断文字、没有切换按钮
- libVLC 依赖已删除，APK 从 30MB 降到约 18MB

### 自动连播

播放结束（`STATE_ENDED`）时，播放页通过插件事件 `ended` 回到 JS，
JS 用下一集的 `vid_index` 继续准备并起新的播放页：

- 播放开始后立刻在后台**预下载下一集**（下载 + 解密 + 写入缓存目录），
  所以正常连播是秒开，而不是等 8MB 下载
- 下一集已在缓存目录里时直接 `play` 该文件，跳过 8MB 桥接传输
- 新的播放页起来时会自动结束上一个播放页，返回栈里不会堆一串播放页
- 已经是最后一集时停在结束画面，点一下退出

## 连续点选集不卡住（关键修复）

之前连点会卡在「下载视频」或报 `Failed to fetch`，根因是**下载层没有取消机制**：

- 每次点击都会发起一路 8MB 下载，且都无法中止，WebView 每域名连接数被吃光，
  后续请求排队不返回 → 一直转圈；连接耗尽时浏览器直接抛 `Failed to fetch`
- 现在：新点击立刻 `AbortController.abort()` 掉上一个下载与预下载；
  同一集正在准备时重复点击直接忽略
- 下载改成流式读取，进度是**真实字节百分比**（以前只能显示 0%）
- 下载阶段加了「25 秒无任何数据 → 判定卡死」的看门狗，超时会落到可点的「重试」
- 写文件仍是全局串行 + 每次唯一文件名，杜绝两个任务写同一个文件

## 播放页交互（2026-12-08 新增）

单击画面呼出控制器，此时：

- **左上角**：`‹ 剧名 第N集` —— 点箭头返回列表页
- **右下角**：`选集` —— 直接插进播放器自带的底部控制栏，跟着控制器一起显隐

点「选集」→ 右侧滑出深色抽屉（4 列网格，当前集为橙色高亮并带「正在播放」三根竖条），
画面自动缩到左侧不被遮挡；点 ✕、点空白以外的返回键、或再次点当前集都会收起抽屉。

在抽屉里点另一集：播放页通过插件事件 `pick` 通知 JS，JS 走与自动连播相同的准备流程
（命中预下载缓存则秒切），准备完成后起新的播放页，旧页面自动结束。
抽屉标题在准备期间显示「正在准备第 N 集…」，25 秒没完成则显示「加载失败，请重试」。

## 连播/选集卡住的真正原因（2026-12-08 深夜定位）

现象：一集播完顶部停在「正在播放下一集…」，点选集也只显示「正在准备第 N 集…」，
两者都不动；**退出播放页回到 WebView 后，新一集立刻被准备好并弹出播放页**。

这组现象说明事件没有丢，下载也没失败——是 **WebView 里的 JS 在播放页期间被系统降级**：

- 播放页是一个覆盖在 WebView 上的独立 Activity，宿主 Activity 被 `onStop`；
- Chromium 对不可见的页面会降级渲染进程，**网络请求被推迟、promise 回调被挂起**；
- 而「下载下一集」「解密封装」「写文件」「起新播放页」全都跑在 WebView 的 JS 里，
  于是整条链在播放页期间停住，一直等到 WebView 重新可见才继续 → 表现为"退出播放页才动"。

修复（两条腿走路）：

1. **让 WebView 在播放期间保持活跃**
   - 播放页主题加 `android:windowIsTranslucent=true`（视觉仍是全屏黑），
     宿主 Activity 只 `onPause` 不 `onStop`，WebView 不会被降级；
   - 播放页 `onCreate`/`onResume` 主动 `webView.resumeTimers()` + `webView.onResume()`；
   - 因为窗口透明，播放器改用 **TextureView**（`res/layout/player_texture.xml` 里
     `app:surface_type="texture_view"`）——SurfaceView 在透明窗口里无法正常合成，会黑屏。
2. **连播尽量不依赖 JS**
   - JS 预下载完下一集就调用原生 `armNext(index, path)` 登记；
   - 播放结束（`STATE_ENDED` 或看门狗判定）时，原生若发现下一集已登记且文件存在，
     就**直接 `startActivity` 切下一集**，完全绕过 WebView；
   - 没有登记才退回 JS（`notifyEnded`），并加 20 秒兜底：超时后提示「点一下屏幕重试」。

### 播完偶发不连播（已修）

ExoPlayer 有时在文件末尾停在 `STATE_READY` 而进不了 `STATE_ENDED`（末尾几百毫秒读不到数据），
于是永远不会触发连播；而手动把进度条拖到末尾会重新触发状态变化，所以"拖一下就又好了"。
现在加了 400ms 巡检看门狗：`STATE_ENDED`、或已到结尾 1 秒没有推进，都判定播放结束。

## 播放页手势（2026-12-08 新增）

- **单击**：呼出控制器（左上角返回、底部「选集」）
- **双击**：暂停 / 继续（`GestureDetector` 只旁听不消费事件，不影响单击与进度条拖动）
- **选集抽屉打开时，点左侧任意非抽屉区域**即收起（全屏透明遮罩 + 抽屉自身吞点击）
- 选集格子改为 5 列、尺寸缩小
