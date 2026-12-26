# Life OS 开发与维护

## 模块边界

| 目录或入口 | 责任 |
| --- | --- |
| `client/src/pages` | 各业务页和用户操作 |
| `client/src/components` | 共用界面，`SectionAnalysis.tsx` 处理板块分析的请求、状态和展示 |
| `client/src/lib/http.ts`、`sse.ts` | HTTP 和聊天事件解析。业务写入后发刷新事件 |
| `client/src/lib/upload.ts` | 简历、证件、封面、卡片和旅行附件共用的文件格式、大小检查与读取 |
| `client/mobile` | 独立手机录入 PWA、IndexedDB 暂存队列及同步状态 |
| `server/routes` | Express API，对外保留既有路径和响应格式 |
| `server/services` | 各业务的摘要计算、校验、增删改与业务联动 |
| `server/store.js`、`server/storage/json-store.js` | JSON 结构、兼容迁移、延迟保存和临时文件原子替换 |
| `server/lib/uploads.js` | 附件类型、路径和存储操作 |
| `server/mobile`、`server/services/mobile-intake.js`、`mobile-catalog.js` | 手机 HTTPS、配对、常用选项和录入，复用业务服务和数据库 |
| `tools/llm/server.mjs` | 本地 llama.cpp 推理服务 |
| `tools/portable` | Windows 便携版的进程启动、日志和停止信号 |

新业务规则放在对应 service。路由管理协议，前端显示结果。跨板块读模型应复用 service 的摘要或统计逻辑。文件附件和其数据库引用需要按失败场景同步验证。

书影音和爱好的页面删除与 AI 删除分别共用 `services/media.js` 的 `deleteMedia` 和 `services/hobbies.js` 的 `deleteHobby`，由服务在数据库提交后清理封面或头像文件。

## AI 链路

- `server/ai/index.js` 编排单轮聊天。会话与消息在 `chat-sessions.js`，记忆指令与召回在 `memory.js`，聊天上下文在 `chat-context.js`。清空会话或删除当前消息时，尚未执行的模型动作取消。
- `settings.js` 校验通道设置，`status.js` 选择通道并保存本次探测使用的配置，`model.js` 和 `providers.js` 统一模型请求及输出预算。探测结果只供对应的配置使用，配置切换后旧的探测结果失效。状态 API 仅返回公开字段，密钥留在服务端。旅行定位位于 `location.js`。本地模型不可用时，聊天仍可由 `offline.js` 处理常见问答与回执。
- `entry-parser.js` 拆分多条录入、保留日期和明细字段，单独标记未识别的片段。余额更新、转入和身体数据走本地解析，账目录入只产出余额快照与转入动作，不再生成消费明细。明确的历史账目查询按余额快照与转入按月推算日常消费，不区分分类。共享扣款、金额含外币或区间时不执行写入。财务服务拒绝不存在的资金账户和无效的转入。`record-target.js` 根据用户原句验证修改和删除的目标，拒绝仅由模型指定的歧义记录。`record-patch.js` 校验模型修改的字段与新值。`write-intent.js` 检查写入意图，`actions.js` 和 `business-actions.js` 将解析后的动作映射到业务服务，`execute-batch.js` 汇总结果并在落盘后返回业务回执。新增录入类型应同步维护动作定义、意图判断、离线解析、业务校验及回归检查。
- `analysis-data.js` 定义各板块允许提供给分析模型的事实。新增分析板块应输出稳定的事实 ID、时间范围和实际数据。模型生成在 `analysis.js`，检查结构、引用 ID、结论中的数字和推理期间统计变化。`finance-claims.js` 校验日常消费、预算、余额和转入等财务指标与金额是否正确对应。单项目标的状态和进度直接读档案，模型仅选择当前状态允许的行动策略。健康板块的经期事实跟随 `healthSummary().periodsVisible`，男性档案下不输出。分析 API 为 `POST /api/ai/analysis/:section`，请求体为 `{ mode: "rules" | "model" }`。单个职业目标使用 `career-goal` 并传入 `subjectId`。两种模式都只读。
- `services/career-review.js` 负责职业五维重评。结果单独保存于 `careerReview`，输入变化时标为过期。前端「规则参考」使用原有业务公式。

