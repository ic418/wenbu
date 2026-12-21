# 稳步项目交接

## 一句话定位

本地优先的体重与生活习惯记录 PWA。GitHub `main` 自动部署到 Netlify，站点根目录就是本目录。

## 接手先看

- `index.html`：PWA 入口、主题初始化、安装更新提示和主导航
- `app.js`：页面渲染、记录编辑、趋势计算、设置、JSON 备份和 Service Worker 注册
- `styles.css`：全部界面样式、主题变量、Android 安全区布局
- `sw.js`：预缓存、离线资源、等待更新和旧缓存清理
- `manifest.webmanifest`：`start_url`、`scope`、安装图标和系统栏颜色

## 数据契约

- 主存储键：`wenbu.local.v1`
- 当前数据结构：`{ version: 1, profile, entries, habits }`
- 记录日期是 `YYYY-MM-DD`。不要改键名、字段含义、日期格式或清空本机数据。
- 备份格式标识：`wenbu-backup`。导入采用合并策略，同日期本机记录优先。
- 斤只是显示单位，数据仍按公斤保存。字号和主题是独立的本机偏好。

## 更新机制

页面联网启动、重新获得焦点、恢复可见或恢复联网时检查 `./sw.js`，注册使用 `updateViaCache: 'none'`。新版 HTML、CSS、JS、manifest 和图标全部预缓存成功后才等待激活。用户点击更新提示后才发送 `ACTIVATE_UPDATE` 并刷新，填写表单时不打断。离线时使用当前完整缓存继续打开和记账。

修改预缓存文件时必须递增 `sw.js` 的 `CACHE_VERSION`。只能清理 `wenbu-shell-v*`，不能删除任何用户数据。

## 日常修改与发布

```text
node --check app.js
node --check sw.js
git diff --check
git status --short --branch
```

确认只包含本次项目文件后，再执行：

```text
git add <本次文件>
git commit -m "清晰描述修改"
git push origin main
```

不要提交 `稳步.zip`、临时文件、个人配置或密钥，不要改 Netlify 地址、GitHub 远程地址、`main` 分支或使用强制推送。推送后等待 Netlify 部署，再联网打开应用点击更新提示，最后断网验证已有记录和新增记录。

## 当前状态

- 软件版本：`v1.0.0`，在右上角「我」设置弹窗显示
- 缓存版本：`v9`
- 主题：跟随系统、浅色、夜间、鼠尾草绿、暖沙色、柔和玫瑰、清透海蓝
- 入口：右上角「我」可设置字号、体重单位、个人计划和版本；「记录」页可导入、导出或粘贴 JSON
- 当前发布分支：`main`，远程：`origin`

## 每次更新必须同步

更新代码、功能、软件版本或缓存版本时，同步修订本文件的“当前状态”或相关流程。交接报告要短，但必须让下一位接手者能独立完成修改、检查、发布和数据安全验证。
