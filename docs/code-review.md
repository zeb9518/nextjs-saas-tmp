# Next Emp 代码审查报告（迁移前）

本文记录 SQLite 版本的评审结果。现行实现见[架构报告](architecture.md)和[PostgreSQL 迁移指南](postgresql.md)。

2026-12-18 · 模块路由调整后 · [架构与数据流](architecture.md)

## 结论

适合继续作为单机 SaaS 起手项目。优先处理邀请生命周期、登录写锁和数据库升级，再优化页面刷新和大团队查询。现有测试通过，但没有覆盖并发登录、历史数据库升级及邀请撤销。没有足够数据给出线上吞吐量或安全评级。

审查覆盖 apps/web/src 下 76 个文件、6,364 行的目录统计，重点人工检查认证、工作区写接口、数据库、管理页、拖拽和测试。统计包含样式与 shadcn 组件，未计入生成目录和依赖。仓库 main 尚无提交，无法做版本间回归对比。以下路径以 apps/web 为根。本文仅提出改造建议。

## 本轮复查

登录页已将布局、密码输入与提交按钮分开，登录与注册仍共享表单和认证入口。复查时给生产构建单独指定了临时 EMP_DATA_DIR，端到端测试另建临时数据库。构建、端到端、Lint 和类型检查均通过。上轮列出的四项 P1 仍在，当前没有压力测试数据。

