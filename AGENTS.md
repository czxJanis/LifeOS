# AGENTS.md — AI 代理开发指南

Life OS 是一个本地优先的个人生活管理系统：Express 后端 + React 桌面前端 + 手机录入 PWA + 可选本地大模型。所有数据保存在用户本机 JSON 文件中，不依赖云端。

## 开始前必读

1. [DEVELOPMENT.md](DEVELOPMENT.md) — 模块边界、AI 链路、数据与回归检查。**改代码前先读对应章节。**
2. [FEATURES.md](FEATURES.md) — 用户可见的功能与限制，是行为基线。
3. [INSTALL.md](INSTALL.md) — 安装、手机配对、数据维护命令。

## 模块地图

| 路径 | 职责 |
| --- | --- |
| `server/services/` | 各业务的核心逻辑与校验（改业务规则先看这里） |
| `server/routes/` | Express API，对外保留既有路径和响应格式 |
| `server/ai/` | 聊天编排、本地录入解析、模型动作执行与校验 |
| `server/store.js` + `server/storage/` | JSON 存储结构、兼容迁移、原子落盘、数据锁 |
| `client/src/pages/` | 桌面端各业务页 |
| `client/mobile/` | 手机录入 PWA（独立构建，见 `MOBILE.md`） |
| `tests/` | Node 内置 test runner 的回归测试 |

## 常用命令

```bash
npm ci && npm --prefix client ci   # 安装依赖（要求 Node.js 24+）
npm run check                      # 全量检查：语法 + lint + 前端构建 + 全部测试
npm test                           # 只跑测试（node --test tests/*.test.js）
npm run dev                        # 开发模式（后端 5180 + Vite 5173）
npm run build                      # 生产构建 client/dist
```

- 测试必须用隔离数据目录：测试文件自身已在导入任何模块前设置 `LIFE_OS_DATA_DIR`。**单独写探针脚本时，必须先设置 `LIFE_OS_DATA_DIR` 指向临时目录再导入 `server/` 模块**，否则会读写真实档案。
- Windows 便携版自带 `runtime/node.exe`；源码开发直接用 PATH 中的 node。
- 控制台中文输出可能乱码：把命令输出重定向到文件后用 UTF-8 读取。

## 数据安全铁律

- 个人档案可能在标准用户目录、旧安装目录的 `data/` 或用户指定位置（解析规则见 `server/storage/data-location.js`）。
- **绝不**将真实档案、私人附件、凭证或日志写入代码、测试夹具、文档或提交记录。测试只用虚构记录（如「示例账户」「样本日记」）。
- 不要修改、删除或"修复"用户的 `data/db.json`；需要验证读 写时用 `LIFE_OS_DATA_DIR` 隔离目录。
- `data/.runtime/` 含加密私钥与证书，永远不入库、不复制到仓库其他位置。

## 兼容性约束

- 保持现有 API 路径与响应格式兼容；旧 `transactions` 集合保留给自动续费与爱好联动，不要删除。
- 金钱模块是余额台账：`balanceSnapshots`（日期+余额）+ `transfers`（储蓄转入日常），月消费按余额差推算。改动前读 `server/services/finance.js` 与 `finance-migration.js`。
- 改持久化结构时兼容旧字段和未知字段，按 `lifeOsSchemaVersion` 做读入迁移，参考 `server/store.js` 的既有做法。

## 改动后的检查清单

1. 运行与变更相关的测试：`npm test`（或先单跑受影响的 `tests/*.test.js`）。
2. 全量检查：`npm run check`。
3. 涉及运行中的服务时，用 `Stop-LifeOS.cmd` / `Start-LifeOS.cmd` 重启后验证；注意优雅停止会等待打开的页面连接，必要时先关闭浏览器页面。
4. 文档同步：功能变更 → `FEATURES.md`；安装/运行方式 → `INSTALL.md`；架构、数据格式、API、验证方式 → `DEVELOPMENT.md`。

## 行为约定

- 用户要求后台测试时，使用命令行或不可见进程，不打开桌面或可见浏览器窗口。
- 新增录入类型（AI 记录）需同步维护：动作定义（`server/ai/actions.js`）、意图判断（`write-intent.js`）、离线解析（`entry-parser.js`/`offline.js`）、业务校验及回归测试，详见 `DEVELOPMENT.md` 的「AI 链路」。
