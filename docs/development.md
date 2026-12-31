# DocuPress 客户端开发指南

日常开发在 `dev` 分支进行。未经用户明确确认，不向 `main` 发起 PR、合并或推送。

桌面版使用 Tauri 2 和 Rust 管理原生窗口及文件访问。界面使用 Vue 3、TypeScript、Pinia 和 Vue Router。CodeMirror 6 负责文本输入、光标与选区、快捷键、撤销和原位显示。Markdown 解析与渲染统一由 `markdown-it-docu-press/editor` 提供。

正文在 Web Worker 中解析，每次从同一棵 Token 树生成基础语法范围、大纲、表格位置和公式、图片、容器等内容的 HTML。写作与源码模式共用这些范围，移动光标只改变标记的显示状态。侧栏摘要、图片引用查询和编辑命令也使用引擎接口，插件及语法选项在 `src/app/markdownOptions.ts` 中统一配置。

## 运行开发版

安装 Node.js 24、pnpm 和稳定版 Rust（1.97 或更高版本）。Windows 需要 Microsoft C++ Build Tools、Windows SDK 和 WebView2。其他平台请按 [Tauri 环境要求](https://v2.tauri.app/start/prerequisites/) 准备开发环境。

客户端从 npm 安装 `markdown-it-docu-press`，具体版本由 `pnpm-lock.yaml` 锁定。进入客户端根目录后运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm dev` 自动启动 Vite，编译 Rust 并打开桌面窗口。开发服务器只监听本机的 `127.0.0.1:1420`，请保持该端口空闲。右键单击主窗口左上角的图标，选择“检查”可打开开发者工具。直接用浏览器打开 Vite 服务无法使用桌面接口。

## 在正文中写作

用 `Ctrl+O` 打开 [示例文档](../examples/preview.md)。光标进入标题、粗体或链接时会显示对应的 Markdown 标记，移开后自动收起。点击任务框可切换完成状态。保存时写入 Markdown 原文。

普通表格支持直接编辑单元格。`Tab` 和 `Shift+Tab` 在单元格间移动，在最后一格按 `Tab` 新增一行。要改列数或对齐方式，可以切到源码模式。列数不齐时，编辑器会显示原文，方便修复。

写作模式下，将鼠标移到代码块上，点击右上角的复制按钮即可复制整段代码，保留缩进和换行，省略 Markdown 围栏。复制成功后，按钮原位显示对勾，两秒后恢复。再次复制会重新计时。自定义容器中的代码块也支持复制。

点击公式、图片或 DocuPress 容器时，编辑器在源码下方实时显示结果。光标移开后，正文中只保留排版结果。编辑 `details` 容器时，预览会自动展开。渲染关闭了原始 HTML。

- 在独立行输入 `$$` 或 `::: tip 标题` 后按回车，编辑器会补上结束标记，把光标放在中间。容器还支持 `info`、`warning`、`danger`、`details`。
- 按 `Ctrl+Shift+M` 插入公式块，也可以在「格式」菜单中插入行内公式。选中文本后执行命令会保留所选内容。
- 按 `Ctrl+Shift+I` 插入图片后可直接粘贴地址。选中的文字会成为替代文本，编辑时显示在图片下方。

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl+/` | 切换写作与源码，保留光标、选区和撤销记录 |
| `Ctrl+Shift+L` | 显示或隐藏文件列表和大纲侧栏 |
| `F8`、`F9` | 切换专注模式、打字机模式 |
| `Ctrl+1` 至 `Ctrl+6`、`Ctrl+0` | 设置标题级别、恢复正文 |
| `Ctrl+B`、`Ctrl+I`、`Ctrl+K` | 加粗、斜体、插入链接 |
| `Ctrl+T`、`Ctrl+Shift+K`、`Ctrl+Shift+I` | 插入表格、代码块、图片 |

## 导出

在「文件 → 导出」中选择 PDF、HTML、Word (.docx) 或 PNG 长图。可以悬停、点击，或用方向键展开子菜单，按 Enter 选择格式。保存框默认使用笔记名和设置中的存储目录。导出完成后点击「显示文件」即可定位。导出使用当前编辑内容，未保存的修改也会包含在内，原笔记及其保存状态保持不变。

- HTML 内嵌主题、代码高亮、公式字体和图片，可以离线打开。Word 使用可编辑的段落、表格和公式，阅读器可能根据字体重新分页。
- PDF 和 Word 默认使用 A4 纵向纸，四边各留 18 毫米。在两个段落之间单独写一行 `<!-- pagebreak -->`，上下各留一行空白，即可另起一页。PNG 按写作宽度生成两倍分辨率的连续长图。
- 相对图片按原笔记或草稿的资源目录解析。网络图片需要允许跨域读取。无法读取的图片会中止导出并提示原因。
- 客户端按需加载 `markdown-it-docu-press/export`。HTML 和 Word 直接在 WebView 内生成。PDF 和 PNG 在 Windows 上使用 WebView2，在 macOS 和 Linux 上使用本机安装的 Chrome、Chromium 或 Edge。浏览器安装在非标准位置时，可将 `DOCUPRESS_CHROMIUM` 设为浏览器可执行文件的绝对路径后重启客户端。

## 图片粘贴与拖放

用 `Ctrl+V` 粘贴剪贴板中的截图或图片文件，也可以把一张或多张图片拖到正文中的目标位置。客户端把图片写入当前文档同级的 `assets` 文件夹，生成类似 `![示意图](assets/image-….png)` 的相对链接。PNG、JPEG、GIF、WebP、AVIF 保留原格式，SVG 和 BMP 转为 PNG。普通文本和网址按文本粘贴。

未命名草稿使用默认目录下的 `assets`。首次保存到其他目录或跨目录另存为时，客户端同时复制正文引用的导入图片，保留原文件。每批图片可以一次撤销，撤销只移除正文里的链接。手动添加的外部相对路径图片若无法预览，请在客户端打开所在文件夹来授权访问。

## 文件操作

- 在“文件”菜单中选择 Markdown 文件或文件夹。目录列表显示子目录和扩展名为 `.md`、`.markdown` 的文件，跳过符号链接。
- 使用 `Ctrl+N` 新建空白草稿，`Ctrl+S` 保存，`Ctrl+Shift+S` 另存为。新笔记的默认位置是系统“文档”下的 `docupress`。可以在设置中选择其他目录或恢复默认。已有文档直接保存到原位置。
- 切换文档或关闭窗口时，如果修改尚未保存，客户端会提示确认。开发期间修改 Rust 代码可能触发进程重启，请先保存正在编辑的文档。
- 默认目录之外，文件访问范围由系统对话框授权。导入图片时，客户端校验文档授权和资源路径，只为生成的图片补充读取权限。重新启动后会尝试恢复上次打开的文件或目录。
- 右键文件可在系统文件管理器中查看，或确认后移入回收站。

## 检查与构建

```sh
pnpm lint
pnpm test
pnpm build:web
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
pnpm build
```

`pnpm test` 验证编辑命令、原位排版、表格编辑、渲染和模式切换，并使用模拟的 Tauri 接口验证文件操作。`pnpm build:web` 执行类型检查并构建主窗口和设置页。`pnpm build` 构建桌面应用及安装包，可使用 `pnpm build --no-bundle` 只生成可执行文件。

### Windows 安装向导

Windows 的手动安装包使用 `src-tauri/windows-setup` 下的 WPF 界面。构建机需要 .NET Framework 4.8 和 64 位 C# 编译器。运行 `pnpm build --bundles nsis` 后，脚本将 Tauri 的 NSIS 安装程序嵌入同一个 EXE，保留原有卸载与 WebView2 检查。签名更新包单独构建，不经过这层封装。

在 Windows 上运行 `node scripts/windows-setup.mjs --preview` 可以校验路径与静默安装参数，并在 `artifacts/setup/` 生成界面预览，不会安装应用。首次安装可选空目录或新目录，覆盖更新沿用原安装目录。

## GitHub Actions 无签名安装包

推送到 `main` 或在 Actions 手动运行 `Desktop packages (unsigned)` 会分别构建 Windows x64 / ARM64 的 NSIS 安装包、macOS Apple Silicon / Intel 的 DMG，以及 Linux x64 / ARM64 的 DEB 和 AppImage。每个任务都会验证应用架构和安装包格式，成功后在运行页的 Artifacts 区域上传对应压缩包，内附 `SHA256SUMS`。

这些安装包供手动安装，未使用发布证书签名或公证。六个构建任务全部成功后，`Publish to Cloudflare R2` 才能发布。推送到 `main` 时自动发布。在 `dev` 上需手动运行工作流并勾选 `publish` 才会发布，日常开发推送不会更新 R2。

### 一次性配置 R2

1. 在 [R2 概述](https://dash.cloudflare.com/?to=/:account/r2/overview) 的「API 令牌 → 管理」中创建 [R2 令牌](https://developers.cloudflare.com/r2/api/tokens/)，权限选「对象读和写」，仅授权绑定了 `docupress.chenjiabao.cn` 的存储桶。保存创建后显示的 S3 Access Key ID 和 Secret Access Key。
2. 在 [仓库 Actions Secrets](https://github.com/mojiexuan/docu-press-client/settings/secrets/actions) 中添加以下四个 Repository secrets。只有发布任务最后一步使用它们。不要把密钥提交到 Git。

| 名称 | 值 |
| --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare 账户 ID，32 位十六进制字符 |
| `R2_BUCKET` | 绑定下载域名的存储桶名 |
| `R2_ACCESS_KEY_ID` | R2 令牌的 Access Key ID |
| `R2_SECRET_ACCESS_KEY` | R2 令牌的 Secret Access Key |

3. 确认存储桶根目录已有可访问的 [latest.json](https://docupress.chenjiabao.cn/latest.json)。新桶可用 `{"version":"1.0.0","code":100,"platforms":{}}` 初始化，现有桶不要重复初始化。不要对该路径设置强制缓存。无需 Worker。
4. 需要从开发分支发布时，在 [Actions](https://github.com/mojiexuan/docu-press-client/actions/workflows/desktop.yml) 选择 `dev` 手动运行，并勾选 `publish`。若仅发布步骤因配置或网络失败，修正后选择 **Re-run failed jobs** 复用已有构件。发布成功后可在运行摘要找到全部下载链接和校验文件。

### 版本和发布顺序

- 从 `103` 开始，构建号的个位是补丁号，十位是次版本号，其余各位是主版本号。例如 `103` 对应 `1.0.3`，`109` 后是 `110` 对应的 `1.1.0`。已发布的 `102` 沿用当时的展示版本 `1.0.0`。
- R2 发布并校验成功后，工作流再读取线上清单，核对版本、构建号、提交和八个下载地址。它只向 `dev` 提交 README 中两条 `docupress-downloads` 标记间的变化，不会推送到 `main`。本地运行 `node scripts/readme-downloads.mjs` 可按当前线上清单刷新下载表。
- 工作流用 `100 + GITHUB_RUN_NUMBER - 1` 生成构建号，第 4 次运行生成 `103`。重试同一次运行时版本保持不变。CI 在临时副本中同步 `package.json`、`Cargo.toml` 和 `Cargo.lock`，所有平台、安装包和 R2 清单共用同一版本。若重建工作流导致序号重置，调整 `scripts/release-version.mjs` 的 `firstDesktopCode`，使下次构建号高于线上。
- 每个版本在桶根目录下使用独立的构建号目录，例如 `102/docupress-win-x64.exe` 和 `102/docupress-mac-arm64.dmg`。发布前先核对八个安装包的 SHA256。上传后通过公开域名下载并校验所有安装包和同目录的 `SHA256SUMS`，最后用原 ETag 条件更新根目录的 `latest.json`。旧版本、同号不同内容或已启用签名的通道会中止发布。若最后的公开清单回读失败，先检查 R2 清单是否已切换及域名缓存。
- 无签名清单使用 `distribution: "manual"`，下载链接在 `downloads` 中。`platforms` 保持为空。新客户端检测到更高的构建号后，点击「下载安装包」会用浏览器下载本机适用的文件，需手动安装。最初的构建 100 尚不能识别该清单，首次需从发布摘要或 Actions 构件手动安装新版。

## 桌面端更新

主窗口在启动后检查更新，用户可以在「设置 → 关于」关闭自动检查，或手动检查。两种方式都读取 [R2 更新清单](https://docupress.chenjiabao.cn/latest.json)。桌面端只在远端 `code` 大于本地 `code` 时判断为新构建，跳过操作也只针对该构建。缺少构建号或格式错误时，手动检查会提示错误，自动检查保持静默。

### 切换到签名安装

切换前先停用无签名自动发布，并在 `package.json` 设置高于线上值的 `code` 和对应的 `version`，同步 `Cargo.toml` 和 `Cargo.lock` 的应用版本。所有平台共用同一版本。展示版本 `1.0.3` 和构建号 103 对应的完整签名版本为 `1.0.3+103`。在 `src-tauri/tauri.conf.json` 配置 `plugins.updater.pubkey`，构建环境设置 Tauri 签名私钥和密码。私钥只保存在受信任的构建环境中。

1. 在各平台执行 `pnpm run build:update` 生成签名更新包。
2. 将各平台更新包和同名 `.sig` 放入 `artifacts/<平台键>/`，例如 `artifacts/windows-x86_64/`。每个子目录放一组文件。
3. 执行 `pnpm run update:manifest --input ./artifacts`。可追加 `--notes ./CHANGELOG.md` 提供公开更新说明。
4. 按生成的下载地址先上传更新包至 R2 的 `releases/<code>/<平台键>/<文件名>`，核对下载后再用 `artifacts/latest.json` 覆盖桶根目录的 `latest.json`。签名已经写入清单。

运行 `cargo test --manifest-path src-tauri/Cargo.toml live_release_check -- --ignored --nocapture` 可读取正式清单并检查判定结果，不下载或安装更新包。

## 依赖维护

提交 `pnpm-lock.yaml` 和 `src-tauri/Cargo.lock` 以复现开发环境。当前使用 TypeScript 6.0.3，原因是 typescript-eslint 8.77.0 要求 TypeScript 低于 6.1，vue-tsc 也依赖 TypeScript 6 的编译器接口。升级时可通过 `pnpm outdated` 和 `cargo update --dry-run --manifest-path src-tauri/Cargo.toml` 核对兼容版本。
