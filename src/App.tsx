import { useEffect, useState } from "react";
import { Activity, ArrowDownRight, Bell, BookOpen, Boxes, Check, ChevronDown, CircleHelp, Cloud, CloudCog, Copy, Database, Gauge, GitCompareArrows, LayoutDashboard, LoaderCircle, Menu, Plus, Save, Server, Settings2, ShieldCheck, Sparkles, X } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const API = import.meta.env.VITE_API_URL || "";
type Workload = { trafficCurve: number[]; storageGb: number; dataTransferGb: number; userCount: number; osControl: boolean; campusOnly: boolean; dataSetGb: number };
type LineItem = { model: string; deployment: string; compute: number; storage: number; transfer: number; total: number; capacity: number; notes: string };
type Result = { estimate: { currency: string; periodDays: number; recommended: string; serviceModel: string; reason: string; deploymentModel: string; deploymentReason: string; assumptions: string[]; lines: LineItem[] }; elasticity: { points: { hour: number; demand: number; instancesNeeded: number; fixedInstances: number; servingInstances: number; wastePercent: number; breachHours: number; breachAt: number | null }[]; fixedHours: number; elasticHours: number; fixedCost: number; elasticCost: number; saved: number; savingsPercent: number; breachHours: number }; systemParameters: { targetUtilization: number; minimumInstances: number; scaleUpDelayHours: number; monthHours: number } };
type Scenario = { id: number; name: string; input: Workload; result: Result; created_at?: string };
const initial: Workload = { trafficCurve: [30,24,20,18,22,35,70,110,145,180,195,210,220,205,190,180,200,235,255,230,180,120,75,45], storageGb: 250, dataTransferGb: 500, userCount: 80, osControl: false, campusOnly: false, dataSetGb: 120 };
const currency = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const templates: Record<string, number[]> = {
  "Campus ERP": [30,24,20,18,22,35,70,110,145,180,195,210,220,205,190,180,200,235,255,230,180,120,75,45],
  "Food delivery": [24,18,14,12,16,30,68,100,94,86,92,120,155,160,145,148,190,245,310,285,210,130,70,40],
  "Steady API": Array.from({ length: 24 }, (_, i) => Math.round(85 + 10 * Math.sin(i / 24 * Math.PI * 2))),
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || body.error || `Request failed (${response.status})`);
  return body as T;
}

