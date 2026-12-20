import { guard } from "@/server/workspace";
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

import { Pagination, SearchForm } from "@/components/list-controls";
import { logPage, type SearchParams } from "@/server/lists";
const date = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  dateStyle: "medium",
  timeStyle: "medium",
  hour12: false,
});

export default async function Logs({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const c = await guard("logs");
  const data = await logPage(c.team, await searchParams);
  const { entries } = data;
  return (
    <Page title="操作日志" desc="查看当前团队的关键操作，时间按北京时间显示。">
      <SearchForm q={data.q} size={data.size} />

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
      <Pagination {...data} />
    </Page>
  );
}
