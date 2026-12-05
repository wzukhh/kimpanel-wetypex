# KimPanel

[简体中文](#简体中文) · [English](#english)

## 简体中文

KimPanel 是基于 [Kimpanel](https://github.com/wengxt/gnome-shell-extension-kimpanel/tree/ff82841) 修改的 GNOME Shell 输入法候选面板。**多行候选和 V 模式图标需要带有[对应改动的 WeTypeX](https://github.com/wzukhh/fcitx5-wetypex/tree/feat/kimpanel-candidate-grid)**，且候选窗口由 KimPanel 绘制。其他输入法及旧版 WeTypeX 仍使用普通 Kimpanel 候选布局。

在「扩展 → KimPanel → 设置」中调整「展开候选行数」。默认 1 行，翻页键直接切换候选页。设为 2–5 行后，按下一页键展开并切到下一行。展开时每列按当前可见候选中该列最宽的一项计算宽度，列间距固定。候选正文在列内左对齐，当前行序号显示在正文左侧。数字键选择当前行的候选词，鼠标可点选可见候选词。回到第一行后，再按上一页键或按 Esc 可收起面板并保留组合输入。屏幕空间不足时，面板会减少可见行数并保留高亮行，超出可用宽度的候选可以横向滚动查看。

启用双拼 V 模式后，单按 `v` 会把计算、剪贴板、常用语和符号与普通候选一起显示。KimPanel 在每个功能名称左侧显示单色图标，单行和展开时均可点选。全拼仍用 `v` 加空格打开工具。原版 Kimpanel 和应用自绘面板可使用纯文字功能候选。

### 安装

需要 GNOME Shell、Fcitx5 和 GNU gettext（提供 `msgfmt`）。KimPanel 沿用扩展 UUID `kimpanel@kde.org`，安装会替换同 UUID 的用户级扩展。若已安装原版，请先备份。

执行下方[安装命令](#installation-commands)，注销并重新登录，然后在「扩展」中启用 **KimPanel**。使用多行候选或 V 模式图标时，请同时构建并安装上面的 WeTypeX 分支。

### 测试环境

已在 Ubuntu 26.04 LTS（x86-64）、GNOME Shell 50.1（Wayland）、Fcitx5 5.1.19 和 WeTypeX 原版输入核心 3.0.2.689（单机模式）上验证。测试覆盖单行翻页、2–5 行展开、双拼 V 功能图标、键盘及鼠标选择，以及原版 Kimpanel 和应用自绘面板的纯文字回退。在 125% 和 133⅓% 缩放下验证了展开候选的列对齐、颜文字和末页不足一行的情况，并测试了超宽候选的横向滚动。扩展保留上游的 GNOME 48–50 版本声明，桌面实测仅覆盖上述组合。

## English

KimPanel is a GNOME Shell input method panel based on [Kimpanel](https://github.com/wengxt/gnome-shell-extension-kimpanel/tree/ff82841). **Expandable candidate rows and V-mode icons require [a WeTypeX build with the matching changes](https://github.com/wzukhh/fcitx5-wetypex/tree/feat/kimpanel-candidate-grid)** and a candidate window rendered by KimPanel. Other input methods and older WeTypeX builds use the standard Kimpanel layout.

In Extensions → KimPanel → Settings, set the expanded candidate row count. The default of one row keeps ordinary paging. With two to five rows, the next-page key expands the panel and moves to the next row. Each expanded column fits its widest currently visible candidate, and the gap between columns is fixed. Candidate text is left-aligned within each column, and numbers appear to the left of candidates in the active row. Number keys select within the active row. The mouse can select any visible candidate. Press the previous-page key from the first row or press Esc to collapse the panel and preserve the current composition. When space is limited, the panel can show fewer rows while keeping the active row visible. Candidates that exceed the available width can be viewed by scrolling horizontally.

With V mode enabled in double pinyin, typing `v` shows Calculator, Clipboard, Common Phrases, and Symbols alongside ordinary candidates. KimPanel places a monochrome icon beside each tool in both single-row and expanded views. In full pinyin, `v` followed by Space still opens the tools. The original Kimpanel and application-rendered candidate panels can use the same tools as plain-text candidates.

### Installation

You need GNOME Shell, Fcitx5, and GNU gettext for `msgfmt`. KimPanel uses the upstream extension UUID `kimpanel@kde.org`. Installation replaces any user-installed extension with that UUID. Back up the original extension if it is already installed.

Run the [installation commands](#installation-commands), log out and back in, then enable **KimPanel** in Extensions. Build and install the linked WeTypeX branch for expandable rows and V-mode icons.

### Tested environment

Tested on Ubuntu 26.04 LTS (x86-64), GNOME Shell 50.1 (Wayland), Fcitx5 5.1.19, and WeTypeX with the 3.0.2.689 input engine in standalone mode. Tests covered single-row paging, expansion to two through five rows, double-pinyin V-mode icons, keyboard and mouse selection, and plain-text fallback in the original Kimpanel and application-rendered panels. We checked column alignment, kaomoji, and partial final rows at 125% and 133⅓% scaling and tested horizontal scrolling for candidates that exceed the available width. The extension retains upstream's declared GNOME 48–50 range. Desktop testing covered the configuration above.

## Installation commands

```bash
git clone https://github.com/wzukhh/kimpanel-wetypex.git
cd kimpanel-wetypex
gnome-extensions pack --extra-source=candidateGrid.js \
  --extra-source=indicator.js --extra-source=lib.js --extra-source=menu.js \
  --extra-source=panel.js --extra-source=icons \
  --podir=po --gettext-domain=gnome-shell-extensions-kimpanel \
  --schema=schemas/org.gnome.shell.extensions.kimpanel.gschema.xml
gnome-extensions install --force kimpanel@kde.org.shell-extension.zip
```

## 截图 / Screenshots

| 展开五行 / Five rows | 行数设置 / Row-count preference |
| --- | --- |
| ![展开候选 / Expanded candidates](screenshots/candidate-grid.png) | ![行数设置 / Row-count preference](screenshots/preferences.png) |

### 双拼 V 模式适配 / Double-pinyin V-mode integration

| 单行功能候选 / Single-row tool candidates | 展开后的功能候选 / Expanded tool candidates |
| --- | --- |
| ![V 模式单行候选 / Single-row V-mode candidates](screenshots/v-mode-single-row.png) | ![V 模式展开候选 / Expanded V-mode candidates](screenshots/v-mode-expanded.png) |

## 许可 / License

扩展源代码遵循 [GNU GPL](COPYING)，保留上游作者及贡献者的版权。翻译源文件位于 `po/`。

The extension source is distributed under the [GNU GPL](COPYING) and retains upstream copyright notices. Translation sources are in `po/`.
