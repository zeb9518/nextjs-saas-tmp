import { Logo } from "@/assets/logo";
import { ThemeSwitch } from "@/components/theme-switch";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col px-6 py-5 sm:p-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Logo aria-hidden className="size-5" />
          </span>
          Next Emp
        </div>
        <ThemeSwitch />
      </header>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-5 sm:py-12 sm:pb-20">
        {children}
      </div>
    </main>
  );
}
