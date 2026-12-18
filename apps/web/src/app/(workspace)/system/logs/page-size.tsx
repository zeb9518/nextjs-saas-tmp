"use client";
import { useRouter } from "next/navigation";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectContent,
} from "@/components/ui/select";
export function PageSize({ size, q }: { size: number; q: string }) {
  const router = useRouter();
  return (
    <Select
      value={String(size)}
      onValueChange={(value) => router.push("?" + new URLSearchParams({ size: value, q }))}
    >
      <SelectTrigger aria-label="每页条数">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {[10, 20, 50].map((n) => (
          <SelectItem key={n} value={String(n)}>
            每页 {n} 条
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
