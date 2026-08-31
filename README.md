# 流沙画台 · Digital Sand Table

一个使用 Next.js、React、TypeScript 和 Canvas 2D 构建的数字沙画互动网页。它把屏幕变成一块暖黄色背光沙画台，支持鼠标、触摸屏和触控笔操作。

An interactive digital sand-painting table built with Next.js, React, TypeScript, and Canvas 2D. The screen becomes a warm backlit sand table that responds to mouse, touch, and pen input.

## 项目预览 · Overview

流沙画台以复古木框、暖黄色背光和宋体标题营造安静的工作台氛围。用户移动得越快，留下的沙粒越轻薄、稀疏；在同一位置停留，沙粒会持续堆积并逐渐变成深棕色重色块。

The interface uses a restrained vintage workbench aesthetic: a dark wood frame, warm yellow backlight, and a serif Chinese title. Fast gestures create light, sparse grains; holding still lets the sand build into denser, darker brown marks.

## 功能 · Features

- **落沙 / Sand** — 快速划过生成轻薄散砂，慢速移动和停留会增加密度与颜色深度。
- **塑形 / Shape** — 用颗粒化沟槽和两侧沙脊整理现有沙层。
- **透光 / Light** — 离散地扫去沙粒，让暖黄色背光重新透出。
- **暂停 / Pause** — 暂停绘制和停留堆积，保留当前画面；恢复后从新的触点继续。
- **撤回 / Undo** — 按笔触记录历史，清空操作同样可以撤回。
- **清空 / Clear** — 清空当前画面，并保留可撤回状态。
- **保存 / Save** — 导出包含背光与沙层的 PNG 图片。
- **笔触大小 / Brush size** — 可调节 8–120px，默认 36px；桌面端垂直显示，小屏自动切换为横向滑块。
- **多输入方式 / Multi-input** — 使用 Pointer Events 统一处理鼠标、触摸和触控笔，并读取触控笔压力。
- **可访问性 / Accessibility** — 原生按钮、可见焦点、键盘操作、状态播报、`prefers-reduced-motion` 支持和响应式触控目标。

## 快捷键 · Keyboard shortcuts

| 快捷键 / Shortcut | 操作 / Action |
| --- | --- |
| `A` | 落沙 / Sand |
| `S` | 塑形 / Shape |
| `D` | 透光 / Light |
| `F` | 暂停或继续 / Pause or resume |
| `Ctrl/Cmd + Z` | 撤回 / Undo |
| `Ctrl/Cmd + X` | 清空 / Clear |
| `Ctrl/Cmd + S` | 保存 PNG / Save PNG |

画布获得键盘焦点后，还可以使用方向键移动笔触位置，按空格或回车落沙。

Once the canvas has focus, the arrow keys move the brush cursor and `Space` or `Enter` applies a keyboard stroke.

## 技术实现 · Technical implementation

- **Next.js App Router**：页面入口位于 `app/`，交互式沙画台作为 Client Component 运行。
- **Canvas 2D**：背光、纸面纹理和沙层都使用 Canvas/CSS 绘制，不依赖外部图片资源或模糊喷枪滤镜。
- **确定性颗粒**：每个采样点带有固定种子，使用清晰的椭圆颗粒、随机杂质和边缘散落粒子，重绘时不会闪烁。
- **速度与停留**：Pointer Events 根据 CSS 像素速度、停留时长和触控笔压力计算颗粒数量、尺寸、散布范围与深浅。
- **输入捕获**：支持 `setPointerCapture`、合并指针事件、`pointercancel` 和 `lostpointercapture`，避免离开画布后留下失控笔触。
- **历史重放**：单次手势作为一个历史命令，画布尺寸变化后按照归一化坐标重放，保持图案比例。
- **响应式布局**：桌面端使用右侧笔触面板，小屏端将其变为画布下方的横向控制栏。

## 本地运行 · Getting started

要求 Node.js `>=20.9`。

Requires Node.js `>=20.9`.

```bash
npm install
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)。

Open [http://localhost:3000](http://localhost:3000) in a modern browser.

## 可用命令 · Scripts

```bash
npm run dev       # 启动开发服务器 / Start the dev server
npm run lint      # ESLint 检查 / Run ESLint
npm run typecheck # TypeScript 检查 / Run tsc --noEmit
npm run build     # 生产构建 / Create a production build
npm run start     # 启动生产服务 / Start the production server
```

## 目录结构 · Structure

```text
app/
  globals.css       # 复古木框、背光台和响应式样式 / Visual system and responsive CSS
  layout.tsx        # 页面元数据与 viewport / Metadata and viewport
  page.tsx          # 页面入口 / Route entry
components/
  SandStudio.tsx    # 工具栏、Canvas 交互和快捷键 / UI and interaction layer
lib/
  sand-engine.ts    # 沙粒绘制、背光和命令重放 / Grain renderer and command replay
```

## 远程仓库 · Repository

[github.com/Robotwizardt/sandpainting](https://github.com/Robotwizardt/sandpainting)

