import { globSync, readFileSync } from "node:fs";
const forbidden =
  /<(button|select|textarea|label|fieldset|legend|table|input|dialog|progress|meter)\b([^>]*)>/g;
for (const path of globSync("src/**/*.tsx")) {
  if (path.startsWith("src/components/ui/")) continue;
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(forbidden)) {
    if (match[1] === "input" && /\btype\s*=\s*['"]hidden['"]/.test(match[2])) continue;
    console.error(
      path,
      source.slice(0, match.index).split("\n").length,
      "请使用 shadcn/ui 组件替代",
      match[1],
    );
    process.exitCode = 1;
  }
  if (/\b(?:alert|confirm|prompt)\s*\(/.test(source)) {
    console.error(path, "请使用 shadcn/ui 对话框");
    process.exitCode = 1;
  }
}