三处值得优先消除的重复依赖详见[模块边界复查](architecture.md#模块边界复查)。尤其要注意，TypeScript 检查通过不能验证 SQLite 查询列和手写泛型匹配。

## 优先处理

| 编号 | 代码依据与影响 | 建议与验收 |
|---|---|---|
| P1-1 邀请缺少撤销和过期机制 | [表结构](../apps/web/src/server/workspace.ts#L48)、[邀请接受](../apps/web/src/app/api/workspace/route.ts#L84)、[发送](../apps/web/src/app/api/workspace/route.ts#L109)。待处理邀请只存团队、用户和角色 ID。误邀无法在界面撤销，重复发送被拦截。角色权限更改后，受邀人接受的是该角色届时的权限。 | 加入邀请人、过期时间和撤销操作。明确角色变化后是否需重新确认。建议角色扩权后重新邀请。验收覆盖过期、撤销后重发、重复接受、跨团队撤销被拒，操作写审计。 |
| P1-2 密码计算占用写事务 | [登录](../apps/web/src/app/auth.ts#L31)、[修改密码](../apps/web/src/app/api/workspace/route.ts#L71)、[哈希](../apps/web/src/server/workspace.ts#L32)、[事务](../apps/web/src/server/workspace.ts#L70)。进入 BEGIN IMMEDIATE 后执行同步 scrypt，计算期间会占用主线程和数据库写锁。登录注册入口未见应用层限流，外部网关配置未知。 | 公网开放前加登录注册限流。事务外异步计算，提交前在短事务内重新核对账户、原凭据版本及会话。保留当前哈希兼容性。禁止直接把 async 回调传给现有 atomic，它会提前提交。用并发登录与改密测试旧凭据不会产生新会话，记录请求 p95 和锁等待。 |
| P1-3 导入模块即修改数据库 | [初始化](../apps/web/src/server/workspace.ts#L40)、[版本记录](../apps/web/src/server/workspace.ts#L116)。已有 modules-v1 标记，但删除旧菜单和重写权限的 SQL 仍在标记外，每次模块初始化都会执行检查。构建、测试和运行环境需要区分数据目录。 | 按版本拆成独立迁移，部署阶段执行并记录版本。构建也指定临时 EMP_DATA_DIR。用空库、含旧权限与自定义角色的库分别执行两次，确认第二次无数据变化，并验证备份恢复。 |
| P1-4 版本基线缺失 | git log 显示 main 尚无提交。当前代码、锁文件和测试没有本地 Git 回退点。 | 首次提交前检查忽略规则与暂存清单，排除环境密钥、数据库、备份，核对截图中的业务信息。用干净检出运行构建和测试。 |

## 下一轮迭代

| 编号 | 发现 | 最小改动及验证 |
|---|---|---|
| P2-1 角色计数重复计算 | [teamRoles](../apps/web/src/server/workspace.ts#L206) 按角色执行关联计数，成员页面仅需要可选角色却也调用它。[成员列表](../apps/web/src/app/%28workspace%29/team/members/page.tsx#L23) 对成员和邀请全量读取。 | 拆出轻量角色选项查询。对比 members(team,role) 覆盖索引和按团队预聚合的执行计划。为成员增加分页。测试空角色、所有者 role 为空、不同团队同名角色。 |
| P2-2 日志搜索成本 | [日志页](../apps/web/src/app/%28workspace%29/system/logs/page.tsx#L31) 分别统计总数、取当前页，对拼接文本执行 lower 和 instr，深页采用 OFFSET。 | 先加日期与事件过滤，使用 1 万和 10 万条合成日志测首尾页及关键词查询。需要精确页码时保留现有分页。只在实测超预算后引入全文索引并验证中文匹配。 |
| P2-3 编辑后整页刷新 | [WorkForm](../apps/web/src/components/work-form.tsx#L43) 普通保存调用 location.reload，角色筛选、树折叠和焦点会重置。拖拽走独立更新流程。 | 先改菜单编辑，成功后关闭弹窗并刷新服务端数据。保留切换团队的明确跳转。验证保存、失败重试、同页连续编辑和焦点返回。 |
| P2-4 授权和输入契约分散 | [写入口](../apps/web/src/app/api/workspace/route.ts#L24) 共 13 个操作，部分查 required，排序和重置在分支内检查，其余按身份或成员关系判断。普通校验失败也返回 403。角色权限数组可重复，卡片直接按长度统计。 | 为每个操作定义输入、授权策略、处理函数。去重权限，区分输入错误、未登录、禁止访问及冲突。补充逐操作允许与拒绝测试，并同步客户端和现有断言。 |
| P2-5 查询类型与列不符 | [成员页](../apps/web/src/app/%28workspace%29/team/members/page.tsx#L17) 把待邀请记录声明为完整 Person，SQL 没有返回 name 和 role。所有者的 role 和左连接的 roleName 可以为空。 | 用独立 MemberRow 和 InviteRow 描述投影，标明可空字段。限制通用 rows&lt;T&gt; 类型断言在数据层，增加所有者、未接受邀请两种样例。 |

## 性能证据

在内存 SQLite 中载入项目建表语句，用 EXPLAIN QUERY PLAN 检查当前 SQL。角色计数出现 CORRELATED SCALAR SUBQUERY 和 SEARCH m USING INDEX sqlite_autoindex_members_1 (team=?)。该索引按团队定位，角色条件仍需过滤。关键词日志统计显示 SEARCH logs USING INDEX team_log_order (team=?)，索引能够限制团队范围，未直接按关键词定位。这些结果说明访问路径，未测量真实生产延迟。

## 验证与边界

| 本次实际执行 | 结果 |
|---|---|
| npm run lint | 通过，覆盖 Oxlint 与原生控件检查。后者是源码正则检查，无法判断视觉一致性。 |
| npm run typecheck | 通过，Next 路由类型生成与 TypeScript 检查成功。 |
| npm run test:saas | 生产构建通过，临时 SQLite 目录、Chrome 双用户流程 PASS。覆盖注册、邀请、权限拒绝、切换团队、移除、改密重登、七个旧地址带参数跳转、菜单显隐和排序、恢复默认及取消、无权限重置拒绝、保存期间位置稳定、日志翻页、暗色动画。 |

[测试入口](../apps/web/scripts/saas-test.cjs) 在启动测试服务器时指定临时数据库，前置构建是单独阶段。未做生产压力测试、依赖漏洞扫描、灾备演练或外部部署检查。建议把拖拽的慢请求回归保留为独立用例，并新增两个标签页同时排序、过期会话、失败事务回滚、角色权限变更影响待处理邀请的测试。
