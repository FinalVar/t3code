# Android fork 维护说明

这个 fork（FinalVar/t3code）只发 Android arm64 APK，包名 `com.t3tools.t3code.dev`，在上游
pingdotgg/t3code 之上改了 `apps/mobile` 和少量共享代码。这里记的是从代码里看不出来、做错了代价大的事。

## 发版

一个脚本，PC 和 GitHub Actions 都用它：`apps/mobile/scripts/fork-android-release.ts`。
它定 tag、prebuild、Gradle 构建、用私钥重签、核对签名和 versionCode、写 `latest.json` 和发布说明，
加 `--publish` 时再建 GitHub Release（HEAD 必须已推到 origin）。

PC（PowerShell）：

```powershell
. C:\Users\x\dev\scratch\t3\t3env.ps1
. C:\Users\x\dev\keys\t3code-fork\signing-env.ps1
$env:T3CODE_GRADLE_INIT_SCRIPT = 'C:\Users\x\dev\gradle-mirrors.gradle'
node apps/mobile/scripts/fork-android-release.ts --notes notes.md --publish
```

不带 `--notes` 时，说明里列出上次发版以来 mobile 相关的提交标题。产物在
`apps/mobile/build/fork-release/<tag>/`。

Actions：`Fork Android release` 工作流，手动触发，可填说明。

### 版本号

- tag：`android-v<版本>-<YYYYMMDD>-<n>`，日期按北京时间，`n` 是当天第几个版本（脚本查远端已有 tag 自动加一）。
- versionCode：`YYYYMMDD * 100 + n`，由 `app.config.ts` 从环境变量 `T3CODE_FORK_RELEASE_TAG` 算出，
  所以新版本一定比旧版本大，系统也会拒绝装回旧版。不要再手改代码里的版本常量。

## 签名（重要）

2026-12-11 之前的版本都用 React Native 模板里公开的 debug 证书签名，任何人都能签出能覆盖安装的 APK。
之后改为 fork 自己的私钥，并用 APK 签名 v3 的密钥轮换（lineage）让旧安装直接升级、数据保留：

