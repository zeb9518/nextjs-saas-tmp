import { guard } from "@/server/workspace";
export default async function Overview() {
  await guard("overview");
  return (
    <div className="grid min-h-[65svh] place-items-center text-sm text-muted-foreground">
      功能待建设
    </div>
  );
}
