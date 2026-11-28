"use client";
import { useEffect, useState } from "react";
import { Wifi, ShieldCheck, Check, MessageCircle, Globe, X, Clock } from "lucide-react";
async function api(path: string) {
  const r = await fetch("/api/" + path, { cache: "no-store" });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Unable to load packages");
  return d;
}
export default function Portal() {
  const [data, setData] = useState<any>(null),
    [sw, setSw] = useState(false),
    [error, setError] = useState(""),
    [policy, setPolicy] = useState(""),
    [trialState, setTrialState] = useState<"unknown" | "available" | "unavailable" | "retry">("unknown");
  const t = (en: string, kis: string) => (sw ? kis : en);
  const refresh = async () => setData(await api("portal"));
  useEffect(() => {
    const readState = () => {
      const value = new URLSearchParams(window.location.search).get("trial");
      setTrialState(value === "available" || value === "unavailable" || value === "retry" ? value : "unknown");
    };
    readState();
    window.addEventListener("pageshow", readState);
    return () => window.removeEventListener("pageshow", readState);
  }, []);
  useEffect(() => {
    refresh().catch(() => setError("Packages are temporarily unavailable. Please try again."));
  }, []);
  if (!data)
    return (
      <main className="portal">
        <div className="skeleton" />
        <p role="status">{error || "Preparing your connection…"}</p>
      </main>
    );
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
          "PAYMENTS COMING SOON · Free access is managed by the Wi-Fi router",
          "MALIPO YANAJA · Ruta inasimamia ufikiaji wa Wi-Fi",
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
        <div className="trial-card">
          <div>
            <span className="trial-icon"><Clock /></span>
            <h2>{trialState === "unavailable" ? t("Your free access has ended or is unavailable", "Muda wa bure umeisha au haupatikani") : t("15 minutes of free Wi-Fi", "Dakika 15 za Wi-Fi bure")}</h2>
            <p>{trialState === "unavailable" ? t("Choose an internet package below. Free access renews according to the router's trial policy.", "Chagua kifurushi hapa chini. Muda wa bure unarudi kulingana na sera ya ruta.") : trialState === "retry" ? t("The connection did not complete. Tap Connect to try again.", "Muunganisho haukukamilika. Bonyeza Unganisha kujaribu tena.") : t("Tap Connect to start your free session. Your available trial time is enforced by the Wi-Fi router.", "Bonyeza Unganisha kuanza muda wako wa bure. Ruta inasimamia muda wako.")}</p>
          </div>
          {trialState !== "unavailable" && (
            <a className="primary" style={{display:"flex",justifyContent:"center",alignItems:"center",gap:8,padding:"14px 18px",borderRadius:12,textDecoration:"none",fontWeight:700,background:"#008d75",color:"#fff"}} href="http://10.20.30.1/login?var=connect" referrerPolicy="no-referrer">
              {t("Connect — Free Wi-Fi", "Unganisha — Wi-Fi bure")} <Wifi size={18} />
            </a>
          )}
          {trialState === "unknown" && <small>{t("Connect to the Sokoni WiFi network first. This button only works on that network.", "Unganisha mtandao wa Sokoni WiFi kwanza.")}</small>}
          <small>{t("Online payment and paid activation are not available yet. Do not send money or share payment details.", "Malipo na uanzishaji wa vifurushi bado haupatikani. Usitume pesa au taarifa za malipo.")}</small>
        </div>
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
              "Choose your preferred package. M-Pesa payments are coming soon.",
              "Chagua kifurushi. Malipo ya M-Pesa yanakuja.",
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
                <button disabled aria-disabled="true">
                  {t("Coming soon", "Inakuja")}
                </button>
              </article>
            ))}
        </div>
        <p className="fineprint">
          {t(
            "Paid packages are not available for purchase yet.",
            "Vifurushi vya kulipia bado havipatikani.",
          )}
        </p>
      </section>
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
                    "Free access is managed by the hotspot router. Online payments and paid packages are not yet available. Do not use the service for unlawful activity. Contact the operator for assistance. These terms are provisional.",
                    "Ruta inasimamia Wi-Fi ya bure. Malipo bado hayapatikani. Wasiliana na msimamizi kwa msaada.",
                  )
                : t(
                    "The website uses an essential browser identifier cookie. The hotspot router uses device network identifiers to manage trial access. This page does not request payment details or M-Pesa PINs. Contact the operator about your data. This privacy notice is provisional.",
                    "Tovuti hutumia kidakuzi muhimu. Ruta hutumia vitambulisho vya mtandao kudhibiti jaribio. Hatuombi taarifa za malipo au PIN ya M-Pesa. Wasiliana na msimamizi kuhusu data yako.",
                  )}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
