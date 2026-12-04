# UniStudio

UniStudio 是 UniBlenderScene 的本地场景工作台。画布从一张任务卡开始，输入资产、Agent、生产阶段和交付产物从左往右逐步展开。

## 启动

安装 Node.js 22+，在 UniStudio 目录运行以下命令。

```sh
npm ci
npm start
```

打开 [本地工作台](http://127.0.0.1:4370/)。「查看示例」可以体验资产分支、白模审阅和后续阶段。示例使用浏览器内的演示场景。

### 运行真实场景

将 [UniBlenderScene](https://github.com/creativedswork/UniBlenderScene) 克隆到同级的 `CodexBlenderPlugin`。目录名不同时，在启动 Studio 前设置 `UNIBLENDER_ROOT`。

```text
BlenderSpace/
  CodexBlenderPlugin/
  UniStudio/
```

在 CodexBlenderPlugin 中运行 `npm ci` 和 `npm run build`，并按插件说明安装 Blender。运行 `codex login status` 检查登录状态，首次连接 ChatGPT 时运行 `codex login`。在 Studio 点击「启动 Agent」后，UniStudio 连接本机的 Codex ACP 进程，并通过插件启动专用 Blender 进程。

支持拖入或选择最多四个文件，每个文件不超过 32 MB。参考图支持 PNG、JPG 和 WebP。3D 资产使用 GLB。滚动缩放，按住 Shift 滚动可横向平移，也可以拖动画布空白处。

| 环境变量 | 默认值 |
| --- | --- |
| `UNIBLENDER_ROOT` | 同级的 `CodexBlenderPlugin` |
| `STUDIO_PORT` | `4370` |
| `STUDIO_MCP_PORT` | `4412` |
| `STUDIO_BLENDER_PORT` | `9977` |
| `STUDIO_CODEX_ACP` | 通过 npm 启动 `@agentclientprotocol/codex-acp@2.13.0` |

## 数据与审阅

UniStudio 通过 ACP 管理 Agent 会话，从 UniBlenderScene 的场景快照读取阶段、预览和审阅状态。用户确认与画布所示的场景修订和迭代绑定。上传、场景运行数据和历史阶段预览存放在 `.canova/runs/studio/`。场景创建后，Studio 会保存画布和场景的关联。服务重启后，刷新页面可以恢复上次的画布和交付状态。

交付卡显示「待导出」或「导出未完成」时，点击「继续导出」可从已审阅的版本重新生成 GLB。操作直接调用场景服务，适用于恢复后没有活动 Agent 会话的项目。

阶段卡显示「已用 / 上限」，Agent 卡的「查看各阶段轮数」包括已规划的后续阶段。普通修改使用阶段剩余轮数。轮数用完时，可追加 1–8 轮。限定范围的结构修订在用户确认对象和轮数后开始，使用独立的修订计数。

在 UniStudio 目录下运行 `npm run check` 可检查前端和后端 JavaScript 语法。

保持本地工作台运行后，在 UniStudio 目录运行 `npm test` 可复跑画布交互测试。测试使用 CodexBlenderPlugin 的 Playwright 和已安装的 Chromium，截图保存在 `.canova/qa/`。
