import * as stylex from "@stylexjs/stylex";
import { Cable, Terminal } from "lucide-react";
import { Suspense, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, Outlet, useLocation } from "react-router";
import { version } from "../../package.json";
import { Button } from "../components/ui/button";
import { SidebarProvider, useSidebar } from "../components/ui/sidebar";
import { TooltipProvider } from "../components/ui/tooltip";
import type { RootState } from "../store";
import { AppSidebar } from "./AppSidebar";
import { WindowNavigation } from "./WindowNavigation";
import { persistPreferences, setSidebar } from "./preferencesSlice";
import { shell } from "./shellStyles";
import { useWorkbenchAppearance } from "./useWorkbenchAppearance";

export function AppShell() {
  const preferences = useSelector((state: RootState) => state.preferences);
  const dispatch = useDispatch();
  const { enabled, percent } = preferences.translucency;
  useWorkbenchAppearance(preferences.theme, preferences.themeTransition, enabled ? percent : 0);
  useEffect(() => { persistPreferences(preferences); }, [preferences]);

  return <TooltipProvider>
    <SidebarProvider className="h-dvh min-h-0 flex-col overflow-hidden bg-sidebar text-foreground"
      open={preferences.sidebar === "expanded"}
      onOpenChange={open => dispatch(setSidebar(open ? "expanded" : "collapsed"))}>
      <Button variant="outline" size="sm" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        onClick={() => document.getElementById("workbench-content")?.focus()}>跳到主内容</Button>
      <Workspace />
      <StatusBar />
    </SidebarProvider>
  </TooltipProvider>;
}

function Workspace() {
  const { isMobile, setOpenMobile } = useSidebar();
  const location = useLocation();
  useEffect(() => { setOpenMobile(false); }, [isMobile, location.key, setOpenMobile]);
  return <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
    <AppSidebar />
    <div className="m-1 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-background md:m-1.5 md:ml-0">
      <Suspense fallback={<p role="status" className="flex-1 bg-background p-4">正在打开页面…</p>}><Outlet /></Suspense>
    </div>
  </div>;
}

function StatusBar() {
  const connected = useSelector((state: RootState) => state.remote.connections.filter(item => item.connected).length);
  return <footer data-slot="workbench-status" aria-label="工作台状态" {...stylex.props(shell.status)}>
    <WindowNavigation />
    <span title="本地工作区" {...stylex.props(shell.statusItem)}><Terminal size={13} aria-hidden="true" />
      <span className="max-[359px]:sr-only">本地工作区</span></span>
    <Button render={<Link to="/remote?tab=connections" />} nativeButton={false} variant="link" size="xs" className="text-sidebar-foreground">
      <Cable aria-hidden="true" />演示连接 · {connected}
    </Button>
    <span {...stylex.props(shell.version)}>v{version}</span>
  </footer>;
}
