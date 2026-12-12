// Loaded by the existing, unprivileged Next.js process. The TV interface is
// intentionally not a general reverse proxy or a second application.
import { makeGateway } from "./tv-gateway.mjs";

const port = Number(process.env.NEWSROOM_TV_PORT);
const main = Number(process.env.PORT || 3000);
if (Number.isInteger(port) && port > 0 && port <= 65535 && port !== main &&
    Number.isInteger(main) && main > 0 && main <= 65535) {
  const tv = makeGateway(`http://127.0.0.1:${main}`);
  tv.on("error", (error) => {
    console.error("[newsroom55-tv] Port inaccessible:", error.code ?? error.name);
  });
  tv.listen(port, "0.0.0.0", () => {
    console.info(`[newsroom55-tv] Vue télé en lecture seule sur le port ${port}`);
  });
} else {
  console.error("[newsroom55-tv] Ports invalides; la vue télé n'a pas démarré.");
}