- 私钥、密码、lineage 在 PC 的 `C:\Users\x\dev\keys\t3code-fork\`（`release.p12`、`signing-env.ps1`、
  `lineage.bin`、`old-debug.keystore`）。**这个目录必须另外备份**：私钥丢了，以后的版本就无法覆盖安装，只能卸载重装。
- lineage 里旧 debug 证书只保留“沿用已安装数据”和“签名权限”两项（app 自己声明了签名级权限，
  少了后者覆盖升级会被拒）；回滚、共享 UID、认证都关了，所以拿公开 debug 证书签的 APK 装不上新版本
  （模拟器上实测：`INSTALL_FAILED_UPDATE_INCOMPATIBLE`）。
- 每次签名都要带 lineage（脚本会做）：v1/v2 用旧 debug 证书，v3 用新私钥，轮换从 Android 9 起生效。
- Actions 需要的 secrets：`T3CODE_ANDROID_SIGNING_STORE_BASE64`（release.p12 的 base64）、
  `T3CODE_ANDROID_SIGNING_STORE_PASSWORD`、`T3CODE_ANDROID_SIGNING_LINEAGE_BASE64`。

## 应用内更新

`src/features/updates/fork-updates.ts` 读最新 Release 的 `latest.json`（先 GitHub，失败再走 gh-proxy.com、
ghfast.top 镜像），按 versionCode 判断有没有新版本，下载时校验 `latest.json` 里的 SHA-256。
原生端安装前还会核对：包名相同、versionCode 更大、签名证书在本机已装版本的证书链里。
镜像只是转发，校验不过的东西装不上。

2026-12-11 之前的旧版本靠解析 Release 说明里的 `SHA-256: <hex>` 更新，所以脚本生成的说明里这一行要保留、并且排在最前面。

## 合并上游

```bash
git fetch upstream && git merge upstream/main
```

- `src/i18n/translations/*.json` 冲突时一律取上游（`git checkout --theirs`）。fork 自己的文案放在
  `src/i18n/fork-translations.json`，运行时合并。加了或改了 fork 的 UI 文案后，在 `apps/mobile` 跑
  `node scripts/fork-i18n.ts` 列出缺哪些翻译（它会临时跑 `gt generate`，再把 en.json 还原成上游的）。
- `deps/react-native-enriched-markdown-1.2.0-t3.21-1a94b2c9-t3fork4.tgz` 是官方 tarball 加上 fork
  的修复（同目录 `react-native-enriched-markdown.t3fork.patch`：分段 Markdown 排完版后按实际高度
  更新，React 渲染的代码块/图片（block slot）也挪到实际排版的位置，重新渲染后也保留；修一加等机型
  中文消息底部多出空白；`cpp/enrmrkd/enrmrkd.c` 里 `*` 的强调按 markdown-cjk-friendly 规则判断左右侧，`**重点。**然后`
  这种中文标点后紧跟汉字的加粗才能闭合，`_` 仍按 CommonMark）。仓库不允许用 pnpm patch 改这个包。上游换新包时：
  解开新包，套这个 patch（上游已修好就不用），重新打包成 `<新包名>-t3forkN.tgz`（N 每次加一），改
  `apps/mobile/package.json` 和 `pnpm-workspace.yaml` 的 `allowBuilds` 里的文件名，再 `vp i`。
- 共享包（`packages/*`）尽量不改。列表排序在 `features/threads/sortActiveThreadsForList.ts`，由
  `useThreadList` 通过 `buildThreadListItems` 的 `sortActive` 传进 client-runtime（2027-01-02 起上游把列表
  逻辑搬进了共享包，那里只加了这一个可选参数）。上游测 Active 手动排序的用例要改成 fork 的规则
  （Active 按聊天列表排，忽略手动移动），不要删掉。
- 上游删掉了 `@t3tools/contracts` 和 `effect/reactivity` 的总入口，fork 的文件也要从具体模块导入，
  如 `@t3tools/contracts/baseSchemas`、`effect/reactivity/AsyncResult`。
- 冲突很多时先用 `git merge -X ignore-all-space` 试算：fork 的 `FloatingScreen` 少一层缩进，默认合并会把整屏
  都算成冲突。
- 合并后在 PC 跑 typecheck、lint 和 mobile 测试。上游去掉了各包的 `typecheck` 脚本：在 `apps/mobile`
  和改过的包里跑 `..\..\node_modules\.bin\effect-tsgo tsrs --noEmit`；lint 要套一层
  `node_modules\.bin\effect-tsgo vp lint <文件>`（直接 `vp lint` 会报 Unknown plugin 'effecttsgo'）。
  上游 lint 禁止测试里用 `vi.mock`，fork 的测试只测纯逻辑。PC 上有几处与 fork 无关的固定失败：
  `checkout-new-task-branch`（Windows 换行）、`utf16-to-utf8`（没有 bash）、client-runtime 的
  `threadSnoozed`（中文星期名）、`ThreadMarkdownImage` 在 `T3_MOBILE_TEST_PLATFORM=android` 下。

## fork 的主要改动在哪

- Android 上的抽屉按内容高度弹出，最高到窗口的 90%（`FIT_SHEET_MAX_HEIGHT`）。通用 `Sheet` 用
  `detents="fitToContents"`；路由抽屉在 `Stack.tsx` 加 `androidFit: true`，屏幕外层换成
  `FitSheetFrame`，里面的 ScrollView 用 `fitSheetScrollClassName`（不能是 `flex-1`，否则高度为 0），
  LegendList 用 `useFitSheetList()` 按内容量高度。内容会超过 90% 的抽屉，滚动区要写
  `nestedScrollEnabled`，否则往下拉不会滚回顶部，而是直接收起抽屉。「状态」面板不写它，用 `Sheet growsToStatusBar`：
  内容够多时顶到状态栏下并锁住（原生 `T3SheetDragModule.kt`），下拉只滚内容，侧滑返回或点左上角箭头才收起；
  没顶满时按在哪里下拉都能收起（写了 `nestedScrollEnabled` 就只剩标题栏能拉）。上游的 `fullHeight`、带 `confirm`
  或 `pages` 的表单抽屉保持上游的固定高度，不按内容缩放。上游新增或改动抽屉时照这个改。不改的：带搜索框的
  审阅人选择、添加环境表单、文件/Git 检查器（按内容会随输入跳动或本身是浏览器）。
- 原生模块 `modules/t3-liquid-glass`：液态玻璃、按压效果、后台保活服务、自更新。
- 设置：外观 → 液态玻璃（完整 / 减弱 / 关闭）；对话 → 触感反馈（Android 默认关）；
  环境 → 后台保活（有 agent 在跑时保持连接，后台闲置 10 分钟后自动停止）。
- 手机上没有底部标签栏和新建悬浮按钮，新建在顶栏，设置从品牌标题进。
- 液态玻璃的取景层里一旦有 WebView，就整层只画一次（`T3GlassTargetModule.kt` 的 `drawsOnce`），页面和
  玻璃共用结果。否则 WebView 一帧被画好几遍，RenderThread 会在它的 Vulkan 绘制里崩掉或死锁。不要改成给
  WebView 单独加硬件图层：对话里的 HTML 卡片滚进屏幕后会一直空白。
- 整个应用变成一片空白、点不动（`T3ReactHostPackage.kt`）：RN 0.88 会提前创建视图，主线程忙时会弄丢刚挂载就被压平的视图，
  之后移除它就抛 `Unable to find parentView for tag`；Expo 又把异常吞掉，进程活着但界面没了。所以关掉了视图预创建，
  并在 React 出致命错误时写下 `files/react-native-failure.txt` 再重开应用（60 秒内再出错就直接崩溃，不循环重启）。
  升到 RN 0.89 后去掉 `ViewPreallocationOff`，重开应用那部分留着。
- 原地显示的图片用 `useImageAssetUrl`（断线后保留已显示的图），不要用 `useAssetUrl`（断线即清空）。
- 图片最近一次签名的地址和文件版本存在手机数据库里（`state/rememberedAssetUrls.ts`，每个环境留最近 1000 条）。
  打开对话时还没连上，就靠它从图片缓存里直接显示；缓存里没有的仍等环境签新地址。
- 首页失败对话的那行报错经过 `lib/threadErrorLine.ts`：网页和 JSON 变成一句话，正常句子不动。对话里仍显示原文。
- 远程图片加载失败会自动重试 3 次，再失败显示「重试」（`lib/useImageLoadRetry.ts`）。Android 全屏看图
  先用聊天里已缓存的文件（`lib/previewImageFile.ts`），点开立即出现，不等整组图片的地址。
- 聊天页只留正文、输入框和要用户马上处理的东西（审批、提问、断线、报错、排队消息），
  以及对话正在等的后台任务：它在正文末尾占一行，结束就消失。其余状态都进「状态」面板（`ThreadStatusSheet`，
  点标题打开）：一直挂着跑的后台任务（如服务）、智能体、侧聊、浏览器、设备、目标、访客链接、
  对话开着的本地服务（可停止）、暂缓/归档、上下文和额度。标题旁的小圆点表示有东西在跑，橙色表示在等用户。上游新加的状态条照此收进去。
- 侧聊在状态面板里逐条列出，点一条就进那条。新的在前，等用户处理的排最前；超过 4 条时只列 3 条，其余收成
  一行，点了就地展开（`side-chat-list.ts`）。侧聊页只显示自己的消息，不重复主对话的正文
  （`side-chat-rows.ts`）。
- 上游的应用商店更新提示、评分弹窗和「评价 T3 Code」在 fork 里关掉（`isForkSelfUpdateAvailable()`）：它们指向官方版。
- 返回键会销毁页面，而后台保活让进程留着，RN 只从活着的页面得知系统深浅色变化。`lib/followSystemThemeAfterRestart.ts`
  在每次回到前台时重读一次。
