import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthLayout } from "@/features/auth/auth-layout";
import { PasswordField, SubmitButton } from "@/features/auth/credentials";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CircleAlert } from "lucide-react";
import { login, currentUser } from "./auth";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; register?: string }>;
}) {
  if (await currentUser()) redirect("/dashboard");
  const { register, error } = await searchParams;
  const signup = !!register;
  return (
    <AuthLayout>
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{signup ? "创建账号" : "欢迎回来"}</h1>
        <p className="text-muted-foreground">
          {signup ? "注册后将自动创建你的团队。" : "登录 Next Emp，进入团队工作空间。"}
        </p>
      </div>
      <form key={signup ? "register" : "login"} action={login} className="grid gap-6">
        <input type="hidden" name="mode" value={signup ? "register" : "login"} />
        <div className="grid gap-2.5">
          <Label htmlFor="user">账号</Label>
          <Input
            id="user"
            name="user"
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
        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>
              {signup ? "账号已存在或格式不正确，请检查账号和密码。" : "账号或密码错误，请重试。"}
            </AlertDescription>
          </Alert>
        )}
        <SubmitButton signup={signup} />
      </form>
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
