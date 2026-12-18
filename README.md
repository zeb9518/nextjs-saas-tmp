# Next Emp

Next.js 16 多团队起手项目。Bun Workspaces 管理 apps/web 和 packages/ui。界面移植自 [Shadcn Admin](https://github.com/satnaing/shadcn-admin/tree/de00d9a)。许可见 LICENSE 和 LICENSE.shadcn-admin。

## 本地启动

使用 Node 24，在仓库根目录执行。

```sh
npx --yes bun@1.4.5 install --frozen-lockfile
npm run dev
```

打开 http://localhost:3000 。可以直接注册。已有 apps/web/.env.local 的 LOGIN_USER、LOGIN_SALT 和 LOGIN_HASH 只用于首次创建对应账户。后续请在个人中心修改密码，修改会使其他会话失效。会话有效期 8 小时。

## 团队与权限

1. 注册后自动拥有一个团队。左上角可切换团队，[个人中心](docs/admin-profile.png)分为个人资料、账号安全、我的团队和团队邀请。团队管理包含团队成员、角色管理、团队设置。系统设置包含菜单管理和操作日志。
2. 在[角色管理](docs/admin-roles.png)配置页面和操作权限。新建团队内置管理员、成员和审计员，默认分别拥有全部可配置权限、仪表盘访问权、仪表盘及日志访问权。所有者拥有全部权限。角色管理员不能修改自己的角色或授予自己没有的权限。
3. 在团队成员页面按已注册账号发送站内邀请并选择角色。对方在个人中心接受后加入。移除成员会终止该成员当前使用这个团队的会话。
4. 菜单管理可设置分组、页面名称和显隐。恢复默认设置仅重置当前团队的菜单配置，保留角色权限。拖动分组或组内菜单会自动保存。也可聚焦拖动手柄，按空格开始，用方向键调整，再按空格保存。隐藏只影响侧栏，撤销页面权限需要修改角色。个人中心始终开放给已登录用户。
5. 服务端在 src/server/workspace.ts 读取当前会话、成员关系和角色。各页面通过 guard 校验访问权。POST /api/workspace 在事务中校验团队、角色、操作及目标对象。团队变更与日志同事务保存，[操作日志](docs/admin-logs.png)支持搜索与服务端分页，可选每页 10、20、50 条。

## 数据与验证

数据库默认位于 apps/web/.data/workspace.sqlite，使用 Node 内置 SQLite 和 WAL。可用 EMP_DATA_DIR 指向持久目录。不要提交 .data 或 .env.local。当前适合单机使用。公网部署前需配置 HTTPS、登录注册限流、数据备份和日志保留策略。

[仪表盘](docs/admin-home.png)只显示“功能待建设”。[成员管理](docs/admin-members.png)和[菜单管理](docs/admin-menus.png)提供成员与导航配置。

外观设置提供侧栏布局和方向配置，明暗模式切换保留圆形展开动画。[深色模式预览](docs/admin-dark.png)

## 组件规范

使用 React 19、TypeScript 7、Tailwind CSS 4 和 shadcn/ui。组件配置在 apps/web/components.json，采用 new-york、Radix UI、Lucide 图标和本地 Inter 字体。业务页通过 @/components/ui 引入组件，Button 和工具函数通过 @emp/ui 共享。表单使用 Checkbox、Select、Switch、Input、Label、Dialog 等组件，确认操作使用 AlertDialog。npm run lint 会检查业务 TSX 中常见的原生控件和浏览器对话框，豁免隐藏字段和组件实现目录。

运行 npm run typecheck 和 npm run lint 检查代码。npm run test:saas 会构建项目，使用本机 Chrome、3311 端口和临时数据库执行双账号端到端测试。测试结束后自动关闭测试服务器并清理临时库。

## 开发文档

[代码审查报告](docs/code-review.md) · [架构与模块路由](docs/architecture.md)
