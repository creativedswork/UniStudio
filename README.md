# UniStudio

UniStudio 是一个本地 Blender 场景工作台。输入场景描述，并按需添加参考图、视频或已有 GLB。Agent 会用 Blender 构建可编辑的 3D 场景。你可以在画布上确认视频参考视角、查看各阶段的预览和评估、根据评估迭代，再下载 `.blend` 和 GLB。

## Showcase

**高山木屋**。画布从一个输入节点开始，资产和 Agent 节点随后出现。几何对象并列展开，构图白模等待确认。确认后，材质、灯光、外观和交付节点沿画布向右展开。流动的连线指向正在执行的阶段。

![UniStudio 画布从输入节点逐步展开资产、几何、构图审阅和交付节点](docs/showcase/workflow.gif)

录屏来自 Studio 内置示例，展示工作流图的生成和交互。启动 Studio 后，可点击「查看示例」自己走一遍。 [打开本地示例](http://127.0.0.1:4370/?example=1)

## 环境准备

在运行 Studio 的电脑上准备这些环境。只体验内置示例时，准备 Node.js、npm 和浏览器即可。创建真实场景时，另外准备 Blender、UniBlenderScene 以及 Codex 或 Antigravity 登录。

| 环境 | 要求 |
| --- | --- |
| 系统与浏览器 | macOS 或 Linux。使用支持 WebGL 2 的浏览器查看交互式 3D 预览。本地 Blender 启动脚本使用 `lsof` 和 `ps`。 |
| Node.js | Node.js 22 或更新版本，带 npm。 [Node.js 下载](https://nodejs.org/en/download) |
| Blender | Blender 4.5 或更新版本。本地联调使用 Blender 5.1.1。Studio 默认在 macOS 使用标准应用安装路径，在 Linux 从 `PATH` 查找 `blender`。自定义安装位置时，设置 `BLENDER_BIN` 为 Blender 可执行文件的绝对路径。 [Blender 下载](https://www.blender.org/download/) |
| UniBlenderScene MCP | 在 UniBlenderScene 源码目录安装依赖并构建。点击「启动 Agent」时，Studio 会启动或复用本地 MCP 服务和专用 Blender 进程。下方固定的 v0.10.2 提交支持视频抽帧、热力图和回溯修订。 [UniBlenderScene 源码](https://github.com/creativedswork/UniBlenderScene/tree/3bdb401f4915cb16bfd23ce9085c12dc5039836a) |
| 视频抽帧 | 导入参考视频时，Blender 服务所在电脑的 `PATH` 需要包含 `ffmpeg` 和 `ffprobe`。 |
| Codex / ChatGPT | 选择 Codex 时通过 Codex ACP 运行。以 ChatGPT 登录为例，安装 Codex CLI 后运行 `codex login status`，需要登录时运行 `codex login` 并在浏览器完成授权。使用 ChatGPT 登录时使用该账号的 Codex 用量。Studio 默认通过 npm 启动 `codex-acp@2.13.0`。 [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) · [登录方式](https://learn.chatgpt.com/docs/auth) |
| Antigravity CLI | 选择 Antigravity 时通过 `agy acp` 运行。macOS / Linux 可运行 `curl -fsSL https://antigravity.google/cli/install.sh \| bash`（或 `brew install --cask antigravity-cli`）安装，再运行 `agy acp --login` 完成账号登录，即可在画布的「Agent」下拉框中选择 Antigravity，或通过 `STUDIO_AGENT=antigravity` 设为默认。 [Antigravity 文档](https://antigravity.google/docs) |
| 网络与磁盘 | 安装源码和依赖需要访问 GitHub 与 npm。为项目上传、Blender 渲染和 GLB 导出预留磁盘空间。 |

生成独立 3D 资产时，可以按场景需求另外配置资产服务。已有 GLB 可以直接上传。 [UniBlenderScene 资产工作流](https://github.com/creativedswork/UniBlenderScene/blob/3bdb401f4915cb16bfd23ce9085c12dc5039836a/skills/blender-scene/references/assets.md)

## 快速开始

**把下面这段发给能访问本机终端和浏览器的 Agent**，让它准备环境、启动项目并打开画布。

```text
请在我的电脑上启动 UniStudio，准备好真实场景所需的环境。

1. 检查 Node.js、npm、Blender、Git，以及 Codex CLI 或 Antigravity CLI（`agy`）。
   按照 README 的环境要求准备缺少的依赖：使用 Codex 时运行 `codex login status`
   （未登录则运行 `codex login`）；使用 Antigravity 时确认 `agy --version`
   （未安装则运行 `curl -fsSL https://antigravity.google/cli/install.sh | bash`），
   需要登录时运行 `agy acp --login`。
2. 复用已有的 UniStudio 工作目录，或按 README「手动启动」克隆两个项目。
   将 UniBlenderScene 固定到文档给出的提交。已有依赖目录含本地修改时，
   在单独目录准备依赖，并用 UNIBLENDER_ROOT 指向它。安装依赖并构建 UniBlenderScene。
3. 在 UniStudio 目录启动 npm start，保持进程运行。访问
   http://127.0.0.1:4370/ 并确认 HTTP 200，再用本机浏览器打开画布。
4. 告诉我打开了哪个地址、还需要我完成哪些步骤，然后等我提交场景任务。
```

<details>
<summary>手动启动</summary>

在一个准备存放两个项目的目录中运行以下命令。UniBlenderScene 固定到 v0.10.2 的提交 `3bdb401`。

```sh
git clone https://github.com/creativedswork/UniStudio.git
git clone https://github.com/creativedswork/UniBlenderScene.git CodexBlenderPlugin
git -C CodexBlenderPlugin checkout --detach 3bdb401f4915cb16bfd23ce9085c12dc5039836a
(cd CodexBlenderPlugin && npm ci && npm run build)
cd UniStudio
npm ci
```

准备至少一个本地 Agent：

- **Codex**：运行 `codex login status`，若未登录则运行 `codex login` 并完成浏览器授权。
- **Antigravity**：如未安装 `agy`，先运行 `curl -fsSL https://antigravity.google/cli/install.sh | bash`（macOS 也可用 `brew install --cask antigravity-cli`），再运行 `agy acp --login` 完成授权。

然后在 UniStudio 目录运行 `npm start`（如需默认选中 Antigravity，可运行 `STUDIO_AGENT=antigravity npm start`），打开 [UniStudio 本地画布](http://127.0.0.1:4370/)。

如果已克隆 UniBlenderScene 到其他位置，在启动前设置 `UNIBLENDER_ROOT` 指向它。只体验示例时，从已有的 UniStudio 源码目录运行 `npm ci` 和 `npm start`。

</details>

### 创建第一个场景

1. **添加素材。** 在「创建场景」节点描述场景，可拖入最多 4 个文件，每个最大 32 MB。支持 PNG、JPG、WebP、GLB、MP4、MOV、WebM 和 MKV。图片和选用的视频帧合计最多 6 张参考图。
2. **确认视频视角。** 添加视频后，「视频参考视角」节点会按文件分组显示自动提取的画面。选用需要的帧并指定主视角。需要其他画面时，在「时间点（秒）」输入时间并点击「按时间点重取」。也可以填写「视角调整要求」。点击「确认参考视角」后，再启动 Agent。
3. **审阅场景。** 点击「启动 Agent」，在画布上查看阶段进度和几何对象。点击阶段或 3D 资产卡片可展开详情，点击图片可看大图。构图停在「等待你确认」时，可以确认或要求修改。点击预览右上角的角标打开 3D，拖动旋转、滚轮缩放，或按 WASD 移动视角。
4. **按评估继续迭代。** 打开「阶段评估」查看检查结果。热力图上方会标明参考图、渲染图、差异热力图的顺序和各颜色的含义。阶段确认区有「按评估反馈修改」时，Agent 会根据本轮的检查结果继续，完成后再次等待审阅。需要追加轮数或授权限定范围修订时，按界面确认轮数和范围。
5. **查看交付。** 打开「最终交付」节点查看渲染并下载 `.blend` 和 GLB。3D 窗口通过 UniBlenderScene 预览对应版本，默认使用 Three.js。当前交付版已有 ThreeRT 实时预览时，可手动切换。导出中断时，在详情里选择「继续导出」，从已审阅的版本重试。

授权回溯修订后，画布会从目标阶段分出新一轮，上一轮折叠成摘要卡。点击摘要卡或轮次标题可以展开或收起旧流程，也可以从修订节点查看回溯依据和修正前的版本。如果 Agent 在已授权的修订中暂停，点击「继续本次修订」即可在剩余轮数内继续。需要你回答时，阶段详情会显示「Agent 的问题」。

滚动缩放画布，拖动空白处或按住 Shift 滚动可横向平移。阶段卡显示已用轮数和上限，Agent 卡可展开查看各阶段轮数。Studio 将上传、场景运行数据和预览保存在 `.canova/runs/studio/`，重启后可恢复上次的画布与交付状态。

<details>
<summary>本地配置和验证</summary>

| 环境变量 | 默认值或用途 |
| --- | --- |
| `UNIBLENDER_ROOT` | 同级的 `CodexBlenderPlugin`，可指定 UniBlenderScene 源码路径 |
| `STUDIO_PORT` | Studio 网页端口 `4370` |
| `STUDIO_MCP_PORT` | UniBlenderScene MCP 端口 `4412` |
| `STUDIO_BLENDER_PORT` | 专用 Blender 进程端口 `9977` |
| `STUDIO_AGENT` | 默认 Agent，可选 `codex`（默认）或 `antigravity` |
| `STUDIO_CODEX_ACP` | 可指定本地 `codex-acp` 可执行文件 |
| `STUDIO_ANTIGRAVITY_ACP` | 可指定本地 `agy` 可执行文件（默认使用 `PATH` 中的 `agy`，以 `acp --dangerously-skip-permissions --add-dir <UNIBLENDER_ROOT>` 启动） |
| `STUDIO_ANTIGRAVITY_ACP_ARGS` | 传递给 `agy acp` 的附加参数（空格分隔） |

在 UniStudio 目录运行 `npm run check` 检查 JavaScript 语法。Studio 运行时可执行 `npm test` 复跑画布交互测试。测试使用 UniBlenderScene 源码中的 Playwright 和本机已安装的 Chromium。

</details>

## 与 UniBlenderScene 的关系

**UniStudio 负责画布和交互，UniBlenderScene 负责 Blender 场景工作流。** Studio 通过 ACP（Agent Client Protocol）连接 Codex 或 Antigravity（`agy acp`）。Agent 根据场景描述规划任务，再通过 MCP 调用 UniBlenderScene 的场景工具。

| 项目 | 职责 |
| --- | --- |
| UniStudio | 接收输入和资产，显示工作流、版本和缩略图，提供构图确认、轮数授权、预览、导出恢复和文件下载。 |
| UniBlenderScene | 提供场景制作技能和 MCP 工具，管理专用 Blender 进程、阶段状态、审阅检查点、渲染和导出。 |

画布上的阶段、轮数和交付状态来自 UniBlenderScene 保存的场景状态。UniBlenderScene 也提供面向其他 Agent 客户端的插件入口。 [UniBlenderScene 项目](https://github.com/creativedswork/UniBlenderScene)
