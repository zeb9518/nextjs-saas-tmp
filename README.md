# Next Emp

Next.js 16 多团队起手项目。Bun Workspaces 管理 apps/web 和 packages/ui。界面移植自 [Shadcn Admin](https://github.com/satnaing/shadcn-admin/tree/de00d9a)。许可见 LICENSE 和 LICENSE.shadcn-admin。

## 本地启动

准备 Node 24 和已启动的 Docker Compose v2。Compose 管理 PostgreSQL 17 和 Redis 7，Next.js 在本机运行。首次启动在仓库根目录执行以下命令。**已有 SQLite 数据时先按[迁移指南](docs/postgresql.md)导入，核对通过再启动应用。**

```sh
npx --yes bun@1.4.5 install --frozen-lockfile
npm run db:setup
npm run db:seed
npm run dev
```

打开 [本地应用](http://localhost:3000)，可以直接注册。`db:setup` 生成本地连接配置、启动容器并应用 Drizzle 迁移。`db:seed` 读取 apps/web/.env.local 的 LOGIN_USER、LOGIN_SALT 和 LOGIN_HASH，只在账号不存在时创建，未配置时跳过。后续请在个人中心修改密码，修改会使其他会话失效。会话有效期 8 小时。

## 多账号登录

点击右上角或侧栏头像，选择「添加账号」。完成登录和必要的二次验证后，点击头像即可切换到其他已登录账号。每个浏览器配置文件最多同时保留 10 个账号，各自保留当前团队和原会话到期时间。切换账号会同步刷新其他工作区标签页，建议先保存编辑内容。

「退出当前账号」只结束当前账号的会话，登录页可继续选择其他已登录账号。共用电脑请逐个退出。

## Google Authenticator 二次验证

首次登录时会弹出可选的二次验证引导。选择「立即绑定」，或点击「暂时跳过」继续使用密码登录。引导只显示一次，之后可点击头像进入「账号安全 → 开启二次验证」，也可从个人中心进入。

在手机上从 [App Store](https://apps.apple.com/app/google-authenticator/id388497605) 或 [Google Play](https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2) 安装 Google Authenticator。在 App 里点「+」扫描网页上的绑定二维码。如果正在用同一部手机浏览网页，可展开手动输入选项，复制设置密钥，选择基于时间的验证码。回到网页输入 6 位动态验证码即可绑定，无需再次输入密码。请妥善保存仅显示一次的 8 组恢复码。

绑定后，先验证密码，再在 5 分钟内输入动态验证码。每个验证码只能用一次，刚绑定或刚登录后请等待下一组数字。连续验证失败 5 次后暂停 5 分钟。手机丢失时，可用一组恢复码登录，再用当前密码和另一组恢复码关闭二次验证，然后重新绑定。开启或关闭二次验证会注销其他设备。

服务端首次生成二维码时，会在数据目录自动创建 `totp.key`，用于加密验证器密钥。也可以在首次绑定前将 `EMP_TOTP_KEY` 设为 32 个随机字节的十六进制表示（64 个字符）。备份和迁移时请将原加密密钥与数据库分开保管，直接更换或丢失密钥会导致已绑定的动态验证码无法验证。

## 团队与权限

1. 注册后自动拥有一个团队。左上角可切换团队，[个人中心](docs/admin-profile.png)分为个人资料、账号安全、我的团队和团队邀请。团队管理包含团队成员、角色管理、团队设置。系统设置包含菜单管理和操作日志。
2. 在[角色管理](docs/admin-roles.png)配置页面和操作权限。新建团队内置管理员、成员和审计员，默认分别拥有全部可配置权限、仪表盘访问权、仪表盘及日志访问权。所有者拥有全部权限。角色管理员不能修改自己的角色或授予自己没有的权限。
3. 成员和待接受邀请共用服务端分页，默认每页 20 条，可以按姓名或账号搜索。在「团队成员」添加或邀请成员时选择角色，之后可在操作栏点「编辑」修改姓名和角色。小屏幕上的操作收在「…」中。无法通过成员列表管理自己或团队所有者。已有角色不会自动获得新增权限，所有者可在「角色管理」中分别授予编辑成员姓名、分配角色、重置成员密码、启用或禁用成员等权限。
   - 团队专用账号改名会同步更新其个人资料。受邀成员改名仅在当前团队生效，不影响个人资料和其他团队。登录账号保持不变。
   - 「添加成员」创建仅用于当前团队的账号。创建和重置时密码框初始为空，可自行输入 12 至 256 个字符，或点击「生成密码」获得包含大小写字母、数字和符号的 20 位随机密码。关闭成功弹窗前请复制并妥善交付密码。重置会注销所有设备，保留 Google Authenticator 绑定。
   - 成员列表显示 Google Authenticator 绑定状态。拥有「解绑 Google Authenticator」权限的管理员可在团队专用账号的操作栏选择「解绑验证器」。确认后，该成员的所有设备退出登录，原动态验证码、恢复码和正在进行的二次验证一并失效。成员可用密码登录后在个人中心重新绑定。受邀个人账号的验证器由本人管理。
   - 「邀请成员」向已有个人账号发送站内邀请，对方在个人中心接受后加入。个人账号可加入多个团队，只有本人可以修改密码。
   - 禁用会立即终止成员在当前团队的会话，重新启用后保留原角色。移除受邀成员只解除当前团队关系。移除团队专用账号需要确认，确认后会永久删除该账号及验证器绑定。
4. 菜单管理可设置分组、页面名称和显隐。恢复默认设置仅重置当前团队的菜单配置，保留角色权限。拖动分组或组内菜单会自动保存。也可聚焦拖动手柄，按空格开始，用方向键调整，再按空格保存。隐藏只影响侧栏，撤销页面权限需要修改角色。个人中心始终开放给已登录用户。
5. 服务端在 src/server/workspace.ts 读取当前会话、成员关系和角色。各页面通过 guard 校验访问权。POST /api/workspace 在事务中校验团队、角色、操作及目标对象。团队变更与日志同事务保存，[操作日志](docs/admin-logs.png)支持搜索与服务端分页，可选每页 10、20、50 条。

## 数据与验证

PostgreSQL 保存全部业务数据，Drizzle ORM 负责查询和版本化迁移。Redis 缓存日志搜索计数，失联时回退至 PostgreSQL。`EMP_DATA_DIR` 默认对应 `apps/web/.data`，保留验证器密钥和旧库快照。不要提交 `.data` 和 `.env*`。详见[配置、迁移与备份](docs/postgresql.md)。公网部署前需配置 HTTPS、登录注册限流、数据备份和日志保留策略。

[仪表盘](docs/admin-home.png)只显示“功能待建设”。[成员管理](docs/admin-members.png)和[菜单管理](docs/admin-menus.png)提供成员与导航配置。

外观设置提供侧栏布局和方向配置，明暗模式切换保留圆形展开动画。[深色模式预览](docs/admin-dark.png)

## 组件规范

使用 React 19、TypeScript 7、Tailwind CSS 4 和 shadcn/ui。组件配置在 apps/web/components.json，采用 new-york、Radix UI、Lucide 图标和本地 Inter 字体。业务页通过 @/components/ui 引入组件，Button 和工具函数通过 @emp/ui 共享。表单使用 Checkbox、Select、Switch、Input、Label、Dialog 等组件，确认操作使用 AlertDialog。npm run lint 会检查业务 TSX 中常见的原生控件和浏览器对话框，豁免隐藏字段和组件实现目录。

运行 npm run typecheck 和 npm run lint 检查代码。npm run test:saas 会构建项目，使用本机 Chrome、3311 端口和临时数据库执行双账号端到端测试。测试结束后自动关闭测试服务器并清理临时库。`npm run test:migration` 验证旧库导入，`npm run test:cache` 验证缓存和降级，`npm run test:perf` 运行本地性能测试。

## 开发文档

[迁移前代码审查报告](docs/code-review.md) · [架构与模块路由](docs/architecture.md)
