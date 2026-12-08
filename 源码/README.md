# TyporaS

基于 Electron 和 TOAST UI Editor 独立实现的本地 Markdown 编辑器。原软件作为静态功能参考；本项目不加载原软件的编辑器代码和授权代码。应用图标使用用户提供的 PNG。

## 启动

推荐双击 `../安装包/TyporaS-0.2.5/TyporaS-Setup-0.2.5-x64.exe`，按中文安装向导选择位置并安装。安装后可通过桌面或开始菜单打开，也可在 Windows 应用列表卸载；卸载保留本机草稿。

免安装版仍可直接运行 `../安装包/TyporaS-0.2.5/win-unpacked/TyporaS.exe`，需保留该目录内的配套文件。

开发运行：双击 `启动TyporaS.cmd`，或执行：

```powershell
npm install
npm run build
npm start
```

编辑前端后需要重新执行 `npm run build`。`npm run dev` 仅用于浏览器预览；文件夹和原生 PDF 导出使用桌面版。

## 已实现

- 所见即所得 Markdown 编辑与源码模式，标题、列表、任务项、表格、代码块、引用、链接和图片。
- 本地文件打开、保存、另存为，文件夹 Markdown 文档列表（最多递归 3 层）。
- 可逐级折叠/展开的标题大纲与定位、查找和替换、字数统计、撤销重做。
- 多文档标签页、独立撤销记录、本机草稿与标签页恢复；关闭未保存标签时可保存、放弃或取消。已有路径文件停笔 1.5 秒自动保存，可在偏好设置关闭；未命名文档需首次手动保存。
- GitHub、Night、Newsprint 三种独立样式，字号和编辑宽度设置。
- 专注模式、打字机模式、侧栏切换。
- HTML 与 A4 PDF 导出，包含脚注、本地图片，以及 Mermaid、Graphviz 图形。图片可复制到文档同名 .assets 文件夹并保存相对路径，或嵌入 Markdown，单图上限 20 MB。
- Mermaid 流程图、时序图、类图、状态图、甘特图、饼图、思维导图、`xychart-beta`，以及 Graphviz DOT 关系图。源码仍是标准代码块。

快捷键：Ctrl+N 新建、Ctrl+O 打开、Ctrl+S 保存、Ctrl+Shift+S 另存为、Ctrl+/ 源码、Ctrl+F 查找、Ctrl+B 加粗、Ctrl+I 斜体、Ctrl+K 链接、F8 专注、F9 打字机。

## 当前范围

这是可运行的核心编辑器复刻，尚未达到 Typora 全功能一致。未实现 MathJax 公式、YAML 元数据专用编辑、图片上传服务、Pandoc/Word 导出、文件系统重命名/拖动、完整主题导入、全部偏好设置和原版逐项排版细节。Markdown 在可视化/源码切换时会被编辑器规范化，不能保证字节级原样保存。

## 验证

```powershell
npm test
npm run test:desktop
npm run package
npm run installer
```

单元测试覆盖字数、大纲、字面量替换和路径处理。桌面测试实际启动 Electron，验证可视化/源码编辑、大纲、查找替换、Markdown 保存与重开、未保存确认、HTML/PDF 导出、主题和 HTML 消毒。测试文件和截图在 `test-results/`。

开源依赖：Electron（MIT）、TOAST UI Editor（MIT）、DOMPurify（Apache-2.0 OR MPL-2.0）、Vite（MIT）。项目名称用于说明复刻目标，本项目不是 Typora 官方产品。
