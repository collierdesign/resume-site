import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Nav } from "./components/Nav";
import { ConfigProvider, useConfig } from "./lib/useConfig";
import Home from "./pages/Home";
import { CursorAura } from "./components/CursorAura";

const Admin = lazy(() => import("./pages/Admin"));
const Resume = lazy(() => import("./pages/Resume"));

/** 把可配置的站点标题同步到浏览器标签页（document.title） */
function TitleSync() {
  const cfg = useConfig();
  useEffect(() => {
    document.title = cfg.site?.title || cfg.profile?.name || "Starle 林夏";
  }, [cfg.site?.title, cfg.profile?.name]);
  return null;
}

export default function App() {
  return (
    <ConfigProvider>
      <BrowserRouter>
        <TitleSync />
        <CursorAura />
        <Routes>
          <Route
            path="/admin"
            element={
              <Suspense fallback={<p role="status" className="p-6">正在加载管理后台…</p>}>
                <Admin />
              </Suspense>
            }
          />
          <Route
            path="/resume"
            element={
              <>
                <Nav />
                <Suspense fallback={<p role="status" className="p-6">正在加载简历…</p>}>
                  <Resume />
                </Suspense>
              </>
            }
          />
          <Route
            path="/*"
            element={
              <>
                <Nav />
                <Home />
              </>
            }
          />
        </Routes>
      </BrowserRouter>
    </ConfigProvider>
  );
}
