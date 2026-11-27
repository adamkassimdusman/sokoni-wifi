"use client";
import { useEffect, useState } from "react";
import {
  Wifi,
  ShieldCheck,
  Check,
  Clock,
  Ticket,
  Smartphone,
  MessageCircle,
  Globe,
  X,
} from "lucide-react";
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
export default function Portal() {
  const [data, setData] = useState<any>(null),
    [sw, setSw] = useState(false),
    [accepted, setAccepted] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<any>(null),
    [now, setNow] = useState(Date.now()),
    [offset, setOffset] = useState(0),
    [policy, setPolicy] = useState("");
  const t = (en: string, kis: string) => (sw ? kis : en);
  const refresh = async () => {
    const d = await api("portal");
    setData(d);
    setOffset(+new Date(d.serverTime) - Date.now());
  };
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
    const poll = setInterval(() => refresh().catch(() => {}), 5000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);
  const act = async (path: string, body: any) => {
    setBusy(true);
    setError("");
    try {
      await api(path, body);
      await refresh();
      if (path === "orders") {
        setSelected(null);
        setError(
          t(
            "Test order created. An administrator can simulate its result in Payments. No STK Push was sent.",
            "Agizo la majaribio limeundwa. Msimamizi atathibitisha malipo ya majaribio.",
          ),
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!data)
    return (
      <main className="portal">
        <div className="skeleton" />
        <p role="status">{error || "Preparing your connection…"}</p>
      </main>
    );
  const session = data.sessions.find(
    (s: any) => s.status === "active" && +new Date(s.expires_at) > now + offset,
  );
  const pending = data.sessions.find((s: any) => s.status === "pending");
  const remaining = session
    ? Math.max(
        0,
        Math.floor((+new Date(session.expires_at) - now - offset) / 1000),
      )
    : 0;
  return (
    <main className="portal">
      <header className="portal-header">
        <a href="/portal" className="brand">
          <span className="brand-icon">
            <Wifi />
          </span>
          {data.settings.brand}
        </a>
        <button onClick={() => setSw(!sw)}>
          <Globe size={16} />
          {sw ? "English" : "Kiswahili"}
        </button>
      </header>
      <div className="portal-mode">
        {t(
          "SIMULATION · No live internet authorization or M-Pesa charges",
          "MAJARIBIO · Hakuna malipo halisi ya M-Pesa",
        )}
      </div>
      <section className="portal-hero">
        <div className="wifi-orbit">
          <Wifi size={38} />
        </div>
        <span className="eyebrow">
          {t("A CONNECTION THAT GOES FURTHER", "MTANDAO UNAOKUPELEKA MBALI")}
        </span>
        <h1>
          {t("Your world.", "Dunia yako.")}
          <br />
          <em>{t("Connected.", "Imeunganishwa.")}</em>
        </h1>
        <p>{data.settings.welcome}</p>
        {session ? (
          <div className="session-card" role="status">
            <span className="status active">
              {t(
                "Simulated connection active",
                "Muunganisho wa majaribio unaendelea",
              )}
            </span>
            <h2>{session.name}</h2>
            <div className="countdown">
              {Math.floor(remaining / 3600)
                .toString()
                .padStart(2, "0")}
              :
              {Math.floor((remaining % 3600) / 60)
                .toString()
                .padStart(2, "0")}
              :{(remaining % 60).toString().padStart(2, "0")}
            </div>
            <p>
              {t("Time remaining", "Muda uliobaki")} · {session.download} Mbps
            </p>
            {remaining <= 300 && (
              <strong>
                {t(
                  remaining <= 60
                    ? "Less than a minute remaining."
                    : "Five minutes or less remaining.",
                  "Muda wako unakaribia kuisha.",
                )}
              </strong>
            )}
          </div>
        ) : pending ? (
          <div className="session-card">
            <h2>{t("Getting you connected", "Tunaunganisha")}</h2>
            <p>
              {t(
                "Your entitlement is saved. Waiting for the simulated router to reconnect.",
                "Kifurushi kimehifadhiwa. Tunasubiri ruta iunganishwe.",
              )}
            </p>
          </div>
        ) : (
          <div className="trial-card">
            <div>
              <span className="trial-icon">
                <Clock />
              </span>
              <h2>
                {t("A little Wi-Fi, on us.", "Jaribu Wi-Fi bila malipo.")}
              </h2>
              <p>
                {data.settings.trial_minutes}{" "}
                {t(
                  "minutes free. No payment details needed.",
                  "dakika bure. Hakuna maelezo ya malipo yanayohitajika.",
                )}
              </p>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              {t(
                "I accept the terms and privacy policy.",
                "Ninakubali masharti na sera ya faragha.",
              )}
            </label>
            <button
              disabled={busy || !accepted}
              className="primary"
              onClick={() => act("trial", { accepted })}
            >
              {t("Start free Wi-Fi", "Anza Wi-Fi bure")}
              <Wifi size={18} />
            </button>
            <small>
              {t(
                "One trial per renewal interval. Reconnecting does not reset your time.",
                "Jaribio moja kwa kipindi. Kuunganisha tena hakuongezi muda.",
              )}
            </small>
          </div>
        )}
      </section>
      {error && (
        <div role="status" className="portal-alert">
          {error}
          <button aria-label="Dismiss" onClick={() => setError("")}>
            <X size={15} />
          </button>
        </div>
      )}
      <section className="portal-plans">
        <div className="section-intro">
          <span className="eyebrow">
            {t("STAY A LITTLE LONGER", "ENDELEA KUUNGANISHWA")}
          </span>
          <h2>
            {t("Good internet. Simple prices.", "Intaneti bora. Bei rahisi.")}
          </h2>
          <p>
            {t(
              "Pick your pace. Pay with M-Pesa. Get connected.",
              "Chagua kifurushi. Lipa kwa M-Pesa. Unganishwa.",
            )}
          </p>
        </div>
        <div className="portal-package-grid">
          {data.packages
            .filter((p: any) => p.id !== "trial")
            .map((p: any) => (
              <article
                className={
                  "portal-package " + (p.id === "daily" ? "featured" : "")
                }
                key={p.id}
              >
                {p.id === "daily" && (
                  <span className="popular">
                    {t("A whole day, sorted", "Siku nzima")}
                  </span>
                )}
                <h3>{p.name}</h3>
                <div className="price">
                  <small>KSh</small>
                  {p.price_minor / 100}
                </div>
                <p>
                  {p.minutes < 1440
                    ? p.minutes / 60 + " " + t("hours", "saa")
                    : p.minutes / 1440 + " " + t("days", "siku")}
                </p>
                <div>
                  <Check size={16} />
                  {p.download} Mbps {t("download", "kupakua")}
                </div>
                <div>
                  <Check size={16} />
                  {t("Unlimited data", "Data bila kikomo")}
                </div>
                <button onClick={() => setSelected(p)}>
                  {t("Choose package", "Chagua kifurushi")}
                </button>
              </article>
            ))}
        </div>
        <p className="fineprint">
          {t(
            "Packages run from activation, even when you disconnect. One device per entitlement.",
            "Muda wa kifurushi unaendelea hata ukitoka. Kifaa kimoja kwa kifurushi.",
          )}
        </p>
      </section>
      <section className="voucher-card">
        <Ticket size={26} />
        <div>
          <h3>{t("Have a voucher?", "Una vocha?")}</h3>
          <p>
            {t(
              "Your next connection is one code away.",
              "Weka msimbo wako ili uunganishwe.",
            )}
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            act("redeem", { code: new FormData(e.currentTarget).get("code") });
          }}
        >
          <input
            name="code"
            required
            aria-label="Voucher code"
            placeholder={t("Enter voucher code", "Weka msimbo wa vocha")}
          />
          <button className="primary" disabled={busy}>
            {t("Redeem", "Tumia")}
          </button>
        </form>
      </section>
      {data.orders.length > 0 && (
        <section className="portal-history">
          <h3>{t("Your transactions", "Malipo yako")}</h3>
          <p>
            {t(
              "Status recovers automatically when you return using this browser.",
              "Hali ya malipo inarejeshwa unapofungua kivinjari hiki.",
            )}
          </p>
          {data.orders.map((o: any) => (
            <div key={o.id}>
              <span>
                KSh {o.amount_minor / 100}
                <small>{o.receipt || o.id.slice(0, 8)}</small>
              </span>
              <span className={"status " + o.status}>{o.status}</span>
            </div>
          ))}
          <button onClick={() => refresh().catch((e) => setError(e.message))}>
            {t("Check payment status", "Angalia hali ya malipo")}
          </button>
        </section>
      )}
      <footer className="portal-footer">
        <div>
          <ShieldCheck size={17} />
          {t(
            "Your privacy matters. We never collect browsing history.",
            "Faragha yako ni muhimu. Hatukusanyi historia ya kuvinjari.",
          )}
        </div>
        {data.settings.support && (
          <a href={"https://wa.me/" + data.settings.support}>
            <MessageCircle size={16} />
            {t("Chat with support", "Wasiliana nasi")}
          </a>
        )}
        <div>
          <button onClick={() => setPolicy("Terms")}>
            {t("Terms of service", "Masharti")}
          </button>
          <button onClick={() => setPolicy("Privacy")}>
            {t("Privacy policy", "Sera ya faragha")}
          </button>
        </div>
        <small>
          {data.settings.brand} ·{" "}
          {t("Made for everyday connections", "Mtandao kwa kila siku")}
        </small>
      </footer>
      {selected && (
        <div className="modal-backdrop">
          <form
            className="panel modal"
            onSubmit={(e) => {
              e.preventDefault();
              act("orders", {
                package_id: selected.id,
                phone: new FormData(e.currentTarget).get("phone"),
              });
            }}
          >
            <div className="panel-heading">
              <h2>{t("Connect with M-Pesa", "Unganishwa na M-Pesa")}</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelected(null)}
              >
                <X />
              </button>
            </div>
            <span className="badge">SIMULATED PAYMENT</span>
            <h3>
              {selected.name} · KSh {selected.price_minor / 100}
            </h3>
            <p>
              {t(
                "This creates a test order. No real charge or STK Push will be sent.",
                "Hili ni agizo la majaribio. Hakuna malipo halisi.",
              )}
            </p>
            <label>
              {t("M-Pesa phone number", "Nambari ya M-Pesa")}
              <input
                name="phone"
                type="tel"
                placeholder="0712 345 678"
                required
                autoComplete="tel"
              />
            </label>
            <small>
              {t(
                "We will never ask for your M-Pesa PIN.",
                "Hatutawahi kuomba PIN yako ya M-Pesa.",
              )}
            </small>
            <button className="primary" disabled={busy}>
              {busy
                ? t("Please wait…", "Subiri…")
                : t("Create test payment", "Unda malipo ya majaribio")}
            </button>
          </form>
        </div>
      )}
      {policy && (
        <div className="modal-backdrop">
          <div className="panel modal">
            <div className="panel-heading">
              <h2>
                {policy === "Terms"
                  ? t("Terms of service", "Masharti")
                  : t("Privacy policy", "Sera ya faragha")}
              </h2>
              <button aria-label="Close" onClick={() => setPolicy("")}>
                <X />
              </button>
            </div>
            <p>
              {policy === "Terms"
                ? t(
                    "Local testing terms: this portal simulates internet access and payments. Trial access renews at the configured interval. Packages expire by elapsed time from activation, including offline time. Do not use the service for unlawful activity. Contact the operator for assistance or refund requests. Operator-specific terms must be reviewed before public launch.",
                    "Masharti ya majaribio: tovuti hii inaiga intaneti na malipo. Vifurushi vinaisha kulingana na muda tangu kuanzishwa. Wasiliana na msimamizi kwa msaada.",
                  )
                : t(
                    "We store a random browser identifier, entitlement timing, payment phone number when provided, voucher redemptions and administrative audit events. No browsing history, message contents or M-Pesa PINs are collected. The browser identifier uses an essential cookie. Clearing cookies can create a new identity in this simulator; physical-device uniqueness is not guaranteed. Contact the operator to request access, correction or deletion. Retention periods and the responsible data controller must be configured before launch.",
                    "Tunahifadhi kitambulisho cha kivinjari, muda wa kifurushi, nambari ya simu ya malipo, matumizi ya vocha na kumbukumbu za usimamizi. Hatuhifadhi historia ya kuvinjari, ujumbe au PIN ya M-Pesa. Wasiliana na msimamizi kuhusu data yako.",
                  )}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
