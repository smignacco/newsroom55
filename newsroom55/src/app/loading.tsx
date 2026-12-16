import { APP_NAME } from "@/lib/brand";
export default function Loading() {
  return (
    <div className="nr-login">
      <div className="nr-login-card">
        <div className="nr-kicker">{APP_NAME}</div>
        <h1>Chargement du tableau</h1>
        <p className="nr-wait-sub">Récupération des nouvelles et des marchés…</p>
      </div>
    </div>
  );
}
