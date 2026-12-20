import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import Link from "next/link";
import { PageSize } from "./page-size";

type Nav = { page: number; pages: number; total: number; size: number; q: string };
export function Pagination({ page, pages, total, size, q }: Nav) {
  function jump(to: number, label: string, icon: React.ReactNode) {
    return to < 1 || to > pages ? (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {icon}
      </Button>
    ) : (
      <Button asChild variant="outline" size="icon">
        <Link
          prefetch={false}
          aria-label={label}
          href={"?" + new URLSearchParams({ q, size: String(size), page: String(to) })}
        >
          {icon}
        </Link>
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-4 pb-4 text-sm">
      <span className="mr-auto text-muted-foreground">共 {total} 条记录</span>
      <PageSize size={size} q={q} />
      <span>
        第 {page} / {pages} 页
      </span>
      <div className="flex gap-2">
        {jump(page === 1 ? 0 : 1, "首页", <ChevronsLeft />)}
        {jump(page - 1, "上一页", <ChevronLeft />)}
        {jump(page + 1, "下一页", <ChevronRight />)}
        {jump(page === pages ? 0 : pages, "末页", <ChevronsRight />)}
      </div>
    </div>
  );
}
export function SearchForm({
  q,
  size,
  members = false,
}: {
  q: string;
  size: number;
  members?: boolean;
}) {
  return (
    <form className="flex gap-2" key={q}>
      <Input
        name="q"
        defaultValue={q}
        className="max-w-xs"
        maxLength={128}
        placeholder={members ? "搜索姓名或账号" : "搜索操作人、操作或详情"}
        aria-label={members ? "搜索成员" : "搜索日志"}
      />
      <input type="hidden" name="size" value={size} />
      <Button variant="outline">
        <Search />
        搜索
      </Button>
      {q && (
        <Button asChild variant="ghost">
          <Link href={members ? "/team/members" : "/system/logs"}>重置</Link>
        </Button>
      )}
    </form>
  );
}
