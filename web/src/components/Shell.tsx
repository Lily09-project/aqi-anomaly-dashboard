import { DeskBoot } from "./Desk";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { useDataset, useRoute } from "../app/hooks";
import { formatDay } from "../lib/format";
import { routeToHash, type Route } from "../lib/router";
import { Icon } from "./Icon";
import { InstallHint } from "./InstallHint";
import { PageTools } from "./PageTools";
import { PageGuide } from "./PageGuide";
import { PAGE_ICON } from "./pageIcons";
import { ThemeToggle } from "./ThemeToggle";
import "./Shell.css";

const SOURCE_URL = "https://github.com/Lily09-project/aqi-anomaly-dashboard";

interface NavItem { route: Route; label: string; short: string; match: Route["name"][] }

/** Phones keep these four in the tab bar; the other pages open from "更多". */
const MOBILE_PRIMARY = new Set<Route["name"]>(["home", "map", "days", "planner"]);

/** Pages grouped by the question they answer; the icon helps a first-time reader choose. */
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "現在", items: [
    { route: { name: "home" }, label: "空品總覽", short: "總覽", match: ["home", "station"] },
    { route: { name: "map" }, label: "空品地圖", short: "地圖", match: ["map"] },
    { route: { name: "days" }, label: "哪天適合出門", short: "哪天", match: ["days"] },
    { route: { name: "commute" }, label: "我的通勤", short: "通勤", match: ["commute"] },
    { route: { name: "planner" }, label: "兩地規劃", short: "規劃", match: ["planner"] },
  ] },
  { group: "分析", items: [
    { route: { name: "propagation" }, label: "時序關聯", short: "時序", match: ["propagation"] },
    { route: { name: "anomalies" }, label: "異常事件", short: "異常", match: ["anomalies"] },
    { route: { name: "whatif" }, label: "情境模擬", short: "情境", match: ["whatif"] },
  ] },
  { group: "可信度", items: [
    { route: { name: "model" }, label: "模型監控", short: "模型", match: ["model"] },
    { route: { name: "accuracy" }, label: "預報準不準", short: "準不準", match: ["accuracy"] },
    { route: { name: "data" }, label: "資料可信度", short: "可信度", match: ["data"] },
  ] },
];
const SECONDARY = NAV.flatMap(({ items }) => items).filter((item) => !MOBILE_PRIMARY.has(item.route.name));

export function Shell({ children }: { children: ReactNode }) {
  const [route] = useRoute();
  const provenance = useDataset("provenance.json");
  const simulated = provenance.status === "ready" ? provenance.data.is_simulated : null;
  const modelled = provenance.status === "ready" && provenance.data.is_model_estimate === true;
  // The phone "更多" menu overlays the page, so it closes like a menu: on Esc (focus returns to its toggle),
  // on a tap outside it, and after a link is chosen.
  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (more.current?.open && !more.current.contains(event.target as Node)) more.current.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !more.current?.open) return;
      event.preventDefault();
      more.current.open = false;
      more.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  const navLink = (item: NavItem) => (
    <a href={routeToHash(item.route)} aria-current={item.match.includes(route.name) ? "page" : undefined}>
      <span className="nav-no" aria-hidden="true">
        <Icon name={PAGE_ICON[item.route.name]} />
      </span>
      <span className="nav-label">{item.label}</span>
      <span className="nav-short" aria-hidden="true">{item.short}</span>
    </a>
  );

  return (
    <>
      {/* Hash routing owns the URL fragment, so "#main" would be read as a page named "main" when the link is opened in
          a new tab. Point at the current page instead; a plain click moves focus to <main> without navigating. */}
      <a className="skip-link" href={routeToHash(route)} onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        跳到主要內容
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <a className="brand" href={routeToHash({ name: "home" })}>
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-text">
              <strong>台灣空氣實驗室</strong>
              <span>Taiwan Air Lab</span>
            </span>
          </a>
          <nav aria-label="主要頁面" className="site-nav">
            <ul>
              {NAV.map(({ group, items }) => (
                <Fragment key={group}>
                  <li className="nav-title" aria-hidden="true">{group}</li>
                  {items.map((item) => (
                    <li key={item.label} className={MOBILE_PRIMARY.has(item.route.name) ? undefined : "nav-desktop-only"}>{navLink(item)}</li>
                  ))}
                </Fragment>
              ))}
              <li className="nav-more">
                <details key={route.name} ref={more}>
                  <summary data-current={SECONDARY.some((item) => item.match.includes(route.name)) || undefined}>
                    <span className="nav-no" aria-hidden="true"><Icon name="more" /></span>
                    更多
                  </summary>
                  <ul onClick={(event) => {
                    const link = (event.target as Element).closest("a");
                    if (!link || !more.current) return;
                    more.current.open = false;
                    // Choosing the page that is already open navigates nowhere, so hand focus back to the toggle.
                    if (link.href === window.location.href && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                      event.preventDefault();
                      more.current.querySelector("summary")?.focus();
                    }
                  }}>
                    {SECONDARY.map((item) => <li key={item.label}>{navLink(item)}</li>)}
                  </ul>
                </details>
              </li>
            </ul>
          </nav>
          <div className="site-tools">
            {simulated !== null && (
              <a className="data-badge" href={routeToHash({ name: "data" })} data-simulated={simulated} data-testid="data-badge">
                <Icon name="database" size={14} />
                {modelled ? "CAMS 模型估算" : simulated ? "測試資料" : "資料快照"}
              </a>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <p className="footer-brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-text">
              <strong>台灣空氣實驗室</strong>
              <span>Taiwan Air Lab</span>
            </span>
          </p>
          <p className="footer-note">
            {provenance.status === "ready" && (
              <>
                資料期間 {formatDay(provenance.data.range.start)} 至 {formatDay(provenance.data.range.end)}
                {modelled
                  ? "（CAMS 模型原生約每 " + (provenance.data.native_temporal_resolution_hours ?? 3) + " 小時一筆、約 " + (provenance.data.spatial_resolution_km ?? 45) + " 公里網格；非測站實測）"
                  : provenance.data.is_simulated ? "（可重現的測試資料）" : "（公開資料快照）"}。
              </>
            )}
            本站不是即時空品服務，也不是官方預報；所有預測與機率皆為分析示範，健康決策請以環境部即時資訊為準。
          </p>
          <p className="footer-links">
            <a href={routeToHash({ name: "data" })}>方法、限制與資料完整性 →</a>
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
              原始碼（GitHub）<span className="visually-hidden">（在新分頁開啟）</span>
            </a>
            <a href={`${SOURCE_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
              MIT 授權<span className="visually-hidden">（在新分頁開啟）</span>
            </a>
          </p>
          <DeskBoot /><InstallHint />
          <PageTools key={"tools"+routeToHash(route)} href={routeToHash(route)} />
          <PageGuide key={routeToHash(route)} />
        </div>
      </footer>
    </>
  );
}
