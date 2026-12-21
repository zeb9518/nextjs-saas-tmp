import { sessionKey, landingPage } from "@/server/workspace";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { cancelVerification, verifyLogin } from "@/app/auth";
import { challengeCookie, challengeUser } from "@/server/totp";
import { AuthLayout } from "@/features/auth/auth-layout";
import { SubmitButton } from "@/features/auth/credentials";
import { CodeField } from "@/features/auth/code-field";
import { ValidatedForm } from "@/components/validated-form";
import { Button } from "@/components/ui/button";

export default async function Verify() {
  const token = (await cookies()).get(challengeCookie)?.value;
  if (!token || !(await challengeUser(token)))
    redirect((await landingPage(await sessionKey())) ? "/?add=1&error=expired" : "/?error=expired");
  return (
    <AuthLayout>
      <div className="mb-5 space-y-2 sm:mb-8">
        <ShieldCheck className="mb-4 hidden size-9 sm:block" aria-hidden />
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">二次验证</h1>
        <p className="text-muted-foreground">
          打开 Google Authenticator，输入 Next Emp 的动态验证码。请在 5 分钟内完成验证。
        </p>
      </div>
      <ValidatedForm save={verifyLogin} className="grid gap-4 sm:gap-6">
        <CodeField allowRecovery large />
        <SubmitButton verify />
      </ValidatedForm>
      <form action={cancelVerification} className="mt-5 text-center">
        <Button type="submit" variant="link" className="text-muted-foreground">
          返回登录
        </Button>
      </form>
    </AuthLayout>
  );
}
