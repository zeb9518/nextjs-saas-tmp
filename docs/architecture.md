# Next Emp 架构报告

[数据库配置、迁移与备份](postgresql.md) · [迁移前的代码审查](code-review.md)

## 架构判断

项目采用 Bun Workspaces 管理一个 Next.js 应用和一个共享 UI 包。页面渲染、会话、授权、写接口和数据库访问在同一应用内，通过连接池访问 PostgreSQL。团队与系统已在页面路由上分开，写操作仍共用工作区入口。系统设置的作用域是当前团队，项目没有跨租户的平台管理员。

| 边界 | 实现与职责 |
|---|---|
| apps/web | Next.js 16.4.6 App Router、React 19.3、TypeScript。开发使用 Webpack，生产构建使用 Turbopack。 |
| packages/ui | @emp/ui 导出 Button 和样式合并工具。其余 shadcn/Radix 控件主要位于 apps/web/src/components/ui，使用 Tailwind CSS 4。 |
| 页面与交互 | 服务端页面查询数据库，客户端组件处理菜单拖拽、角色筛选、对话框和主题。顶部导航搜索已移除，列表仍有独立筛选。 |
| 持久层 | Drizzle ORM 和 pg 连接 PostgreSQL 17。`src/server/db/schema.ts` 定义表和索引，`drizzle/` 管理 SQL 迁移。 |
| 缓存 | ioredis 连接 Redis 7，日志计数保留 30 秒。角色、会话、动态验证码和日志明细始终向 PostgreSQL 查询。 |

## 模块和 URL

[共享布局](../apps/web/src/app/%28workspace%29/layout.tsx) 所在的 (workspace) 负责复用侧栏、团队切换器和页头，不增加 URL 层级。[路由映射](../apps/web/src/lib/routes.ts) 把稳定菜单键映射为地址，供侧栏、菜单表格与[旧地址跳转](../apps/web/next.config.ts)使用。

| 模块 | URL | 页面权限键 |
|---|---|---|
| 仪表盘 | /dashboard | overview |
| 团队管理 | /team/members、/team/roles、/team/settings | members、roles、settings |
| 系统设置 | /system/menus、/system/logs | menus、logs |
| 个人中心 | /profile，使用 tab 切换安全、团队和邀请 | profile，登录后可用 |

旧 /dashboard/加菜单键的七个地址通过 307 跳转，保留查询参数。地址不含团队 ID，链接在访问者当前会话的团队中打开。修改侧栏显示名、分组或顺序不会改动 URL 或角色授权。

## 请求和数据流

~~~mermaid
flowchart LR
  B[浏览器] -->|登录注册| A[Server Actions]
  B -->|访问模块| P[布局和服务端页面]
  B -->|提交表单或排序| W[POST /api/workspace]
  P --> G[guard / context / can]
  G --> D[(PostgreSQL)]
  P -->|日志计数| R[(Redis)]
  P -->|按团队查询| D
  W --> T[事务内核验会话、团队和操作]
  T -->|业务写入与审计| D
  A --> D
~~~

1. [登录](../apps/web/src/app/auth.ts)在数据库事务外用异步 scrypt 校验密码，进入事务后复核密码版本与团队状态。浏览器持有 HttpOnly 会话 Cookie，数据库保存令牌摘要，默认有效期八小时。切换团队只更新当前会话。
2. [工作区上下文](../apps/web/src/server/workspace.ts)联查会话、用户、当前团队、成员和角色。布局根据菜单显隐及授权生成侧栏，页面单独调用 guard。隐藏入口仍允许有访问权限的用户通过地址进入。
3. [写接口](../apps/web/src/app/api/workspace/route.ts)检查请求来源，在可串行化事务内重新读取上下文并核对表单团队。操作权限、目标角色及成员约束按具体命令判断。[成员操作](../apps/web/src/server/member-operations.ts)和审计在同一事务内完成。异常回滚，序列化冲突和死锁最多重试三次。普通保存通过 router.refresh 刷新，切换团队时显式跳转。
4. [菜单树](../apps/web/src/features/menus/menu-board.tsx)使用 dnd-kit，先更新本地顺序，服务端核对旧顺序快照和菜单键全集。排序失败回退并刷新。编辑只写标题、分组和显隐。恢复默认需菜单查看与配置权限，确认后在同一事务中按团队删除菜单、复用新团队的 seedMenus、记录日志。重置会覆盖当前团队全部菜单定制，角色与成员不变。

## 数据边界

