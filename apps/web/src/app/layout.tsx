import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { Shell } from "@/components/shell";
import { AccountGate } from "@/components/account";

export const metadata = { title: { default: "Overview · DevOrbit", template: "%s · DevOrbit" } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="dark" disableTransitionOnChange>
          <AccountGate><Shell>{children}</Shell></AccountGate>
        </ThemeProvider>
      </body>
    </html>
  );
}
