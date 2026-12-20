import { guard, navigation, one, sessionKey, teams } from "@/server/workspace";
import { hasAuthenticator } from "@/server/totp";
import { Authenticator } from "@/features/settings/components/authenticator";
import { cookies } from "next/headers";
import { Workspace } from "@/components/layout/workspace";
export const metadata = { robots: { index: false, follow: false } };
export default async function Layout({ children }: { children: React.ReactNode }) {
  const c = await guard();
  const firstLogin = one(
    "SELECT 1 FROM totp_intros WHERE user=? AND session=?",
    c.id,
    await sessionKey(),
  );
  return (
    <Workspace
      teams={teams(c.id)}
      managed={!!c.managed}
      teamId={c.team}
      role={c.roleName}
      login={c.login}
      name={c.memberName ?? c.name}
      groups={navigation(c)}
      defaultOpen={(await cookies()).get("sidebar_state")?.value !== "false"}
    >
      {children}
      {!!firstLogin && !hasAuthenticator(c.id) && <Authenticator enabled={false} intro />}
    </Workspace>
  );
}
