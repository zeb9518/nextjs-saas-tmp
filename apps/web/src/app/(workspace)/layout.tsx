import { guard, navigation, shouldIntroduce, teams } from "@/server/workspace";

import { Authenticator } from "@/features/settings/components/authenticator";
import { cookies } from "next/headers";
import { Workspace } from "@/components/layout/workspace";
export const metadata = { robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const c = await guard();
  const [firstLogin, list, groups] = await Promise.all([
    shouldIntroduce(c.id),
    teams(c.id),
    navigation(c),
  ]);
  return (
    <Workspace
      teams={list}
      managed={!!c.managed}
      teamId={c.team}
      role={c.roleName}
      login={c.login}
      name={c.memberName ?? c.name}
      groups={groups}
      defaultOpen={(await cookies()).get("sidebar_state")?.value !== "false"}
    >
      {children}
      {firstLogin && <Authenticator enabled={false} intro />}
    </Workspace>
  );
}