保留 API 现有协议。每次聊天发送使用独立的 `requestId`。推理期间，待处理消息只存在内存。用户消息、业务动作、回复和重放指针在同一次落盘提交。重试同一编号时，已提交的请求返回原回执，保存失败的请求重新处理。聊天继续采用 SSE 的 `start`、`meta`、`token`、`action`、`done`、`error`。个人记录的自由文本和模型结果均按数据处理。分析路由的 POST 用于发起计算，前端请求使用 `{ notify: false }`，因此不会触发业务写入刷新事件。

新请求显式传入 `chatId` 时，该会话必须在处理前存在。缺失会话通过 SSE 发出错误，且不启动推理或写入。请求已提交时优先重放回执状态，会话删除后重放也不会再次执行业务动作。

## 数据与回归检查

### 手机录入

- 主服务读取数据目录中的 `.runtime/mobile/mobile.json` 后才启动手机 HTTPS 监听。它与桌面共用进程、数据锁及单一写入数据库，手机端提供静态录入页、`POST /api/pair`、`POST /api/intake`、`POST /api/trip-intake` 和只读的 `POST /api/catalog`。Host 与 Origin 按配置核对，读写同步需要安全会话 Cookie。正式局域网地址、证书与配对码由目标电脑生成，运行配置不随数据备份复制。
- `client/mobile/app.js` 编排界面。字段定义在 `forms.js` 和对应板块模块。 `api.js` 统一 POST 请求，`catalog.js` 刷新选择项和头像，`queue.js` 管理 IndexedDB 事务，`sync.js` 负责提交草稿并核对回执。API 回执到达前保留原始队列项。磁盘或网络故障后沿用原录入编号重试。同步状态或提交状态已经变化时，旧页面发起的移除需要重新确认。
- Service Worker 只缓存页面资源。页面重新打开、回到前台或恢复网络时尝试同步，并提供手动按钮。修改页面资源时同步更新 `client/mobile/sw.js` 的缓存版本和文件清单。新版等待旧页面退出后接管，IndexedDB 草稿库继续沿用原版本。
- IndexedDB 版本 2 新增独立的 `catalog` 存储，保留版本 1 的 `entries` 队列。配对后刷新最小选项集，成功才替换缓存，掉线时继续使用上次成功结果。账号只传名称和标识，日记只传标签，训练动作只传录入所需字段。训练草稿存所选动作的名称、部位和实际负重及单位，之后动作库改名也能按原草稿同步。记账草稿保存账户标识，提交时复用现有账户校验。
- `client/mobile/home.js` 负责首页菜单、时间和个人资料显示。配对目录的 `profile` 只含姓名和头像版本。已配对客户端通过 `POST /api/profile-avatar` 读取该版本并缓存，版本不变时复用已有图片。头像删除后同步会移除旧的手机缓存。时钟使用手机本地时间。
- 手机页首背景 `client/mobile/starry-night.jpg` 使用文森特·梵高 1889 年的《星空》公版复制图。素材随应用分发，由 Service Worker 缓存。 [维基共享资源图源及公版标记](https://commons.wikimedia.org/wiki/File:Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg)
- 爱好选项使用 `hobbies` 的标识、名称和分类。手机提交活动走 `createHobbyLog`，活动、关联支出与同步回执一同提交。手工填写名称按精确名称匹配，重名时提示点选。
- 账号、订阅、健康和关系记录使用 `client/mobile/vault.js` 生成加密草稿。手机用每条独立的 AES-GCM 密钥加密表单，RSA-OAEP 包装该密钥。认证数据包含草稿编号、类型、队列日期和公钥标识。私钥由 `server/mobile/vault-crypto.js` 管理，保存在数据目录的 `.runtime/mobile/vault-intake.pem`，独立于 HTTPS 证书。配对目录同步只交付公钥。同步回执只保存通用摘要，手机移除已入库的草稿密文。
- `client/mobile/health.js` 和 `server/services/mobile-health.js` 对接桌面已有的生病、指标、检查和经期新增服务。录入选项来自健康服务的预设，只含类别、单位和单值或双值的格式。手机健康草稿外层使用暂存日期作为认证数据，实际健康日期在密文内。同步不回传历史记录。
- `client/mobile/media.js` 与 `server/services/mobile-media.js` 复用桌面书影音类型和状态。只有完成状态把手机选的日期保存为完成日期。`client/mobile/relationships.js` 与 `server/services/mobile-relationships.js` 复用已有关系事件及情绪新增入口。目录只发人物标识、姓名、类别和情绪预设。手机将实际日期和人物选择写在关系草稿的密文内，入库时重新校验人物。
- `client/mobile/trip-photos.js` 负责压缩和预览。单条旅行最多 3 张 JPEG，每张最多 1 MB，IndexedDB 事务内检查待处理照片总量 9 MB。旅行请求单独限制在 5 MB，服务端校验照片数量、格式和大小。桌面和手机复用 `server/services/trip-media.js` 落盘，手机的旅行、照片引用和回执共用事务，失败时清理本次新写入的文件。同步成功后手机只保留回执。批量清理仅删 IndexedDB 中状态为 `synced` 的回执。
- 每条记录带由手机生成的 UUID 和录入日期。业务记录与回执在同一事务落盘，重试按 UUID 和内容摘要匹配。自然语言速记复用本地录入解析，限定余额、转入、日记、身体数据和训练，整条文本解析失败时撤回该次操作。相对日期使用手机暂存时选定的基准日期。
- `tests/mobile.test.js` 使用隔离数据验证认证、接口边界、日期、保存失败与重放。如需本机 HTTPS 验收，可另建隔离数据目录并用 `npm run mobile -- setup 127.0.0.1 <临时端口>`。真正的手机配对和局域网连通性应在目标电脑上验证。发行时须包含 `client/mobile` 和 `scripts/setup-mobile.mjs`。

### 桌面和持久化

- 数据位置由 `server/storage/data-location.js` 统一解析。Windows 全新安装使用 `%LOCALAPPDATA%/LifeOS/data`，可通过 `LIFE_OS_DATA_DIR` 覆盖，旧安装目录仍可读。源码服务和便携启动器必须使用相同解析规则。
- 运行进程和备份使用 `data-lock.js` 协调，进程退出前刷新 JSON。两个应用版本共享数据前，先正常退出原实例。备份、恢复在独立临时目录复制并核对 SHA-256，通过后再发布目标目录。备份排除根目录的 `db.json.tmp`。恢复老备份仍校验其原清单，发布时跳过该临时文件。CLI 用法见安装文档。
- `data-version.js` 管理 `lifeOsSchemaVersion`。旧文件视为版本 0，版本 1 仅增加标记，后续真实写入时才持久化。今后数据结构改变时，按版本升级、保留未知旧字段，并在读入时拒绝高于当前支持版本的数据。
- 集成测试必须在导入服务之前设置隔离数据目录。常规测试只使用临时样本和不含真实信息的测试夹具，不对真实档案或标准数据目录执行写入。需要核验原数据时仅对文件做哈希。
- 改动持久化结构时兼容旧字段和未知字段，明确区分无文件和损坏文件。金钱为余额台账：`balanceSnapshots` 存「日期 + 余额」快照，`transfers` 存储蓄转入日常的极简记录，预算存于设置的 `budgets`；旧库缺少这些集合时由 `services/finance-migration.js` 在读入时生成初始快照与转入，旧 `transactions` 集合保留不动，供旧接口、自动续费和爱好联动继续使用。分析服务保持只读。应用启动、运行中及财务接口读取前会同步已到期的逐月流水。按模板和月份避免重复生成，使用计费进度检查点保留删除结果。普通同步写入路由使用 `writeJSON`，由 `transact` 在返回成功前完成落盘。异步推理在等待完成后开启同步提交。附件通过 `file-commit.js` 写入新文件或登记清理动作，失败时撤回数据并清理本次暂存文件，成功后清理旧附件。同一数据目录由一个服务进程管理。测试写入失败、部分成功和重试时检查 JSON 与附件是否保持一致。
- 健身每周训练目标存于 `settings.fitnessDefaults.weeklyGoal`（1–7 天，默认 3，旧数据缺失回退 3），`fitnessOverview()` 返回 `weeklyGoal` 供节律环达标判定，更新走 `PUT /api/fitness/goal`，与 `/fitness/defaults`（组次）共用同一设置块。男性 3D 模型上传的 `.glb` / LifeOS `.bin` 文件保存在数据目录 `body-models/`，索引存于 `profile.bodyModels`（仅内部使用，`exposedProfile()` 不返回）；`server/services/body-models.js` 校验文件头、顶点数上限（65535）与不超过 20MB，`PUT /api/body/model`、`GET /api/body/model/:gender`、`DELETE /api/body/model/:gender` 提供存取删，`bodySummary()` 的 `models` 字段只暴露版本、格式与原始文件名。内置默认模型放在 `client/public/models/`（女性 `body.bin`、男性 `male-body.bin`，均为 BODY v3，顶点色取自生成贴图）；男性默认模型由 `scripts/bake-male-body.mjs` 从带 baseColor 贴图的 GLB 烘焙生成（归一化与 `parseGlbBodyMesh` 一致，量化与 `parseBodyMesh` 一致），前端 `MALE_DEFAULT_MODEL_URL` 在未上传自定义模型时加载它，删除自定义后回到内置默认。3D 形变基准分性别：`client/src/lib/body-morph.ts` 的 `morphBands(gender)`，女性 91/71/91（参考身高 167cm）、男性 94/73/103（175cm），带位与围度由 `scripts/measure-body-bands.mjs` 从网格实测标定（脚本自带女性 91/71/91 复现自校验），`BodyFigure` 按 `gender` 选基准，自定义上传模型几何未知一律按原形显示。`bodySummary()` 的体型判定 `classifyShape`、五维评分 ideals 与腰臀比健康线 `whrLine` 同样按 `profile.gender` 分性别（男性按 WHO 0.90 线与 V 型轮廓分型，女性沿用原口径；健康线男性 0.90、女性 0.80）。
- 健康 `healthSummary()` 按 `profile.gender === 'male'` 返回 `periodsVisible: false`，并把经期列表与统计置空；原始 `healthPeriods` 记录保留在数据文件，切回女性或保密后恢复显示。前端健康页与 AI 健康分析都跟随该字段隐藏经期内容。
- 执行 `npm ci` 和 `npm --prefix client ci` 安装依赖，然后运行 `npm run check`。检查包含后端语法、静态检查、TypeScript 和生产构建、Node.js 测试。HTTP 测试使用回环地址上的临时端口。
- 已安装本地模型依赖时运行 `node scripts/check-local-ai.mjs`。脚本会后台启动一个隔离的本地推理进程，用虚构数据检查模型识别、分析、问答、录入和记忆，结束时清理进程和临时目录。
- UI 验收使用虚构数据。用户要求后台开发时，禁止自动打开桌面或可见浏览器窗口。

## 更新文档

改变业务操作、用户可见的 AI 能力或限制时更新 [功能说明](FEATURES.md)。启动、安装、端口、数据迁移或备份方式有变化时更新 [安装与使用](INSTALL.md)。模块职责、数据格式、API 或验证方式变动时同步更新本文件和相关测试。历史资料 `REFACTOR.md` 和 `PACKAGE-MANIFEST.json` 对应旧重构或发行包，当期源码使用本文件与当前锁文件。
