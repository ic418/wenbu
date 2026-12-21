# 稳步项目交接

## 项目定位

「稳步」是本地优先的体重与生活习惯记录 PWA，部署链路为 GitHub `main` → Netlify。

## 关键文件

- `index.html`：页面入口、主题初始化、PWA 更新提示
- `app.js`：记录、趋势图、单位／字号、JSON 导入导出
- `styles.css`：界面样式、主题和 Android 安全区适配
- `sw.js`：离线缓存和 Service Worker 更新
- `manifest.webmanifest`：安装信息和应用范围

## 数据安全

- 记录键名是 `wenbu.local.v1`，不要修改、清空或迁移现有字段含义。
- 备份格式是 `wenbu-backup` JSON。导入时同一天已有记录优先保留本机版本。
- Service Worker 只能删除 `wenbu-shell-v*` 缓存，不能接触 localStorage、IndexedDB 或备份数据。

## 更新发布

1. 只修改用户明确要求的项目文件，避免加入 `稳步.zip`、临时文件或密钥。
2. 运行 `node --check app.js`、`node --check sw.js` 和 `git diff --check`。
3. 修改预缓存资源时递增 `sw.js` 的 `CACHE_VERSION`。
4. 确认 `main` 和 `origin/main` 后，提交清晰的 commit message 并推送 `git push origin main`，禁止强制推送。
5. 推送后等待 Netlify 部署，再用联网更新提示验证新版和离线记录。

## 当前状态

- 当前软件版本：`v1.0.0`
- 当前缓存版本：`v9`
- 主题：跟随系统、浅色、夜间、鼠尾草绿、暖沙色、柔和玫瑰、清透海蓝
- 版本展示：右上角「我」设置弹窗

## 交接要求

每次软件更新都必须同步更新本文件的“当前状态”或相关说明，保持版本、缓存版本和已实现功能准确。交接报告保持简短，只记录会影响后续开发、测试和发布的事项。
