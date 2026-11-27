# dsh-launch-workspace

一个 DeepSeek Harness（DSH）bundle，给 `web` profile 用：**把你运行 `dsh web` 的目录注册成
Workspace，并在页面加载时直接打开它**，这样每次在终端里启动都进入自己的项目，而不是上次选中的
工作区。

An English summary: this bundle registers the directory the `dsh web` Host was launched
from as a Workspace and opens that Workspace when the page loads. See
[What it does](#它做了什么) for behavior and [在其他机器上安装](#在其他机器上安装) for installing
it from a Git repository.

## 它做了什么

- **Host 半**（`index.js`）：启动时用 `ctx.workspaceRegistry.create()` 注册 `process.cwd()`。
  注册是幂等的——已注册的规范路径直接复用，不会重复建行、不会改你起的名字——所以同一个目录
  反复启动不会产生重复项。文件系统根目录会被跳过；Desktop 载体（其 Host 的工作目录是应用安装
  目录，且会设置 `DSH_PRIMARY_RUNTIME`）上整块逻辑不生效。注册结果（规范路径 + Workspace id）
  通过 `webserver/index-inject` 的 `global` 行发布到每个渲染的页面
  （`globalThis.__DSH_LAUNCH_WORKSPACE__`），在页面脚本执行前就位。
- **Client 半**（`client.js`）：读取该值，等 Workspace / Session 两个 store ready，并**等页面
  自己恢复完会话**（某个会话出现 `retainedBy.mainView > 0`）后再决定，因此不会和原生的恢复
  逻辑抢导航：
  - 恢复出的会话已属于该工作区 → 保留它（在同一项目里重开，接着上次对话）；
  - 属于别的工作区 → 用 `ctx.uiWorkspace.openWorkspace()` 打开启动目录的工作区（复用其空白
    会话，没有就新建）；
  - 5 秒内始终没有恢复结果 → 兜底打开。

它不增加任何模型请求、工具、会话事件或提示词文本。

## 在其他机器上安装

前提：那台机器上装了 DSH（本插件在 DSH `0.2.2-rc.5` 上验证过）、有 `git`、并能访问你放仓库的
主机（GitHub 等）。

### 1. 把本目录推成一个 Git 仓库（只做一次）

本目录就是包根，仓库根＝包根，所以安装地址里**不需要** `path:` 子目录。

```sh
cd .dsh-plugins/launch-workspace
git init
git add -A
git commit -m "dsh-launch-workspace 1.0.0"
git branch -M main
git remote add origin https://github.com/<你的账号>/dsh-launch-workspace.git
git push -u origin main
```

### 2. 在另一台机器上安装（选一种）

**A. 用页面（推荐，会自动启用 bundle）**

1. 打开那个 Host 的 Web UI → **Plugins**。
2. **Add plugin**，在地址里填 Git 规格，例如
   `github:<你的账号>/dsh-launch-workspace`
   （或完整 URL `https://github.com/<你的账号>/dsh-launch-workspace.git`）。
3. 安装完成后确认 bundle 已启用；刷新页面，并确认以后每次 `dsh web` 都落在启动目录的工作区。

页面安装会同时写 `profile` 的依赖和 bundle 选择列表，两者都到位。

**B. 用命令行**

```sh
dsh plugin --profile web add "github:<你的账号>/dsh-launch-workspace"
```

这一步只装依赖。还要让 bundle 进入组合层：编辑
`~/.dsh/profiles/web/package.json`，把 `"dsh-launch-workspace"` 加到
`dsh.profile.bundles` 数组末尾（或用页面 Plugins 里打开该 bundle），然后重启 `dsh web`。

**C. 从本地目录安装（同一台机器、或把目录拷过去）**

页面 **Add plugin** 直接给目录绝对路径，或
`dsh plugin --profile web add "file:D:/path/to/launch-workspace"`，再按 B 的第二步启用。
`file:`/目录方式装出来的通常是链接，**别移动或删除那个目录**。

### 3. 装完之后

- 只装在 `web` profile 上；它是 Web 客户端（`dsh.client.platform: "web"`），并提供 Host 行，
  需要 `webServer` 与 `workspaceRegistry`。
- 当前已打开的页面是安装前渲染的，拿不到注入值，插件会静默跳过；**刷新一次**页面，或下次
  `dsh web` 启动后生效。

## 更新

Git 安装的包不会自动更新（`listBundles` 不认为 Git 仓库有版本列表可查）。

- 升级方式：在 **Plugins** 里移除该 bundle，再按第 2 步用新规格安装一次。
- 若想用页面上的 **Update**：安装规格和更新规格都必须固定在**完整 40 位 commit** 上
  （例如 `github:<账号>/dsh-launch-workspace#<完整commit>`）；用分支（如 `#main`）安装的副本
  不会被识别为可更新的 Git bundle。
- 公开仓库用 https（`github:<账号>/<仓库>`）；私有仓库要那台机器的 git 能通过凭证助手或 SSH
  访问，否则 `pnpm` 拉取会失败。

## 版本兼容

本包没有写 `engines.dsh`，也没有 DSH 包 `peerDependencies`，因为它在运行时只 import
`node:path`，其余能力都通过 `inject` 从宿主取得；所以 DSH 侧不做版本闸门。插件在 DSH
`0.2.2-rc.5` 上验证过；如果别的机器版本更老、缺少 `webserver/index-inject` 的 `global` 行或
`ctx.workspaceRegistry`，插件会保持 inactive 或静默跳过，不会报错。


## 关闭与卸载

- 想临时恢复默认行为：在 **Plugins** 里关闭该 bundle（或对 `launch-workspace` 行写
  `disabled: true`），页面就回到「恢复上次会话」。
- 移除 bundle **不会**删掉它注册过的工作区；那些请在侧边栏里自行删除。
- 改名/删除侧边栏里的工作区不影响本插件：下次启动会按同一目录重新注册（标题回到目录名）。

## 已知限制

- 只在 Web UI 存在 GUI 行为；`tui` / `headless` profile 没有页面，装了也不会有「打开工作区」
  这一步（它们的 Host 行仍会注册启动目录，但不会自动开新会话）。
- 关闭后不会自动「打开上次启动目录」；它恢复的是 DSH 自己的上次会话。
- 5 秒兜底是启发式：极慢的机器上恢复超过 5 秒时，可能先被打开一次启动目录的工作区。

## 文件

| 文件 | 作用 |
| --- | --- |
| `index.js` | Host 半：注册启动目录并把结果发布到页面 |
| `client.js` | Client 半：页面恢复会话后打开该 Workspace |
| `cordis.patch.yml` | 往 profile 的 Loader 树里插入这一行 |
| `locale/en.json`、`locale/zh.json` | 插件管理页的标题与说明 |
| `icon.svg` | 插件管理页的图标 |