export default function App() {
  const sharedId = window.location.pathname.match(/^\/scenario\/(\d+)/)?.[1];
  const [workload, setWorkload] = useState(initial);
  const [result, setResult] = useState<Result | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [tab, setTab] = useState("Overview");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareResults, setCompareResults] = useState<Scenario[] | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [shareScenario, setShareScenario] = useState<Scenario | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (sharedId) {
          const { scenario } = await request<{ scenario: Scenario }>(`/api/scenarios/${sharedId}`);
          if (!alive) return;
          setShareScenario(scenario); setWorkload(scenario.input); setResult(scenario.result); setTab("Overview"); return;
        } else {
          try {
            const { scenarios: list } = await request<{ scenarios: Scenario[] }>("/api/scenarios");
            if (alive) setScenarios(list);
          } catch (e) {
            if (alive) setError("Cost estimates are ready. To save and compare scenarios, connect a Neon PostgreSQL DATABASE_URL in Vercel.");
          }
        }
        const value = await request<Result>("/api/estimate", { method: "POST", body: JSON.stringify(initial) });
        if (alive) setResult(value);
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : "Could not connect to the CloudWise API."); }
    })();
    return () => { alive = false; };
  }, [sharedId]);

  const runEstimate = async (next = workload) => {
    setBusy(true); setError(""); setSaved(false);
    try { const value = await request<Result>("/api/estimate", { method: "POST", body: JSON.stringify(next) }); setResult(value); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not calculate this workload."); }
    finally { setBusy(false); }
  };
  const patch = <K extends keyof Workload>(key: K, value: Workload[K]) => setWorkload((w) => ({ ...w, [key]: value }));
  const chooseTemplate = (name: string) => { const next = { ...workload, trafficCurve: templates[name] }; setWorkload(next); void runEstimate(next); };
  const saveScenario = async () => {
    const name = window.prompt("Name this saved scenario", "Campus student portal");
    if (!name?.trim()) return;
    setSaving(true); setError("");
    try { const data = await request<{ scenario: Scenario }>("/api/scenarios", { method: "POST", body: JSON.stringify({ name: name.trim(), input: workload }) }); setScenarios((items) => [data.scenario, ...items]); setSaved(true); }
    catch (e) { setError("Could not save this scenario. Add a Neon PostgreSQL DATABASE_URL to the Vercel project, then try again."); }
    finally { setSaving(false); }
  };
  const compare = async () => {
    if (compareIds.length !== 2) return;
    try { const data = await request<{ scenarios: Scenario[] }>(`/api/scenarios/compare?${compareIds.map((id) => `id=${id}`).join("&")}`); setCompareResults(data.scenarios); setTab("Compare"); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not compare scenarios."); }
  };
  const toggleCompare = (id: number) => setCompareIds((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < 2 ? [...ids, id] : [ids[1], id]);
  const nav = ["Overview", "Workload", "Scenarios", "How we decide"];
  const total = result?.estimate.lines.find((x) => x.model === result.estimate.recommended)?.total ?? 0;
  const avgReq = Math.round(workload.trafficCurve.reduce((a, b) => a + b, 0) / 24);

  return <div className="shell">
    <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
      <div className="brand"><div className="brand-mark"><CloudCog size={21}/></div><span>cloudwise</span><button className="mobile-close" onClick={() => setMobileMenu(false)}><X size={18}/></button></div>
      <div className="workspace-switch"><div className="workspace-icon">CW</div><div><b>CloudWise workspace</b><small>Free student plan</small></div><ChevronDown size={15}/></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{nav.map((item) => <button key={item} className={`nav-item ${tab === item ? "active" : ""}`} onClick={() => { setTab(item); setMobileMenu(false); }}>
        {item === "Overview" ? <LayoutDashboard size={17}/> : item === "Workload" ? <Activity size={17}/> : item === "Scenarios" ? <Boxes size={17}/> : <BookOpen size={17}/>}<span>{item}</span>{item === "Scenarios" && <span className="nav-count">{scenarios.length}</span>}
      </button>)}
      <button className={`nav-item ${tab === "Compare" ? "active" : ""}`} onClick={() => { setTab("Compare"); setMobileMenu(false); }}><GitCompareArrows size={17}/><span>Compare scenarios</span></button>
      </nav>
      <div className="side-spacer"/>
      <div className="sidebar-note"><div className="note-icon"><ShieldCheck size={16}/></div><div><b>Simulation only</b><p>ABES fictional rate card. No cloud charges or account needed.</p></div></div>
      <div className="profile"><div className="avatar">CW</div><div><b>CloudWise user</b><small>Personal workspace</small></div><Settings2 size={17}/></div>
    </aside>
    {mobileMenu && <button className="scrim" aria-label="Close menu" onClick={() => setMobileMenu(false)}/>}
    <main className="main">
      <header className="topbar"><div className="head-left"><button className="hamburger" onClick={() => setMobileMenu(true)}><Menu size={19}/></button><span className="crumb">Workspace</span><span className="slash">/</span><b>{shareScenario ? shareScenario.name : tab}</b></div><div className="head-right"><span className="live-pill"><i/> All systems simulated</span><button className="icon-button" title="Notifications"><Bell size={17}/><i className="notification-dot"/></button><div className="top-avatar">CW</div></div></header>
      <div className="page">
        <div className="intro-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> CLOUD COST INTELLIGENCE</div><h1>{shareScenario ? shareScenario.name : tab === "Overview" ? "Your cloud, made clear." : tab}</h1><p className="subhead">{shareScenario ? "Shared read-only workload scenario." : tab === "Overview" ? "Model a workload. Find the right service model. Understand every rupee." : tab === "Workload" ? "Describe your workload and let CloudWise model the trade-offs." : tab === "Scenarios" ? "Keep workload estimates together and share a scenario by link." : tab === "Compare" ? "See how two saved workload scenarios differ side by side." : "A transparent recommendation, built from the ABES rate card and your inputs."}</p></div><div className="intro-actions"><button className="button secondary" onClick={() => { setTab("Workload"); document.getElementById("workload-card")?.scrollIntoView({ behavior: "smooth" }); }}><Settings2 size={16}/> Edit workload</button><button className="button primary" onClick={saveScenario} disabled={saving || !!sharedId}>{saving ? <LoaderCircle className="spin" size={16}/> : saved ? <Check size={16}/> : <Save size={16}/>} {saved ? "Scenario saved" : saving ? "Saving..." : "Save scenario"}</button></div></div>
        {error && <div className="alert"><CircleHelp size={17}/><span>{error}</span><button onClick={() => setError("")}><X size={16}/></button></div>}
        <section className="metric-grid">
          <Metric icon={<WalletIcon/>} label="RECOMMENDED MONTHLY COST" value={result ? currency(total) : "—"} helper={result ? `${result.estimate.recommended} · 30-day estimate` : "Calculating workload..."} tone="indigo"/>
          <Metric icon={<Gauge size={18}/>} label="PEAK WORKLOAD" value={`${Math.max(...workload.trafficCurve).toLocaleString()} req/s`} helper={`${avgReq.toLocaleString()} req/s average across 24 hours`} tone="blue"/>
          <Metric icon={<ArrowDownRight size={19}/>} label="ELASTICITY SAVINGS" value={result ? currency(result.elasticity.saved) : "—"} helper={result ? `${result.elasticity.savingsPercent}% vs provisioned for peak` : "Comparing capacity plans"} tone="green"/>
          <Metric icon={<Server size={18}/>} label="SLA BREACH HOURS" value={result ? String(result.elasticity.breachHours).padStart(2, "0") : "—"} helper={`With ${result?.systemParameters.scaleUpDelayHours ?? 1}-hour scale-up delay`} tone="amber"/>
        </section>
        {(tab === "Overview" || tab === "Workload") && <>
          <div className="content-grid">
            <section className="card chart-card"><div className="card-heading"><div><h2>Elasticity, by the hour</h2><p>Capacity needed versus provisioning for the peak</p></div><span className="range-chip"><Activity size={13}/> 24 hours</span></div>
              <div className="chart-legend"><span><i className="legend-indigo"/> Scale with demand</span><span><i className="legend-gray"/> Fixed at peak</span><span className="breach-legend"><i/> Scale-up delay breach</span><span className="delay-chip">{result?.systemParameters.scaleUpDelayHours ?? 1}h scale-up delay</span></div>
              {result ? <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={result.elasticity.points} margin={{ top: 12, right: 8, left: -23, bottom: 0 }}><defs><linearGradient id="needFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#5b5df0" stopOpacity={.22}/><stop offset="100%" stopColor="#5b5df0" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#edf0f6" vertical={false}/><XAxis dataKey="hour" tickFormatter={(h) => `${String(h).padStart(2,"0")}:00`} tickLine={false} axisLine={false} tick={{ fill: "#949bb0", fontSize: 10 }} interval={3}/><YAxis tickLine={false} axisLine={false} tick={{ fill: "#949bb0", fontSize: 10 }} allowDecimals={false}/><Tooltip labelFormatter={(h) => `${String(h).padStart(2,"0")}:00`} formatter={(v, name) => [v, name === "instancesNeeded" ? "Elastic instances" : name === "breachAt" ? "Serving instances (breach)" : "Fixed instances"]} contentStyle={{ border: "1px solid #e9ebf3", borderRadius: 10, boxShadow: "0 8px 24px #17233f12", fontSize: 12 }}/><Area type="monotone" dataKey="instancesNeeded" stroke="#5b5df0" strokeWidth={2.5} fill="url(#needFill)"/><Line type="stepAfter" dataKey="fixedInstances" stroke="#aeb5c5" strokeWidth={1.6} strokeDasharray="5 5" dot={false}/><Line type="linear" dataKey="breachAt" stroke="transparent" dot={{ fill: "#df6f6a", stroke: "white", strokeWidth: 1.5, r: 3 }} activeDot={{ r: 4 }} name="Scale-up delay breach"/></ComposedChart></ResponsiveContainer></div> : <Loading/>}
              <div className="chart-foot"><span><i className="legend-indigo"/>Peak-sized plan: <b>{result?.elasticity.fixedHours ?? "—"} instance-hours</b></span><span>Elastic plan: <b>{result?.elasticity.elasticHours ?? "—"} instance-hours</b></span><span>Avg waste: <b>{result ? `${(result.elasticity.points.reduce((n,p) => n + p.wastePercent, 0) / 24).toFixed(1)}%` : "—"}</b></span></div>
            </section>
            <section className="card recommendation-card"><div className="card-heading"><div><h2>Our recommendation</h2><p>Matched to the workload you described</p></div><div className="spark-icon"><Sparkles size={17}/></div></div>
              {result ? <><div className="recommended-model"><div className="model-icon"><Cloud size={19}/></div><div><small>BEST FIT · SERVICE MODEL</small><h3>{result.estimate.serviceModel}</h3></div><span className="match-score">Best fit</span></div><p className="reason">{result.estimate.reason}</p><div className="deployment-rec"><span>DEPLOYMENT MODEL · {result.estimate.recommended}</span><b>{result.estimate.deploymentModel}</b><p>{result.estimate.deploymentReason}</p></div><div className="fit-list"><Fit ok={!workload.osControl && !workload.campusOnly} text="Managed operations match"/><Fit ok={workload.campusOnly || workload.osControl} text="Campus residency / OS control"/><Fit ok={Math.max(...workload.trafficCurve) <= 500} text="Fits your peak capacity profile"/></div><button className="text-button" onClick={() => setTab("How we decide")}>See how we decide <span>→</span></button></> : <Loading/>}
            </section>
          </div>
          <section className="card costs-card"><div className="card-heading cost-heading"><div><h2>30-day cost comparison</h2><p>ABES Cloud rate card · compute, storage and transfer shown separately</p></div><span className="currency-chip">₹ INR <ChevronDown size={13}/></span></div>
            {result && <><div className="cost-layout"><div className="cost-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={result.estimate.lines} margin={{ top: 8, right: 5, left: 0, bottom: 0 }}><CartesianGrid stroke="#edf0f6" vertical={false}/><XAxis dataKey="model" tickLine={false} axisLine={false} tick={{ fill: "#858da3", fontSize: 10 }} interval={0}/><YAxis tickLine={false} axisLine={false} tick={{ fill: "#9aa1b2", fontSize: 10 }} tickFormatter={(v) => v >= 1000 ? `${(v/1000).toFixed(0)}k` : String(v)}/><Tooltip formatter={(v) => currency(Number(v))} contentStyle={{ border: "1px solid #e9ebf3", borderRadius: 10, fontSize: 12 }}/><Area type="monotone" dataKey="compute" name="Compute" stackId="cost" stroke="#5b5df0" fill="#5b5df0" fillOpacity={.22}/><Area type="monotone" dataKey="storage" name="Storage" stackId="cost" stroke="#25a98a" fill="#25a98a" fillOpacity={.18}/><Area type="monotone" dataKey="transfer" name="Data transfer" stackId="cost" stroke="#f3a744" fill="#f3a744" fillOpacity={.2}/><Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11, color: "#7d859a" }}/></AreaChart></ResponsiveContainer></div>
              <div className="cost-table-wrap"><table className="cost-table"><thead><tr><th>OPTION</th><th>COMPUTE</th><th>STORAGE</th><th>TRANSFER</th><th>30-DAY TOTAL</th></tr></thead><tbody>{result.estimate.lines.map((line, i) => <tr key={`${line.model}-${line.deployment}`} className={line.model === result.estimate.recommended ? "highlight-row" : ""}><td><b>{line.model}</b><small>{line.deployment}</small></td><td>{currency(line.compute)}</td><td>{currency(line.storage)}</td><td>{currency(line.transfer)}</td><td><b>{currency(line.total)}</b>{i === 0 && <small>On-demand</small>}</td></tr>)}</tbody></table></div></div>
              <div className="assumption-row"><span><CircleHelp size={14}/> Simulation assumptions</span><p>{result.estimate.assumptions.join(" · ")}</p></div></>}
          </section>
          <div className="bottom-grid">
            <section className="card workload-card" id="workload-card"><div className="card-heading"><div><h2>Workload profile</h2><p>Inputs that drive your recommendation</p></div><span className="edit-label"><i/> LIVE INPUTS</span></div>
              <div className="template-row">{Object.keys(templates).map((t) => <button key={t} className="template-chip" onClick={() => chooseTemplate(t)}>{t}</button>)}</div>
              <div className="traffic-editor"><div><b>Hourly traffic curve</b><small>Requests per second · 24 points · peak {Math.max(...workload.trafficCurve).toLocaleString()}</small></div><div className="traffic-inputs">{workload.trafficCurve.map((value, i) => <label key={i}><span>{String(i).padStart(2,"0")}</span><input aria-label={`${String(i).padStart(2,"0")}:00 requests per second`} type="number" min="0" value={value} onChange={(e) => { const curve = [...workload.trafficCurve]; curve[i] = Math.max(0, Number(e.target.value)); patch("trafficCurve", curve); }}/></label>)}</div></div>
              <div className="input-grid"><Field label="Storage" suffix="GB" value={workload.storageGb} onChange={(n) => patch("storageGb", n)}/><Field label="Monthly data out" suffix="GB" value={workload.dataTransferGb} onChange={(n) => patch("dataTransferGb", n)}/><Field label="Active users" value={workload.userCount} onChange={(n) => patch("userCount", Math.max(1, n))}/><Field label="Dataset" suffix="GB" value={workload.dataSetGb} onChange={(n) => patch("dataSetGb", n)}/></div>
              <div className="toggle-row"><label><span><b>Operating system control</b><small>Requires VM-level access</small></span><input type="checkbox" checked={workload.osControl} onChange={(e) => patch("osControl", e.target.checked)}/><i/></label><label><span><b>Must stay on campus</b><small>Data residency constraint</small></span><input type="checkbox" checked={workload.campusOnly} onChange={(e) => patch("campusOnly", e.target.checked)}/><i/></label></div>
              <button className="button primary estimate-button" onClick={() => runEstimate()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <Sparkles size={16}/>} {busy ? "Recalculating..." : "Recalculate estimate"}</button>
            </section>
            <section className="card scenario-card"><div className="card-heading"><div><h2>Saved scenarios</h2><p>Stored in your CloudWise workspace</p></div><button className="circle-add" onClick={saveScenario} title="Save scenario"><Plus size={17}/></button></div>
              {scenarios.length ? <div className="scenario-list">{scenarios.slice(0, 4).map((s) => <div className="scenario-row" key={s.id}><div className="scenario-icon"><Database size={15}/></div><div className="scenario-info"><b>{s.name}</b><small>Peak {Math.max(...s.input.trafficCurve).toLocaleString()} req/s · {s.input.storageGb} GB</small></div><strong>{currency(s.result.estimate.lines.find((l) => l.model === s.result.estimate.recommended)?.total ?? 0)}</strong><button className="share-icon" title="Copy share link" onClick={() => { void navigator.clipboard?.writeText(`${location.origin}/scenario/${s.id}`); setSaved(true); }}><Copy size={14}/></button></div>)}</div> : <div className="empty-state"><div className="empty-icon"><Boxes size={20}/></div><b>Your scenarios will appear here</b><p>Save this workload to compare it later.</p><button className="text-button" onClick={saveScenario}>Save first scenario →</button></div>}
              {scenarios.length > 0 && <button className="text-button" onClick={() => setTab("Scenarios")}>View all scenarios <span>→</span></button>}
            </section>
          </div>
        </>}
        {tab === "Scenarios" && <section className="card full-card"><div className="card-heading"><div><h2>Your saved scenarios</h2><p>Persisted in PostgreSQL · shareable by URL</p></div><button className="button primary" onClick={saveScenario}><Plus size={16}/> Save current workload</button></div>{scenarios.length ? <div className="scenario-table">{scenarios.map((s) => <div className="scenario-row large" key={s.id}><button className={`compare-check ${compareIds.includes(s.id) ? "checked" : ""}`} onClick={() => toggleCompare(s.id)}>{compareIds.includes(s.id) && <Check size={13}/>}</button><div className="scenario-icon"><Database size={16}/></div><div className="scenario-info"><b>{s.name}</b><small>Peak {Math.max(...s.input.trafficCurve).toLocaleString()} req/s · {s.input.storageGb} GB storage</small></div><span className="model-tag">{s.result.estimate.recommended}</span><strong>{currency(s.result.estimate.lines.find((l) => l.model === s.result.estimate.recommended)?.total ?? 0)}<small>/ month</small></strong><button className="button secondary small-button" onClick={() => { location.href = `/scenario/${s.id}`; }}>Open scenario</button><button className="share-icon" title="Copy share URL" onClick={() => { void navigator.clipboard?.writeText(`${location.origin}/scenario/${s.id}`); setSaved(true); }}><Copy size={15}/></button></div>)}</div> : <Empty title="No saved scenarios yet" text="Build and save a workload estimate to see it here."/>}<div className="compare-bar"><div><GitCompareArrows size={17}/><span>{compareIds.length} of 2 selected for comparison</span></div><button className="button primary" disabled={compareIds.length !== 2} onClick={compare}>Compare selected <span>→</span></button></div></section>}
        {tab === "Compare" && <section className="card full-card"><div className="card-heading"><div><h2>Scenario comparison</h2><p>Compare monthly totals and workload assumptions side by side.</p></div></div>{compareResults?.length === 2 ? <div className="compare-grid">{compareResults.map((s) => <ComparePanel key={s.id} scenario={s}/>)}</div> : <Empty title="Choose two saved scenarios" text="Open Saved scenarios, select two workloads, then compare their service model, estimate and elasticity profile."/>}<button className="button secondary" onClick={() => setTab("Scenarios")}>Choose scenarios</button></section>}
        {tab === "How we decide" && <section className="card full-card"><div className="card-heading"><div><h2>Recommendation logic</h2><p>Rules are visible, deterministic and use the fictional ABES Cloud rate card.</p></div><span className="range-chip"><ShieldCheck size={14}/> Transparent by design</span></div><div className="rules-grid"><Rule icon={<ShieldCheck/>} number="01" title="Check campus and control needs" text="If data must stay on campus, or you need operating-system control, CloudWise recommends IaaS with a private cloud deployment."/><Rule icon={<Server/>} number="02" title="Check peak capacity and dataset size" text="If peak traffic exceeds 500 requests per second or the dataset is above 200 GB, the service recommendation shifts to IaaS Large."/><Rule icon={<CloudCog/>} number="03" title="Select a deployment model" text="Campus or OS-control needs map to private cloud. A large dataset plus a high peak maps to hybrid. More than 500 users maps to community. Other workloads map to public cloud."/><Rule icon={<Gauge/>} number="04" title="Provision to the 70% target" text={`Instance count is the ceiling of peak requests per second divided by ${Math.round((result?.systemParameters.targetUtilization ?? .7) * 100)}% of instance capacity, with at least ${result?.systemParameters.minimumInstances ?? 1} instance.`}/><Rule icon={<Activity/>} number="05" title="Account for scale-up delay" text={`The simulator waits ${result?.systemParameters.scaleUpDelayHours ?? 1} hour for a new instance to serve requests. Traffic over capacity already serving that hour counts as an SLA breach.`}/><Rule icon={<Database/>} number="06" title="Show every cost component" text={`The ${result?.estimate.periodDays ?? 30}-day cost is split into compute, storage and outbound transfer. Reserved IaaS gets 40% off but is charged for all ${result?.systemParameters.monthHours ?? 720} hours.`}/></div><div className="ratecard"><div><h3>ABES fictional rate card</h3><p>No external price lookup. No real cloud resources are created.</p></div><div className="rate-pills"><span>IaaS Small <b>₹4/hour</b></span><span>IaaS Medium <b>₹8/hour</b></span><span>IaaS Large <b>₹16/hour</b></span><span>PaaS <b>₹6/hour</b></span><span>SaaS <b>₹150/user</b></span><span>Storage <b>₹2/GB-mo</b></span><span>Data out <b>₹5/GB</b></span></div></div></section>}
        <footer className="footer"><span><span className="footer-mark"><Cloud size={13}/></span> CloudWise <i/> ABES Engineering College · Cloud Hackathon 2026</span><span>Powered by a fictional rate card <span className="footer-sep">·</span> No real cloud cost incurred</span></footer>
      </div>
    </main>
  </div>;
}
function WalletIcon() { return <span className="wallet-symbol">₹</span>; }
function Metric({ icon, label, value, helper, tone }: { icon: React.ReactNode; label: string; value: string; helper: string; tone: string }) { return <div className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><span className="metric-label">{label}</span><b className="metric-value">{value}</b><span className="metric-helper">{helper}</span></div>; }
function Field({ label, value, suffix, onChange }: { label: string; value: number; suffix?: string; onChange: (value: number) => void }) { return <label className="field"><span>{label}</span><div><input type="number" min="0" value={value} onChange={(e) => onChange(Number(e.target.value))}/>{suffix && <small>{suffix}</small>}</div></label>; }
function Fit({ ok, text }: { ok: boolean; text: string }) { return <div className="fit-row"><span className={ok ? "fit-check" : "fit-muted"}>{ok ? <Check size={12}/> : <X size={12}/>}</span>{text}</div>; }
function Loading() { return <div className="loading"><LoaderCircle className="spin" size={20}/><span>Calculating the workload...</span></div>; }
function Empty({ title, text }: { title: string; text: string }) { return <div className="empty-state spacious"><div className="empty-icon"><Boxes size={22}/></div><b>{title}</b><p>{text}</p></div>; }
function Rule({ icon, number, title, text }: { icon: React.ReactNode; number: string; title: string; text: string }) { return <div className="rule-card"><div className="rule-icon">{icon}</div><small>RULE {number}</small><h3>{title}</h3><p>{text}</p></div>; }
function ComparePanel({ scenario }: { scenario: Scenario }) { const recommended = scenario.result.estimate.lines.find((x) => x.model === scenario.result.estimate.recommended); return <div className="compare-panel"><div className="compare-panel-head"><span className="scenario-icon"><Database size={16}/></span><div><b>{scenario.name}</b><small>{scenario.result.estimate.serviceModel} · {scenario.result.estimate.deploymentModel}</small></div></div><div className="compare-total"><small>RECOMMENDED 30-DAY TOTAL · {scenario.result.estimate.recommended}</small><b>{currency(recommended?.total ?? 0)}</b></div><div className="compare-facts"><span>Peak traffic <b>{Math.max(...scenario.input.trafficCurve).toLocaleString()} req/s</b></span><span>Storage <b>{scenario.input.storageGb} GB</b></span><span>Outbound transfer <b>{scenario.input.dataTransferGb} GB</b></span><span>Elasticity savings <b>{currency(scenario.result.elasticity.saved)}</b></span><span>Scale-up delay breaches <b>{scenario.result.elasticity.breachHours} hours</b></span></div><p className="compare-reason">{scenario.result.estimate.reason} {scenario.result.estimate.deploymentReason}</p></div>; }
