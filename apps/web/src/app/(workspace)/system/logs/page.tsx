import { guard, rows, one } from "@/server/workspace";
import { Page } from "@/components/manage";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
  TableHead,
  TableHeader,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import Link from "next/link";
import { PageSize } from "./page-size";

type Entry = { id: number; actor: string; event: string; details: string; at: number };
const date = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  dateStyle: "medium",
  timeStyle: "medium",
  hour12: false,
});
export default async function Logs({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; size?: string }>;
}) {
  const c = await guard("logs"),
    params = await searchParams;
  const q = String(params.q ?? "").trim(),
    size = [10, 20, 50].find((n) => n === Number(params.size)) ?? 10;
  const where =
    "FROM logs WHERE team=?" +
    (q ? " AND instr(lower(actor || ' ' || event || ' ' || details),lower(?))>0" : "");
  const args = q ? [c.team, q] : [c.team];
  const total = one<{ n: number }>("SELECT count(*) n " + where, ...args)!.n;
  const pages = Math.max(1, Math.ceil(total / size)),
    page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const entries = rows<Entry>(
    "SELECT * " + where + " ORDER BY id DESC LIMIT ? OFFSET ?",
    ...args,
    size,
    (page - 1) * size,
  );
  function jump(to: number, label: string, icon: React.ReactNode) {
    return to < 1 || to > pages ? (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {icon}
      </Button>
    ) : (
      <Button asChild variant="outline" size="icon">
        <Link
          aria-label={label}
          href={"?" + new URLSearchParams({ q, size: String(size), page: String(to) })}
        >
          {icon}
        </Link>
      </Button>
    );
  }
  return (
    <Page title="操作日志" desc="查看当前团队的关键操作，时间按北京时间显示。">
      <form className="flex gap-2" key={q}>
        <Input
          name="q"
          defaultValue={q}
          className="max-w-xs"
          placeholder="搜索操作人、操作或详情"
          aria-label="搜索日志"
        />
        <input type="hidden" name="size" value={size} />
        <Button variant="outline">
          <Search />
          搜索
        </Button>
        {q && (
          <Button asChild variant="ghost">
            <Link href="/system/logs">重置</Link>
          </Button>
        )}
      </form>
      <div className="rounded-lg border overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              {["操作人", "操作", "详情", "时间"].map((h) => (
                <TableHead className="px-4" key={h}>
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="px-4 py-3 font-medium">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="grid size-8 place-items-center rounded-full bg-muted text-xs"
                      aria-hidden
                    >
                      {e.actor.slice(0, 1).toUpperCase()}
                    </span>
                    {e.actor}
                  </span>
                </TableCell>
                <TableCell className="px-4">
                  <Badge variant="secondary">{e.event}</Badge>
                </TableCell>
                <TableCell className="min-w-40 max-w-md px-4 break-all whitespace-normal text-muted-foreground">
                  {e.details || "—"}
                </TableCell>
                <TableCell className="px-4 tabular-nums text-muted-foreground">
                  {date.format(e.at)}
                </TableCell>
              </TableRow>
            ))}
            {!entries.length && (
              <TableRow>
                <TableCell colSpan={4} className="h-28 text-center text-muted-foreground">
                  暂无匹配的记录
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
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
    </Page>
  );
}
