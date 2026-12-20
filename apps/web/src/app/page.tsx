import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthLayout } from "@/features/auth/auth-layout";
import { PasswordField, SubmitButton } from "@/features/auth/credentials";
import { Label } from "@/components/ui/label";
import { FieldInput, ValidatedForm } from "@/components/validated-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CircleAlert } from "lucide-react";
import { landingPage, sessionKey } from "@/server/workspace";
import { login } from "./auth";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; register?: string }>;
}) {
  const destination = await landingPage(await sessionKey());
  if (destination) redirect(destination);
  const { register, error } = await searchParams;
  const signup = !!register;
  return (
    <AuthLayout>
      <div className="mb-5 space-y-1 sm:mb-8 sm:space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {signup ? "创建账号" : "欢迎回来"}
        </h1>
        <p className="text-muted-foreground">
          {signup ? "注册后将自动创建你的团队。" : "登录 Next Emp，进入团队工作空间。"}
        </p>
      </div>
      <ValidatedForm
        key={signup ? "register" : "login"}
        save={login}
        className="grid gap-4 sm:gap-6"
      >
        <input type="hidden" name="mode" value={signup ? "register" : "login"} />
        <div className="grid gap-2.5 has-[[aria-invalid=true]]:[&>p]:hidden">
          <Label htmlFor="user">账号</Label>
          <FieldInput
            id="user"
            name="user"
            data-required="请输入账号"
            className="h-11"
            placeholder="请输入账号"
            autoComplete="username"
            required
            maxLength={64}
            aria-describedby={signup ? "user-help" : undefined}
          />
          {signup && (
            <p className="text-sm text-muted-foreground" id="user-help">
              可用字母、数字、点、下划线和短横线。
            </p>
          )}
        </div>
        <PasswordField signup={signup} />
        {error === "expired" && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>二次验证已过期，请重新登录。</AlertDescription>
          </Alert>
        )}
        <SubmitButton signup={signup} />
      </ValidatedForm>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        {signup ? "已有账号？" : "还没有账号？"}
        <Link
          href={signup ? "/" : "/?register=1"}
          className="ms-1 font-medium text-foreground underline underline-offset-4"
        >
          {signup ? "去登录" : "注册新账号"}
        </Link>
      </p>
    </AuthLayout>
  );
}