| 表 | 约束与作用 |
|---|---|
| users、teams | 账号全局唯一，一个用户可加入多个团队。teams.owner 决定所有者特权。个人资料和密码属于账号，改动影响该账号的所有团队。 |
| members、invites、roles、role_presets | 成员与邀请按团队和用户组成主键，通过团队与角色组合外键限制关联。角色权限存 JSONB。内置管理员、成员、审计员按团队初始化。所有者单独判断。 |
| sessions | 指向成员关系，删除成员会级联删除该团队关联会话。改密删除该账号其他会话。 |
| menus、logs | 菜单主键为团队和页面键。分组由 section 字符串表示，只支持分组和页面两层。日志按团队和 ID 倒序读取。 |
| totp_intros、totp_setup、totp_factors、totp_challenges | 存放首次登录引导、待绑定密钥、已绑定密钥及恢复码摘要、短期登录挑战。验证时锁定对应记录，防止重复消费。 |
| upgrades | 保留原库的历史记录。新迁移由 Drizzle 单独执行，初始化账号使用 `npm run db:seed`。 |

## 查询与性能

[服务端列表](../apps/web/src/server/lists.ts)使用按团队筛选的分页查询。角色选项跳过成员计数，角色管理页使用成员团队及角色索引。日志按团队和 ID 排序，从较近的一端取数，关键词采用 pg_trgm 索引和转义后的 LIKE。新增日志会改变缓存键。极短关键词和中间页仍可能需要扫描大量数据。

### 本地复测

在同一台 macOS arm64 机器上使用 Node 24.14、Chrome 159 和 Next.js 生产构建。对照版本为 `ffa8015`。迁移后运行 `npm run test:perf`，随机创建独立的 PostgreSQL 测试库。以下区间是两轮中位数的范围。每轮预热后取三次浏览器导航和五次 HTTP 请求。

| 成员页指标 | SQLite 版 | PostgreSQL 版 |
| --- | ---: | ---: |
| 1,000 人，首屏渲染人数 | 1,000 | 20 |
| 1,000 人，首屏 HTML 未压缩 | 8,732 KiB | 234 KiB |
| 1,000 人，页面元素数 | 31,173 | 823 |
| 1,000 人，Chrome 加载时间 | 562–773 ms | 34.1–34.6 ms |
| 1,000 人，读取完整 HTTP 响应 | 220–239 ms | 10.6–10.7 ms |
| 10 人，Chrome 加载时间 | 33.7–36.2 ms | 42.7–52.6 ms |

大团队的主要收益来自限制首屏渲染量。小团队样本中加载耗时有所增加。上述结果包含应用、数据库和界面变化，只代表这台机器上的模拟数据。

在 10,000 人、100 个角色的测试库中，角色人数统计查询使用 `members_by_role` 索引，耗时中位数约 2.4 ms。10 万条日志中查询不存在的长关键词时，单条计数 SQL 使用 `logs_search_trgm` 索引，耗时中位数约 1.9 ms。两项查询各预热一次再测七次。并发测试另开四个浏览器上下文登录，同时连续读取成员页 20 次，随后验证两个会话同时修改同一账号密码时仅一次成功。

## 代码边界与后续维护

| 位置 | 主要职责 |
| --- | --- |
| [数据库连接](../apps/web/src/server/db/index.ts) | 复用 pg 连接池，提供 Drizzle 读写接口、事务和有限重试。 |
| [表定义](../apps/web/src/server/db/schema.ts) | 统一定义字段、组合外键、唯一约束、查询索引和 JSONB 类型。 |
| [工作区](../apps/web/src/server/workspace.ts) | 会话与团队上下文、权限、导航、默认角色和审计。React cache 仅在一次服务端渲染中复用结果。 |
| [验证器](../apps/web/src/server/totp.ts) | 验证器密钥加密、绑定、验证码防重用、失败锁定与恢复码。 |
| [成员管理](../apps/web/src/server/member-operations.ts) | 校验目标成员、角色和团队，处理邀请、编辑、重置密码、解绑、状态变更和移除。 |
| [列表与缓存](../apps/web/src/server/cache.ts) | Redis 缓存计数。缓存不可用时直接查询 PostgreSQL。 |
| [工作区写接口](../apps/web/src/app/api/workspace/route.ts) | 校验来源、当前团队和权限。把成员操作交给独立模块，处理角色、菜单、资料、团队切换和邀请接受。 |

新增业务页面时同步维护 App Router 文件、路由映射、默认菜单与页面授权。为已有团队补菜单时使用增量迁移，保留管理员已有配置。为新增操作增加服务端授权、审计和跨团队拒绝测试。

版本升级时先应用数据库迁移，再启动使用新结构的应用。测试和导入操作说明见[运维指南](postgresql.md)。旧库结构、路由调整前的审查意见保留在[历史评审](code-review.md)和 Git 历史中。
