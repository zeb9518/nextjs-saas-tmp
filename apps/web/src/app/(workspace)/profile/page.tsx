import { db } from "@/server/db";
import { invites as i, teams as t, roles as r } from "@/server/db/schema";
import { eq, and } from "drizzle-orm";
import { Input } from "@/components/ui/input";
import { UserCog, KeyRound, Users, Mail } from "lucide-react";
import { Main, PageHeading } from "@/components/layout/main";
import { ContentSection } from "@/features/settings/components/content-section";
import { Authenticator } from "@/features/settings/components/authenticator";
import { SidebarNav } from "@/features/settings/components/sidebar-nav";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";

import { Label } from "@/components/ui/label";
import { guard, teams } from "@/server/workspace";
import { hasAuthenticator } from "@/server/totp";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { FieldInput } from "@/components/validated-form";

export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; tab?: string }>;
}) {
  const c = await guard();
  const [invites, teamList, enabled] = await Promise.all([
    db
      .select({ id: t.id, name: t.name, role: r.name })
      .from(i)
      .innerJoin(t, eq(i.team, t.id))
      .innerJoin(r, and(eq(r.id, i.role), eq(r.team, i.team)))
      .where(eq(i.user, c.id)),
    teams(c.id),
    hasAuthenticator(c.id),
  ]);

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
    <Main
      fixed
      className="max-md:grid max-md:grid-cols-[1fr_auto] max-md:grid-rows-[auto_auto_minmax(0,1fr)]"
    >
      <PageHeading title="个人中心" desc="管理个人资料、账号安全与团队邀请。" />
      {denied && (
        <Alert variant="destructive" className="col-span-2 row-start-2 mt-2">
          <AlertDescription>当前角色无权访问该页面，请联系团队所有者。</AlertDescription>
        </Alert>
      )}
      <Separator className="my-2 hidden md:block lg:my-6 [@media(max-height:760px)]:my-2" />
      <div className="contents flex-1 flex-col overflow-hidden md:flex lg:flex-row lg:gap-12">
        <aside className="col-start-2 row-start-1 lg:w-1/5">
          <SidebarNav selected={selected.href} items={items} />
        </aside>
        <div
          className="col-span-2 row-start-3 mt-3 flex w-full min-w-0 overflow-y-hidden py-1 md:mt-0 md:px-1"
          key={selected.href}
        >
          {tab === "teams" ? (
            <ContentSection
              title="我的团队"
              desc={c.managed ? "当前账号由所属团队管理。" : "切换工作空间，或创建一个独立团队。"}
            >
              <div className="space-y-5">
                {teamList.map((t) => (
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
                {!c.managed && (
                  <WorkForm
                    team={c.team}
                    op="create"
                    className="flex items-start gap-2 border-t pt-5"
                  >
                    <FieldInput
                      required
                      aria-label="新团队名称"
                      data-required="请输入新团队名称"
                      name="name"
                      placeholder="新团队名称"
                      maxLength={64}
                    />
                    <WorkSubmit>创建团队</WorkSubmit>
                  </WorkForm>
                )}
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
            <ContentSection title="账号安全" desc="更改二次验证或密码后，其他设备需要重新登录。">
              <div>
                <Authenticator enabled={enabled} />
                <Separator className="my-5" />
                <WorkForm team={c.team} op="password" className="space-y-4">
                  <h4 className="flex items-center gap-2 font-medium">
                    <KeyRound className="size-4" aria-hidden />
                    修改密码
                  </h4>
                  <Label className="grid gap-2">
                    当前密码
                    <FieldInput
                      type="password"
                      autoComplete="current-password"
                      name="old"
                      data-required="请输入当前密码"
                      required
                    />
                  </Label>
                  <Label className="grid gap-2">
                    新密码
                    <FieldInput
                      type="password"
                      autoComplete="new-password"
                      placeholder="至少 12 个字符"
                      minLength={12}
                      maxLength={256}
                      name="password"
                      data-required="请输入新密码"
                      required
                    />
                  </Label>
                  <WorkSubmit>更新密码</WorkSubmit>
                </WorkForm>
              </div>
            </ContentSection>
          ) : (
            <ContentSection title="个人资料" desc="更新你的显示名称，查看登录账号和当前团队。">
              <WorkForm
                team={c.team}
                op="profile"
                className="space-y-4 lg:space-y-8 [@media(max-height:760px)]:space-y-4"
              >
                <div className="grid gap-2">
                  <Label htmlFor="display-name">显示名称</Label>
                  <FieldInput
                    id="display-name"
                    data-required="请输入显示名称"
                    name="name"
                    required
                    maxLength={64}
                    defaultValue={c.name}
                  />
                  <p className="wrap-anywhere text-sm text-muted-foreground">
                    {c.memberName
                      ? `你在当前团队的姓名为「${c.memberName}」，由团队单独设置。`
                      : "团队成员将在成员列表中看到这个名称。"}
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
