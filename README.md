# <img src="icons/icon32.png" alt="Pan icon" width="24" height="24" align="absmiddle" /> Pan

A minimalist Chromium / Dia browser extension that turns any web page into a PDF-reader-style hand-panning canvas via a single right-click context menu item.

一款极简的 Chromium / Dia 浏览器插件：通过系统右键菜单一键切换类似 PDF 阅读器的手型拖动手势（Pan 模式）。

## Table of Contents / 目录

| English | 中文 |
| --- | --- |
| [Overview](#overview) | [简介](#简介) |
| [Context Menu](#context-menu) | [右键菜单](#右键菜单) |
| [Features](#features) | [功能特性](#功能特性) |
| [Restrictions in Pan Mode](#restrictions-in-pan-mode) | [Pan 模式下的功能限制](#pan-模式下的功能限制) |
| [Installation (Side-Load)](#installation) | [安装方法（Side-Load 本地加载）](#安装方法) |
| [Usage](#usage) | [使用方式](#使用方式) |
| [Project Structure](#project-structure) | [项目结构](#项目结构) |

---

## English

### Overview

**Pan** adds a single top-level entry (`Pan`) with a hand icon to your browser's native right-click context menu. When enabled, you can press and hold the left mouse button to drag and pan pages smoothly in every direction—just like the Hand Tool in a PDF reader—across all open tabs globally.

Compatible with **Dia**, **Google Chrome**, **Arc**, **Brave**, **Microsoft Edge**, and other Chromium-based browsers (Manifest V3).

### Context Menu

Right-click anywhere on a page to toggle Pan mode directly from the top-level context menu. The menu item always uses the single wording **`Pan`** with a hand icon in front, and displays a checkmark (`✓`) when active:

- **Inactive**: `[Hand Icon] Pan`
- **Active**: `[Hand Icon] Pan ✓`

![Context Menu — Pan](assets/context-menu-pan.png)

### Features

- **Minimalist Single Wording**: Uses only `Pan` with a crisp hand icon throughout the extension and context menu.
- **Global State Across All Tabs**: Toggling `Pan` in any tab immediately syncs across all open tabs, frames (`iframe`), and newly opened pages.
- **Omnidirectional 1:1 Hand Dragging**: Hold the left mouse button to drag vertically and horizontally, including nested scrollable containers (sidebars, modals, code blocks, chat panels) with natural scroll chaining.
- **PDF-Reader-Style Focus**: While Pan mode is active:
  - Custom animated SVG hand cursor with playful **grab** (fingers curl + squish + inward pinch ring + subtle drag tilt) and **release** (springy uncurl pop + outward puff ring) animations.
  - Mouse wheel and trackpad scrolling are disabled.
  - Text selection and stray mouse clicks are disabled.
- **Smart Interactive Exemptions**: Essential controls continue working normally inside Pan mode:
  - Inputs & editable fields (`input`, `textarea`, `select`, `contenteditable`)
  - Buttons (`button`, `[role="button"]`, etc.)
  - Hyperlinks (`a[href]`, `[role="link"]`)
  - Floating sub-window titlebars ("window within a window" — grab the top bar of a draggable modal/dialog to move it as usual)
  - Native right-click context menu (always accessible to toggle Pan off)

### Restrictions in Pan Mode

> [!WARNING]
> **IMPORTANT — The following browser & page interactions are INTENTIONALLY DISABLED while Pan mode is active across all tabs:**
>
> - ⛔ **Mouse wheel & trackpad scrolling** — completely locked; scrolling is only possible by left-click dragging.
> - ⛔ **Text selection & drag-to-copy** — selecting page text with the mouse is disabled (except inside editable inputs).
> - ⛔ **General mouse clicks / double-clicks / middle-clicks** — clicking on non-interactive page areas (plain text, cards, divs, images, canvases) is blocked.
> - ⛔ **Native image & element dragging** — dragging images or generic page elements is disabled.
>
> **✅ Still available in Pan mode:** `input` / `textarea` / `select` / `contenteditable` fields, **buttons**, **hyperlinks** (`a[href]`), **floating sub-window titlebar dragging**, and the **right-click context menu** (to uncheck `Pan ✓` at any time).

### Installation

> **Note**: This project will **not** be published to the Chrome Web Store. It is designed exclusively for **side-loading** (loading as an unpacked extension).

1. **Clone or download this repository** to a permanent folder on your computer:

   ```bash
   git clone https://github.com/XinyueZ/chrome-pan.git
   ```

   > Keep this folder intact after loading—moving or deleting it will remove the side-loaded extension from your browser.

2. **Open the Extensions management page** in your browser:
   - **Dia**: Menu bar → `Extensions` → `Manage Extensions…` (or navigate to `chrome://extensions`)
   - **Chrome / Chromium**: Navigate to `chrome://extensions`

3. **Enable Developer Mode**: Toggle **Developer mode** ON in the top-right corner.

4. **Side-load the extension**: Click **Load unpacked** and select the cloned `chrome-pan` folder (the directory containing `manifest.json`).

5. *(Optional — for local HTML files)*: If you also want Pan mode to work on local `file://` pages, open **Details** on the **Pan** extension card and enable **Allow access to file URLs**.

### Usage

1. Right-click anywhere on a web page and click **`Pan`**.
2. The cursor becomes a hand (`grab`). Press and hold the left mouse button to drag the page in any direction.
3. Click inputs, buttons, hyperlinks, or grab the top bar of floating sub-windows normally.
4. Right-click anywhere and click **`Pan ✓`** again to exit Pan mode globally.

### Project Structure

```text
chrome-pan/
├── manifest.json              # Manifest V3 configuration
├── background.js              # Service worker: context menu & global state sync
├── content.js                 # Pan engine: drag scrolling, wheel lock & exemptions
├── pan.css                    # Hand cursors & text-selection suppression
├── icons/                     # Hand icons (16 / 32 / 48 / 128 px)
└── assets/
    └── context-menu-pan.png   # Context menu screenshot
```

---

## 中文

### 简介

**Pan** 是一款极简的浏览器插件：在系统原生右键菜单中仅添加一个带手掌图标的 `Pan` 选项。开启后，所有标签页全局进入类似 PDF 阅读器手型工具的浏览模式，可直接按住鼠标左键自由拖动画布浏览页面。

适用于 **Dia**、**Google Chrome**、**Arc**、**Brave**、**Microsoft Edge** 等所有基于 Chromium 的浏览器（Manifest V3）。

### 右键菜单

在网页任意位置点击鼠标右键，即可在一级右键菜单中直接切换 Pan 模式。插件从头到尾仅使用 **`Pan`** 一个文案，前方配有手掌图标，并通过勾选标记（`✓`）清晰展示当前开启状态：

- **未开启**：`[手掌图标] Pan`
- **已开启**：`[手掌图标] Pan ✓`

![右键菜单 — Pan](assets/context-menu-pan.png)

### 功能特性

- **极致简洁的文案与图标**：全程仅保留手掌图标 + `Pan` 文案，无多余二级菜单或冗余文字。
- **全局同步生效**：在任意标签页切换后，所有已打开标签页、页面内 `iframe` 及新开标签页实时同步开启或关闭。
- **全方向 1:1 拖动与局部滚动支持**：按住鼠标左键可上下左右全方向拖动页面，支持侧边栏、代码框、弹窗、聊天区等独立滚动容器的平滑滚动与自动滚动链传递。
- **类 PDF 阅读器沉浸体验**：开启 Pan 模式后：
  - 内置灵动的自定义矢量手掌光标，带有**「抓」**（五指收拢握拳 + 按压回弹 + 收缩光环 + 拖动微倾）与**「放」**（弹性张开回弹 + 扩散光环）动画。
  - 禁用鼠标滚轮与触控板滚动。
  - 禁用文字划选与非交互区域的点击操作。
- **保留必要交互元素**：在 Pan 模式下，以下交互依然正常可用：
  - 输入框与可编辑区域（`input`、`textarea`、`select`、`contenteditable`）
  - 按钮（`button`、`[role="button"]` 等）
  - 超链接（`a[href]`、`[role="link"]`）
  - 「窗口中套窗口」的浮窗/弹窗顶部标题栏拖动（可直接抓住子窗口顶部拖动位置）
  - 鼠标右键菜单（始终可用，随时可右键取消 Pan）

### Pan 模式下的功能限制

> [!WARNING]
> **⚠️ 醒目提示 — 开启 Pan 模式后，全局所有标签页的以下操作将被主动限制 / 禁用：**
>
> - ⛔ **鼠标滚轮与触控板滚动**：完全禁用，仅能通过按住鼠标左键拖动页面来滚动。
> - ⛔ **页面文字划选与拖选复制**：禁止用鼠标选中普通网页文字（输入框内部除外）。
> - ⛔ **非交互区域的鼠标单击 / 双击 / 中键点击**：普通正文、图片、空白区域、非按钮容器的点击事件均会被拦截屏蔽。
> - ⛔ **图片与普通元素的原生拖拽**：禁用拖动图片或普通网页元素。
>
> **✅ Pan 模式下仍可正常使用：** **输入框**（`input` / `textarea` / `select` / `contenteditable`）、**按钮**（`button`）、**超链接**（`a[href]`）、**浮窗/子窗口顶部标题栏拖动**，以及**鼠标右键菜单**（随时可右键取消 `Pan ✓` 恢复正常模式）。

### 安装方法

> **说明**：本项目**不会**上架 Chrome 应用商店，仅通过 **Side-Load（开发者模式加载本地未打包扩展）** 安装使用。

1. **克隆或下载本仓库**到电脑上的固定目录：

   ```bash
   git clone https://github.com/XinyueZ/chrome-pan.git
   ```

   > 请保留该文件夹不要移动或删除，否则本地加载的插件会失效。

2. **打开浏览器的扩展管理页面**：
   - **Dia 浏览器**：顶部菜单栏 → `Extensions` → `Manage Extensions…`（或在地址栏输入 `chrome://extensions`）
   - **Chrome / 其他 Chromium 浏览器**：在地址栏输入 `chrome://extensions`

3. **开启开发者模式**：将页面右上角的 **Developer mode（开发者模式）** 开关打开。

4. **本地加载插件（Side-Load）**：点击 **Load unpacked（加载已解压的扩展程序）**，选择刚才克隆的 `chrome-pan` 文件夹（包含 `manifest.json` 的目录）。

5. *（可选 — 支持本地 HTML 文件）*：如果希望在浏览器直接打开本地 `file://` 网页时也能使用 Pan，请在 **Pan** 插件卡片点击 **Details（详情）**，开启 **Allow access to file URLs（允许访问文件网址）**。

### 使用方式

1. 在任意网页点击鼠标右键，选择 **`Pan`** 开启。
2. 光标变为手掌后，按住鼠标左键即可上下左右拖动浏览页面。
3. 遇到输入框、按钮、超链接或子浮窗顶部标题栏时，仍可照常点击、输入或拖动窗口。
4. 再次在网页任意位置点击右键，选择 **`Pan ✓`** 即可全局关闭 Pan 模式。

### 项目结构

```text
chrome-pan/
├── manifest.json              # Manifest V3 配置文件
├── background.js              # 后台 Service Worker：右键菜单与全局状态同步
├── content.js                 # Pan 核心引擎：拖动滚动、滚轮禁用与交互白名单
├── pan.css                    # 手掌光标与禁用文字选中样式
├── icons/                     # 手掌图标（16 / 32 / 48 / 128 px）
└── assets/
    └── context-menu-pan.png   # 右键菜单截图
```
