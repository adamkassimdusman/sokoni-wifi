import { rows } from "../../lib/db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Query = {trial?:string;lang?:string};
export default async function Portal({searchParams}:{searchParams:Promise<Query>}) {
  const q=await searchParams;
  const sw=q.lang==="sw";
  const t=(en:string,kis:string)=>sw?kis:en;
  const state=["available","unavailable","retry"].includes(q.trial||"")?q.trial:"unknown";
  const ended=state==="unavailable";
  let settings={brand:"Sokoni WiFi",support:""};
  let plans:any[]=[];
  let failed=false;
  try {
    const [s,p]=await Promise.all([rows("SELECT brand,support FROM settings WHERE id=1"),rows("SELECT id,name,minutes,price_minor,download,upload FROM packages WHERE active=true AND price_minor>0 ORDER BY price_minor")]);
    settings=s[0]||settings; plans=p;
  } catch {failed=true;}
  const localeUrl="/portal?trial="+state+"&lang="+(sw?"en":"sw");
  const availableText=t("Online payment temporarily unavailable. Do not send money until payment and access are confirmed.","Malipo ya mtandaoni hayapatikani kwa sasa. Usitume pesa kabla ya malipo na muunganisho kuthibitishwa.");
  return <main className="portal fast-portal">
    <header className="portal-header"><a href="/portal" className="brand">{settings.brand}</a><a href={localeUrl}>{sw?"English":"Kiswahili"}</a></header>
    <section className="fast-intro">
      <span className="eyebrow">{t("SOKONI WIFI • INTERNET ACCESS","SOKONI WIFI • INTANETI")}</span>
      <h1>{ended?t("Your free time has ended","Muda wako wa bure umeisha"):t("Choose your WiFi plan","Chagua kifurushi chako")}</h1>
      <p>{ended?t("Choose a package to continue when online payment is available.","Chagua kifurushi kuendelea malipo yatakapopatikana."):t("Start your free 15-minute session or view the internet packages below.","Anza dakika 15 za bure au angalia vifurushi hapa chini.")}</p>
    </section>
    {!ended&&<section className="fast-trial"><div><strong>{t("15 minutes free","Dakika 15 bure")}</strong><p>{state==="retry"?t("Connection did not complete. Try again.","Muunganisho haukukamilika. Jaribu tena."):t("One trial per router renewal period.","Jaribio moja kwa kila kipindi cha ruta.")}</p></div><a className="fast-connect" href="http://10.20.30.1/login?var=connect" referrerPolicy="no-referrer">{t("Connect free","Unganisha bure")}</a></section>}
    <section id="packages" className="fast-plans">
      <h2>{t("Internet packages","Vifurushi vya intaneti")}</h2>
      {failed&&<p role="alert">{t("Could not load prices. Retry below.","Bei hazijapatikana. Jaribu tena.")} <a href={"/portal?trial="+state+"&lang="+(sw?"sw":"en")}>{t("Refresh","Onyesha upya")}</a></p>}
      {!failed&&!plans.length&&<p>{t("No paid packages configured.","Hakuna vifurushi vya kulipia.")}</p>}
      <div className="fast-grid">{plans.map(p=><article key={p.id} className="fast-plan"><div><h3>{p.name}</h3><p>{p.minutes<60?p.minutes+" "+t("min","dak"):p.minutes<1440?p.minutes/60+" "+t("hr","saa"):p.minutes/1440+" "+t("days","siku")} · {p.download} Mbps</p></div><strong>KSh {Number(p.price_minor)/100}</strong><details><summary>{t("Select package","Chagua kifurushi")}</summary><p>{availableText}</p></details></article>)}</div>
      <p className="fast-notice" role="status">{availableText}</p>
    </section>
    <footer className="portal-footer">{settings.support&&/^254[17]\d{8}$/.test(settings.support)&&<a href={"https://wa.me/"+settings.support}>{t("Contact support","Wasiliana nasi")}</a>}
      <details><summary>{t("Terms and privacy","Masharti na faragha")}</summary><p>{t("The router enforces trial and access limits. Do not use the service unlawfully. Network identifiers are used to manage access; never share an M-Pesa PIN. Contact the operator for assistance.","Ruta inasimamia muda wa matumizi. Usitumie huduma kinyume cha sheria. Vitambulisho vya mtandao vinatumika kudhibiti ufikiaji; usishiriki PIN ya M-Pesa.")}</p></details><small>{settings.brand}</small>
    </footer>
  </main>;
}