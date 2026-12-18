import "@fontsource-variable/inter/index.css";
import "@/styles/index.css";
import { ThemeProvider } from "next-themes";
import { DirectionProvider } from "@/context/direction-provider";
import { Toaster } from "@/components/ui/sonner";
export const metadata = { title: "Next Emp" };
export const viewport = { themeColor: "#fff" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="antialiased" style={{ fontFamily: "'Inter Variable', sans-serif" }}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <DirectionProvider>
            {children}
            <Toaster />
          </DirectionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
