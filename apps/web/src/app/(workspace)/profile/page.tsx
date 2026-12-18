import { UserCog, KeyRound, Users, Mail } from "lucide-react";
import { Main } from "@/components/layout/main";
import { ContentSection } from "@/features/settings/components/content-section";
import { SidebarNav } from "@/features/settings/components/sidebar-nav";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";

import { Label } from "@/components/ui/label";
import { guard, rows, teams, type Team } from "@/server/workspace";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { Input } from "@/components/ui/input";

export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; tab?: string }>;
}) {
  const c = await guard();
  const invites = rows<Team & { role: string }>(
    "SELECT t.id,t.name,r.name role FROM invites i JOIN teams t ON i.team=t.id JOIN roles r ON r.id=i.role AND r.team=i.team WHERE i.user=?",
    c.id,
  );

  const { tab, denied } = await searchParams;
  const items = [
    { title: "个人资料", href: "/profile", icon: <UserCog size={18} /> },
    { title: "账号安全", href: "/profile?tab=security", icon: <KeyRound size={18} /> },
    { title: "我的团队", href: "/profile?tab=teams", icon: <Users size={18} /> },
    {
      title: invites.length ? "团队邀请 (" + invites.length + ")" : "团队邀请",
      href: "/profile?tab=invites",
      icon: <Mail size={18} />,
    },
  ];
  const selected = items.find((i) => i.href === "/profile?tab=" + tab) ?? items[0];
  return (
    <Main fixed>
      <div className="space-y-0.5">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">个人中心</h1>
        <p className="text-muted-foreground">管理个人资料、账号安全与团队邀请。</p>
      </div>
      {denied && (
        <Alert variant="destructive">
          <AlertDescription>当前角色无权访问该页面，请联系团队所有者。</AlertDescription>
        </Alert>
      )}
      <Separator className="my-4 lg:my-6" />
      <div className="flex flex-1 flex-col space-y-2 overflow-hidden lg:flex-row lg:space-y-0 lg:space-x-12">
        <aside className="top-0 lg:sticky lg:w-1/5">
          <SidebarNav selected={selected.href} items={items} />
        </aside>
        <div className="flex w-full min-w-0 overflow-y-hidden p-1" key={selected.href}>
          {tab === "teams" ? (
            <ContentSection title="我的团队" desc="切换工作空间，或创建一个独立团队。">
              <div className="space-y-5">
                {teams(c.id).map((t) => (
                  <WorkForm
                    key={t.id}
                    team={c.team}
                    id={t.id}
                    op="switch"
                    className="flex min-h-9 items-center justify-between gap-2"
                  >
                    <span>{t.name}</span>
                    {t.id === c.team ? (
                      <span className="text-muted-foreground">当前 · {c.roleName}</span>
                    ) : (
                      <WorkSubmit variant="outline">切换</WorkSubmit>
                    )}
                  </WorkForm>
                ))}
                <WorkForm team={c.team} op="create" className="flex gap-2 border-t pt-5">
                  <Input required name="name" placeholder="新团队名称" maxLength={64} />
                  <WorkSubmit>创建团队</WorkSubmit>
                </WorkForm>
              </div>
            </ContentSection>
          ) : tab === "invites" ? (
            <ContentSection title="团队邀请" desc="接受邀请后将切换到相应团队。">
              <div className="space-y-5">
                {!invites.length && <p>暂无待处理的团队邀请</p>}
                {invites.map((t) => (
                  <WorkForm
                    key={t.id}
                    team={c.team}
                    op="accept"
                    id={t.id}
                    className="flex items-center justify-between"
                  >
                    <span>
                      {t.name} · {t.role}
                    </span>
                    <WorkSubmit>接受邀请</WorkSubmit>
                  </WorkForm>
                ))}
              </div>
            </ContentSection>
          ) : tab === "security" ? (
            <ContentSection title="账号安全" desc="更新密码后，其他设备的登录会话将失效。">
              <WorkForm team={c.team} op="password" className="space-y-8">
                <Label className="grid gap-2">
                  当前密码
                  <Input type="password" autoComplete="current-password" name="old" required />
                </Label>
                <Label className="grid gap-2">
                  新密码
                  <Input
                    type="password"
                    autoComplete="new-password"
                    placeholder="至少 12 个字符"
                    minLength={12}
                    maxLength={256}
                    name="password"
                    required
                  />
                </Label>
                <WorkSubmit>更新密码</WorkSubmit>
              </WorkForm>
            </ContentSection>
          ) : (
            <ContentSection title="个人资料" desc="更新你的显示名称，查看登录账号和当前团队。">
              <WorkForm team={c.team} op="profile" className="space-y-8">
                <div className="grid gap-2">
                  <Label htmlFor="display-name">显示名称</Label>
                  <Input
                    id="display-name"
                    name="name"
                    required
                    maxLength={64}
                    defaultValue={c.name}
                  />
                  <p className="text-sm text-muted-foreground">
                    团队成员将在成员列表中看到这个名称。
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="account">登录账号</Label>
                  <Input id="account" readOnly value={c.login} className="bg-muted/30" />
                  <p className="text-sm text-muted-foreground">登录账号创建后不可修改。</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="current-team">当前团队</Label>
                  <Input id="current-team" readOnly value={c.teamName} className="bg-muted/30" />
                  <p className="text-sm text-muted-foreground">当前 · {c.roleName}</p>
                </div>
                <WorkSubmit>保存资料</WorkSubmit>
              </WorkForm>
            </ContentSection>
          )}
        </div>
      </div>
    </Main>
  );
}
