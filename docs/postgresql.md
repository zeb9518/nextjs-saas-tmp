# PostgreSQL 与 Redis 运维指南

## 运行方式

在仓库根目录使用 Node 24。先执行 `npx --yes bun@1.4.5 install --frozen-lockfile`。启动 Docker 后，`npm run db:setup` 会生成本地凭据、等待容器健康、应用 Drizzle 迁移。重复执行会保留已有配置和数据库。空库可执行 `npm run db:seed` 读取已有的账号初始化配置，或通过应用注册。

| 服务 | 位置 | 用途 |
| --- | --- | --- |
| Next.js | 本机 3000 | `npm run dev`，生产构建用 `npm run build` 和 `npm start` |
| PostgreSQL 17 | 127.0.0.1 端口 55432 | 数据库与本地用户均为 next_emp，使用 next-emp_postgres-data 命名卷 |
| Redis 7 | 127.0.0.1 端口 56379 | 临时缓存，128 MiB 上限，允许淘汰，未配置持久化 |

根目录 `.env` 包含容器密码和端口。应用从 `apps/web/.env` 读取 `DATABASE_URL`、`REDIS_URL`。已有环境变量和 `apps/web/.env.local` 优先，执行迁移前务必确认目标数据库。两个生成文件权限为 0600。生成脚本保留已有文件，端口或密码变更时要同步两处配置，已初始化的 PostgreSQL 数据卷还需要在数据库内同步修改密码。外部数据库请直接提供连接变量并执行 `npm run db:migrate`，需要能够安装 pg_trgm 扩展。线上请使用独立的运行账号和迁移账号，不要复用本地容器的管理权限。

`docker compose ps` 查看健康状况，`npm run db:stop` 停止两项服务。再次执行 `npm run db:setup` 即可启动。避免使用删除数据卷的命令。Drizzle ORM 运行在 Next.js 进程内，每个进程的连接池上限为 10。修改 [schema.ts](../apps/web/src/server/db/schema.ts) 后执行 `npm run db:generate`，审查生成的 SQL，随代码保留迁移和元数据，再运行 `npm run db:migrate`。

## 已有 SQLite 项目切换

导入器适用于包含成员管理和验证器功能的 14 表旧版数据库。源文件为 `apps/web/.data/workspace.sqlite`，自定义目录由 `EMP_DATA_DIR` 指定。验证器使用原目录的 `totp.key` 或相同的 `EMP_TOTP_KEY`。单独保管原密钥，所有实例必须使用同一个密钥。

1. 保留原代码、数据库和密钥，停止所有旧版写入进程。先启动依赖和创建空表，暂不启动 Next.js 或初始化账号。
2. 依次执行以下步骤，每一步成功后再继续。

```sh
npm run db:setup
npm run db:import -- --dry-run
npm run db:import
npm run db:import -- --verify
npm run dev
```

每次执行导入器会使用 SQLite 在线备份接口在原目录的 `backups/sqlite-时间戳/` 生成一致性快照，包含 WAL 中已提交的变更。脚本检查完整性、外键、表和字段、验证器密文，然后在锁定目标表的事务内分批导入。已有数据会阻止导入。原 ID 和会话有效期保持不变，用户外键改为 user_id，权限和恢复码摘要转换为 JSONB。脚本在提交前逐字段核对并重置序列。演练模式回滚事务，核对模式只比较两个库。核对应在恢复业务写入前完成。

切换后只有 PostgreSQL 接收写入。若切换失败且没有新写入，可停止新应用，使用旧版代码、原 SQLite 文件和原密钥恢复。若已经有新写入，需要先备份 PostgreSQL 并核对增量，直接回退到 SQLite 会丢失切换后的变更。

## 备份与恢复演练

在本机受保护的目录保存备份，密钥另存。以下命令使用新数据库验证恢复，保留原库。

```sh
umask 077
mkdir -p apps/web/.data/backups
dump="apps/web/.data/backups/next-emp-$(date +%Y%m%d-%H%M%S).dump"
docker compose exec -T postgres pg_dump -U next_emp -d next_emp -Fc > "$dump"
docker compose exec -T postgres createdb -U next_emp next_emp_restore
docker compose exec -T postgres pg_restore -U next_emp -d next_emp_restore --exit-on-error --no-owner < "$dump"
```

使用独立的恢复库检查账号、团队、角色、菜单、日志和加密数据后，再决定是否切换连接。Redis 只保存日志记录数，键按数据库、团队、最新日志和查询条件隔离，30 秒过期。连接失败时直接查询 PostgreSQL。

## 测试

使用本地 Compose 环境运行，数据库测试账号需要 CREATEDB 权限。除缓存测试外，下面的命令都会创建随机命名的独立测试数据库，并在结束时移除它。请勿对生产环境运行。

- `npm run test:migration` 覆盖错误密钥、演练回滚、跨批次导入、重复导入保护、字段比对和序列。
- `npm run test:cache` 覆盖命中、团队和版本隔离及 Redis 不可用时的回退。
- `npm run test:saas` 使用本机 Chrome 和端口 3311 执行注册、权限、成员、菜单、日志与二次验证等端到端测试。
- `npm run test:perf` 使用本机 Chrome 和端口 3379 测量不同人数的成员页，并验证搜索、分页和索引。浏览器加载取预热后三次中位数，HTTP 请求取五次中位数，单条 SQL 取七次中位数。结果仅反映本地测试环境。
