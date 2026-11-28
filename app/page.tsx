"use client";
import { useEffect, useState } from "react";
import {
  Wifi,
  LayoutDashboard,
  Users,
  Package,
  Ticket,
  Router,
  Settings,
  LogOut,
  ArrowUpRight,
  Download,
  RefreshCw,
  Search,
  Activity,
  Wallet,
  ShieldCheck,
  ExternalLink,
  Check,
  Menu,
  X,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
const money = (v: number) => "KSh " + (v / 100).toLocaleString("en-KE");
const date = (v: string) =>
  new Date(v).toLocaleString("en-KE", {
    timeZone: "Africa/Nairobi",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
async function api(path: string, body?: any) {
  const r = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error);
  return d;
}
function exportCSV(name: string, items: any[]) {
  const keys = Object.keys(items[0] || {});
  const cell = (s: any) =>
    '"' +
    String(s ?? "")
      .replace(/^[=+@-]/, "'")
      .replaceAll('"', '""') +
    '"';
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        keys.map(cell).join(",") +
          "\n" +
          items.map((x) => keys.map((k) => cell(x[k])).join(",")).join("\n"),
      ],
      { type: "text/csv" },
    ),
  );
  a.download = name + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
}
const nav = [
  ["Overview", LayoutDashboard],
  ["Customers", Users],
  ["Packages", Package],
  ["Payments", Wallet],
  ["Vouchers", Ticket],
  ["Network", Router],
  ["Audit log", ShieldCheck],
  ["Settings", Settings],
] as const;
export default function Dashboard() {
  const [user, setUser] = useState<any>(undefined),
    [data, setData] = useState<any>(null),
    [page, setPage] = useState("Overview"),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [range, setRange] = useState(7),
    [edit, setEdit] = useState<any>(null),
    [codes, setCodes] = useState<string[]>([]),
    [mobile, setMobile] = useState(false),
    [pagination, setPagination] = useState(0);
  const reload = async () => setData(await api("admin/data"));
  useEffect(() => {
    api("me")
      .then((x) => setUser(x.admin))
      .catch((e) => setNotice(e.message));
  }, []);
  useEffect(() => {
    if (user) {
      reload().catch((e) => setNotice(e.message));
      const timer = setInterval(() => reload().catch(() => {}), 15000);
      return () => clearInterval(timer);
    }
  }, [user]);
  const act = async (path: string, body: any) => {
    setBusy(true);
    try {
      const d = await api(path, body);
      await reload();
      setNotice("Changes saved.");
      return d;
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (user === undefined)
    return <div className="loading">Loading your workspace…</div>;
  if (!user)
    return (
      <main className="login">
        <div className="login-art">
          <div className="brand">
            <Wifi /> Sokoni<span>WiFi</span>
          </div>
          <div>
            <span className="eyebrow">YOUR NETWORK. YOUR BUSINESS.</span>
            <h1>
              Good connections.
              <br />
              Great possibilities.
            </h1>
            <p>
              A calmer way to run your hotspot, serve your customers,
              <br />
              and keep your business moving.
            </p>
          </div>
          <small>Built for Kenya · KSh · Africa/Nairobi</small>
        </div>
        <form
          className="login-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const f = new FormData(e.currentTarget);
            try {
              setUser(await api("login", Object.fromEntries(f)));
              setNotice("");
            } catch (e) {
              setNotice((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <span className="badge">SOKONI WIFI</span>
          <h2>Welcome back</h2>
          <p>Sign in to your network workspace.</p>
          <label>
            Email address
            <input
              name="email"
              type="email"
              required
              defaultValue="adamkassimdusman@gmail.com"
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <button disabled={busy} className="primary">
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <p role="status">{notice}</p>
          <small>
            Authorized administrators only.
          </small>
          <a href="/portal">
            Open customer portal <ExternalLink size={14} />
          </a>
        </form>
      </main>
    );
  if (!data)
    return <div className="loading">Loading network data… {notice}</div>;
  const live = data.mode === "production";
  const paid = data.orders.filter((o: any) => o.status === "paid");
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Africa/Nairobi",
  });
  const revenueToday = paid
    .filter(
      (o: any) =>
        new Date(o.created_at).toLocaleDateString("en-CA", {
          timeZone: "Africa/Nairobi",
        }) === today,
    )
    .reduce((a: number, o: any) => a + o.amount_minor, 0);
  const active = data.sessions.filter((s: any) => s.status === "active");
  const trials = active.filter((s: any) => s.kind === "trial");
  const revenue = Array.from({ length: range }, (_, i) => {
    const d = new Date(Date.now() - (range - 1 - i) * 86400000);
    const key = d.toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
    return {
      day: d.toLocaleDateString("en-KE", {
        month: "short",
        day: "numeric",
        timeZone: "Africa/Nairobi",
      }),
      amount: paid
        .filter(
          (o: any) =>
            new Date(o.created_at).toLocaleDateString("en-CA", {
              timeZone: "Africa/Nairobi",
            }) === key,
        )
        .reduce((a: number, o: any) => a + o.amount_minor / 100, 0),
    };
  });
  const sessionTable = (all: any[]) => {
    const filtered = all.filter((x) =>
      JSON.stringify(x).toLowerCase().includes(search.toLowerCase()),
    );
    return (
      <>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Package</th>
                <th>Status</th>
                <th>Expires</th>
                <th>Speed</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered
                .slice(pagination * 10, pagination * 10 + 10)
                .map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="person">
                        <span className="avatar">
                          {s.device_id.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          Device {s.device_id.slice(0, 6)}
                          <small>{s.kind} access{live ? "" : " · simulated"}</small>
                        </div>
                      </div>
                    </td>
                    <td>{s.name}</td>
                    <td>
                      <span className={"status " + s.status}>
                        {s.blocked ? "Blocked" : s.status}
                      </span>
                    </td>
                    <td>{date(s.expires_at)}</td>
                    <td>
                      {s.download} / {s.upload} Mbps
                    </td>
                    <td>
                      <div className="actions">
                        {live ? <a href="/billing">Manage access</a> : <>
                        <button
                          disabled={busy}
                          onClick={() =>
                            act("admin/session", {
                              id: s.id,
                              action: "extend",
                              minutes: 60,
                            })
                          }
                        >
                          +1 hour
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            act("admin/session", {
                              id: s.id,
                              action: s.blocked ? "unblock" : "block",
                            })
                          }
                        >
                          {s.blocked ? "Unblock" : "Block"}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            act("admin/session", {
                              id: s.id,
                              action: "disconnect",
                            })
                          }
                        >
                          End
                        </button>
                        </>}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!filtered.length && (
            <div className="empty">
              <Users />
              <h3>Your first connection starts here</h3>
              <p>
                Activate a trial in the customer portal to see a real database
                record.
              </p>
              <a href="/portal">Open customer portal</a>
            </div>
          )}
        </div>
        <div className="pagination">
          <span>{filtered.length} sessions</span>
          <button
            disabled={!pagination}
            onClick={() => setPagination((p) => p - 1)}
          >
            Previous
          </button>
          <span>Page {pagination + 1}</span>
          <button
            disabled={(pagination + 1) * 10 >= filtered.length}
            onClick={() => setPagination((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </>
    );
  };
  return (
    <div className="shell">
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <a className="brand" href="/">
          <span className="brand-icon">
            <Wifi />
          </span>
          {data.settings.brand}
        </a>
        <div className="workspace">
          <span className="avatar">SW</span>
          <div>
            Main workspace<small>Single hotspot · Kenya</small>
          </div>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.filter(([title])=>!live || title!=="Vouchers").map(([title, Icon]) => (
            <button
              key={title}
              className={page === title ? "selected" : ""}
              onClick={() => {
                setPage(title);
                setSearch("");
                setPagination(0);
                setMobile(false);
              }}
            >
              <Icon size={19} />
              {title}
              {title === "Customers" && (
                <span className="nav-count">{active.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="network-mini">
            <span className={"status "+(live && data.network?.online ? "active":"pending")}>{live ? "Production billing" : "Simulation mode"}</span>
            <p>{live ? (data.network?.online ? "Live router reporting" : "Live agent not reporting") : "No live router connected"}</p>
            <small>{live ? "Actual router data only" : "Your network is unchanged."}</small>
          </div>
          <button
            className="account"
            onClick={async () => {
              await api("logout", {});
              setUser(null);
            }}
          >
            <span className="avatar">AD</span>
            <span>
              Administrator<small>Sign out</small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div>
            <button
              className="mobile-toggle"
              aria-label="Open menu"
              onClick={() => setMobile(!mobile)}
            >
              <Menu />
            </button>
            <span>Workspace</span>
            <span className="slash">/</span>
            <strong>{page}</strong>
          </div>
          <div className="top-right">
            <span className="locale">Africa/Nairobi</span>
            <a className="button" href="/portal" target="_blank">
              Customer portal <ExternalLink size={15} />
            </a>
            <span className="avatar">AD</span>
          </div>
        </header>
        <main className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">SOKONI WORKSPACE</div>
              <h1>
                {page === "Overview" ? "Your network, at a glance." : page}
              </h1>
              <p>
                {page === "Overview"
                  ? "A clear picture of your connections and your business."
                  : "Manage your hotspot with confidence."}
              </p>
            </div>
            <div className="actions">
              {page === "Overview" && (
                <select
                  aria-label="Date range"
                  value={range}
                  onChange={(e) => setRange(+e.target.value)}
                >
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                </select>
              )}
              <button disabled={busy} onClick={() => act("admin/sync", {})}>
                <RefreshCw size={16} /> Refresh
              </button>
            </div>
          </div>
          <div className="sim-banner">
            <ShieldCheck size={18} />
            <span>
              {live ? <><strong>Production workspace.</strong> Router-confirmed access and recorded payments only. {data.manualEnabled ? "Owner-verified billing enabled." : "Paid activation locked pending validation."} Online checkout unavailable.</> : <><strong>Safe testing environment.</strong> Payments and router access are simulated. All metrics come from your local database.</>}
            </span>
            <a href={live?"/billing":"/portal"}>
              {live?"Live billing":"Try the portal"} <ExternalLink size={14} />
            </a>
          </div>
          {notice && (
            <div className="toast" role="status">
              {notice}
              <button aria-label="Dismiss" onClick={() => setNotice("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {page === "Overview" && (
            <>
              <div className="stats">
                {[
                  [
                    "Today's revenue",
                    money(revenueToday),
                    live ? "Recorded, owner-verified receipts" : "Verified simulated payments",
                    Wallet,
                  ],
                  [
                    "Active sessions",
                    live ? (data.network?.online ? data.network.active_count : "—") : active.length,
                    live ? "Reported by physical router" : "Router authorizations · simulated",
                    Users,
                  ],
                  [
                    "Free trials",
                    live ? (data.network?.online ? data.network.trial_count : "—") : trials.length,
                    "Currently active trials",
                    Wifi,
                  ],
                  [
                    "Total customers",
                    data.devices.length,
                    live ? "Devices in live billing ledger" : "Recognized browser devices",
                    Activity,
                  ],
                ].map(([label, value, hint, Icon]: any) => (
                  <section className="stat" key={label}>
                    <div>
                      {label}
                      <Icon size={19} />
                    </div>
                    <strong>{value}</strong>
                    <small>{hint}</small>
                  </section>
                ))}
              </div>
              <div className="overview-grid">
                <section className="panel revenue">
                  <div className="panel-heading">
                    <div>
                      <h2>Revenue overview</h2>
                      <p>Collected payments across your network</p>
                    </div>
                    <span className="legend">Revenue (KSh)</span>
                  </div>
                  <div className="chart-total">
                    {money(
                      revenue.reduce(
                        (a: number, x: any) => a + x.amount * 100,
                        0,
                      ),
                    )}
                    <span>in the last {range} days</span>
                  </div>
                  <div className="chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={revenue}
                        margin={{ top: 15, right: 15, left: -20, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id="revenueFill"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor="#00876b"
                              stopOpacity={0.18}
                            />
                            <stop
                              offset="100%"
                              stopColor="#00876b"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="4 4"
                          vertical={false}
                          stroke="#e8eceb"
                        />
                        <XAxis
                          dataKey="day"
                          tickLine={false}
                          axisLine={false}
                          fontSize={12}
                          minTickGap={25}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          fontSize={12}
                          allowDecimals={false}
                        />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="amount"
                          stroke="#00876b"
                          fill="url(#revenueFill)"
                          strokeWidth={2.5}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>
                <section className="panel network-card">
                  <div className="panel-heading">
                    <h2>Network health</h2>
                    <Router size={20} />
                  </div>
                  <div className="router-illustration">
                    <Router size={66} strokeWidth={1.2} />
                  </div>
                  <h3>MikroTik hAP lite</h3>
                  <p>{live ? "Physical router · outbound agent" : "Target hardware · not yet discovered"}</p>
                  <span
                    className={
                      "status " +
                      (data.settings.router_online ? "active" : "expired")
                    }
                  >
                    {live ? "Router" : "Simulator"}{" "}
                    {data.settings.router_online ? "online" : "offline"}
                  </span>
                  <div className="network-details">
                    <div>
                      Pending jobs{" "}
                      <strong>
                        {
                          data.jobs.filter((j: any) => j.status === "pending")
                            .length
                        }
                      </strong>
                    </div>
                    <div>
                      {live ? "Last report" : "Firmware / IP"} <strong>{live && data.network?.seen_at ? date(data.network.seen_at) : "Not available"}</strong>
                    </div>
                    <div>
                      Physical throughput <strong>Unavailable</strong>
                    </div>
                  </div>
                  <button onClick={() => setPage("Network")}>
                    Manage network <ArrowUpRight size={16} />
                  </button>
                </section>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent connections</h2>
                    <p>Live entitlement state, refreshed every 15 seconds</p>
                  </div>
                  <button onClick={() => setPage("Customers")}>
                    View all customers
                  </button>
                </div>
                {sessionTable(data.sessions.slice(0, 5))}
              </section>
              <div className="bottom-note">
                <ShieldCheck size={15} /> No browsing history or traffic
                contents collected.<span>All times in Africa/Nairobi</span>
              </div>
            </>
          )}
          {page === "Customers" && (
            <section className="panel">
              <div className="panel-heading">
                <label className="search">
                  <Search size={17} />
                  <input
                    placeholder="Search devices, packages or status"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPagination(0);
                    }}
                  />
                </label>
                <button onClick={() => exportCSV("customers", data.sessions)}>
                  <Download size={16} /> Export CSV
                </button>
              </div>
              {sessionTable(data.sessions)}
            </section>
          )}
          {page === "Packages" && (
            <>
              <p>
                Changes apply to new purchases. Existing entitlements keep their
                original speed and expiry.
              </p>
              <div className="package-grid">
                {data.packages.map((p: any) => (
                  <section className="panel package" key={p.id}>
                    <span
                      className={"status " + (p.active ? "active" : "expired")}
                    >
                      {p.active ? "Available" : "Inactive"}
                    </span>
                    <h2>{p.name}</h2>
                    <strong>{money(p.price_minor)}</strong>
                    <p>
                      {p.minutes < 1440
                        ? p.minutes + " minutes"
                        : p.minutes / 1440 + " days"}{" "}
                      of access
                    </p>
                    <div className="package-detail">
                      <Wifi size={18} />
                      {p.download} Mbps download / {p.upload} Mbps upload
                    </div>
                    <div className="package-detail">
                      <Check size={18} /> Unlimited data · 1 browser device
                    </div>
                    <button onClick={() => setEdit(p)}>Edit package</button>
                  </section>
                ))}
              </div>
            </>
          )}
          {page === "Payments" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Payment transactions</h2>
                  <p>{live ? "Owner-reconciled payment records; online checkout is not available yet." : "Only an administrator can resolve simulated payments."}</p>
                  {live && <><a href="/billing">Open live billing</a> · <a href="/payhero-test">PayHero diagnostics</a></>}
                </div>
                <button onClick={() => exportCSV("payments", data.orders)}>
                  <Download size={16} /> Export CSV
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order / phone</th>
                      <th>Package</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>{live?"Receipt":"Receipt / simulation controls"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o: any) => (
                      <tr key={o.id}>
                        <td>
                          {o.id.slice(0, 8)}
                          <small>{o.phone}</small>
                        </td>
                        <td>{o.name}</td>
                        <td>{money(o.amount_minor)}</td>
                        <td>
                          <span className={"status " + o.status}>
                            {o.status}
                          </span>
                        </td>
                        <td>
                          {!live && o.status === "pending" ? (
                            <div className="actions">
                              {["paid", "failed", "cancelled"].map(
                                (outcome) => (
                                  <button
                                    disabled={busy}
                                    key={outcome}
                                    onClick={() =>
                                      act("admin/payment", {
                                        id: o.id,
                                        outcome,
                                      })
                                    }
                                  >
                                    Simulate {outcome}
                                  </button>
                                ),
                              )}
                            </div>
                          ) : (
                            o.receipt || "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.orders.length && (
                  <div className="empty">
                    No transactions yet. Select a package in the customer
                    portal.
                  </div>
                )}
              </div>
            </section>
          )}
          {page === "Vouchers" && (
            <>
              <section className="panel padded">
                <h2>Generate a voucher batch</h2>
                <p>
                  Cryptographically random codes. Full codes are displayed once;
                  download them before leaving.
                </p>
                <form
                  className="inline-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const result = await act(
                      "admin/vouchers",
                      Object.fromEntries(new FormData(e.currentTarget)),
                    );
                    if (result) setCodes(result.codes);
                  }}
                >
                  <label>
                    Package
                    <select name="package_id">
                      {data.packages
                        .filter((p: any) => p.id !== "trial")
                        .map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Quantity
                    <input
                      name="count"
                      type="number"
                      min="1"
                      max="100"
                      defaultValue="10"
                    />
                  </label>
                  <label>
                    Uses per code
                    <input
                      name="uses"
                      type="number"
                      min="1"
                      max="100"
                      defaultValue="1"
                    />
                  </label>
                  <label>
                    Valid for days
                    <input
                      name="days"
                      type="number"
                      min="1"
                      max="365"
                      defaultValue="30"
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    Generate vouchers
                  </button>
                </form>
                {codes.length > 0 && (
                  <div className="codes">
                    <button
                      onClick={() =>
                        exportCSV(
                          "voucher-codes",
                          codes.map((code) => ({ code })),
                        )
                      }
                    >
                      Download codes
                    </button>
                    <button onClick={() => window.print()}>Print</button>
                    <pre>{codes.join("\n")}</pre>
                  </div>
                )}
              </section>
              <section className="panel padded">
                <h2>Voucher inventory</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Code ending</th>
                      <th>Package</th>
                      <th>Redemptions</th>
                      <th>Expires</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.vouchers.map((v: any, i: number) => (
                      <tr key={i}>
                        <td>•••• {v.label}</td>
                        <td>{v.package_id}</td>
                        <td>
                          {v.uses} / {v.max_uses}
                        </td>
                        <td>{date(v.expires_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
          {page === "Network" && live && <section className="panel padded"><h2>Physical MikroTik router</h2><p>{data.network?.online ? "Authenticated live agent is reporting." : "Install and verify the new production agent. Router connectivity is not confirmed."}</p><p>Last report: {data.network?.seen_at ? date(data.network.seen_at) : "None"}</p><a href="/billing">Manage real sessions and billing</a></section>}
          {page === "Network" && !live && (
            <>
              <section className="panel padded">
                <span className="badge">SIMULATED ADAPTER</span>
                <h2>Test recovery without touching your router</h2>
                <p>
                  The physical router's IP, RouterOS version, interfaces,
                  uplink, DHCP, bridge, firewall, NAT, storage and HotSpot
                  configuration are unknown. Read-only discovery and a verified
                  backup are required before any changes.
                </p>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    act("admin/settings", {
                      ...data.settings,
                      router_online: !data.settings.router_online,
                    })
                  }
                >
                  Set simulator{" "}
                  {data.settings.router_online ? "offline" : "online"}
                </button>
                <p>
                  While offline, paid entitlements stay queued. Bring the
                  simulator online and synchronize to retry them.
                </p>
              </section>
              <section className="panel padded">
                <h2>Provisioning jobs</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Job</th>
                      <th>Status</th>
                      <th>Attempts</th>
                      <th>Last error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.jobs.map((j: any) => (
                      <tr key={j.id}>
                        <td>{j.id.slice(0, 8)}</td>
                        <td>{j.status}</td>
                        <td>{j.attempts}</td>
                        <td>{j.last_error || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
          {page === "Audit log" && (
            <section className="panel padded">
              <h2>Administrative activity</h2>
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Administrator</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.audit.map((a: any) => (
                    <tr key={a.id}>
                      <td>{date(a.created_at)}</td>
                      <td>{a.actor}</td>
                      <td>{a.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {page === "Settings" && (
            <section className="panel padded">
              <h2>Administrator password</h2>
              <p>
                Changing your password signs out all administrator sessions.
              </p>
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  const values = Object.fromEntries(
                    new FormData(event.currentTarget),
                  );
                  try {
                    const response = await fetch("/api/admin/password", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(values),
                    });
                    const result = await response.json();
                    if (!response.ok)
                      throw Error(result.error || "Password change failed");
                    window.location.assign("/");
                  } catch (error) {
                    alert(
                      error instanceof Error
                        ? error.message
                        : "Password change failed",
                    );
                  }
                }}
              >
                <label>
                  Current password
                  <input
                    name="current_password"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <label>
                  New password
                  <input
                    name="new_password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                  />
                </label>
                <button className="primary">
                  Change password and sign out
                </button>
              </form>
            </section>
          )}
          {page === "Settings" && (
            <form
              className="panel padded settings-form"
              key={data.settings.brand}
              onSubmit={(e) => {
                e.preventDefault();
                act("admin/settings", {
                  ...data.settings,
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                });
              }}
            >
              <h2>Make the connection yours</h2>
              <label>
                Business name
                <input
                  name="brand"
                  defaultValue={data.settings.brand}
                  required
                  maxLength={60}
                />
              </label>
              <label>
                Portal welcome message
                <input
                  name="welcome"
                  defaultValue={data.settings.welcome}
                  maxLength={200}
                />
              </label>
              <label>
                WhatsApp support number
                <input
                  name="support"
                  defaultValue={data.settings.support}
                  placeholder="254712345678"
                  pattern="254[17][0-9]{8}|"
                />
              </label>
              <div className="two-col">
                <label>
                  Free trial (minutes)
                  <input
                    name="trial_minutes"
                    type="number"
                    min="1"
                    max="1440"
                    defaultValue={data.settings.trial_minutes}
                  />
                </label>
                <label>
                  Trial renewal (hours)
                  <input
                    name="renewal_hours"
                    type="number"
                    min="1"
                    max="8760"
                    defaultValue={data.settings.renewal_hours}
                  />
                </label>
              </div>
              <p>
                Set trial speeds in Packages. Currency: Kenyan shillings.
                Timezone: Africa/Nairobi.
              </p>
              <button disabled={busy} className="primary">
                Save settings
              </button>
            </form>
          )}
        </main>
      </div>
      {edit && (
        <div className="modal-backdrop">
          <form
            className="panel modal"
            onSubmit={async (e) => {
              e.preventDefault();
              await act("admin/package", {
                ...edit,
                ...Object.fromEntries(new FormData(e.currentTarget)),
                active: edit.active,
              });
              setEdit(null);
            }}
          >
            <div className="panel-heading">
              <h2>Edit {edit.name}</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setEdit(null)}
              >
                <X />
              </button>
            </div>
            {[
              ["name", "Package name"],
              ["minutes", "Duration (minutes)"],
              ["price_minor", "Price (cents; KSh 10 = 1000)"],
              ["download", "Download Mbps"],
              ["upload", "Upload Mbps"],
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  name={key}
                  defaultValue={edit[key]}
                  type={key === "name" ? "text" : "number"}
                  required
                  min={key === "price_minor" ? 0 : 1}
                />
              </label>
            ))}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />
              Available to customers
            </label>
            <button className="primary" disabled={busy}>
              Save package
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
