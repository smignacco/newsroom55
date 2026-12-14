import { createIngressGateway } from "./ingress-gateway.mjs";
import { fileURLToPath } from "node:url";

const server = createIngressGateway({
  directory: fileURLToPath(new URL("./ingress-dist", import.meta.url)),
  upstream: "http://127.0.0.1:" + (process.env.PORT || "3000"),
});
server.listen(8099, "0.0.0.0", () => console.log("[newsroom55] Home Assistant ingress ready"));
server.on("error", error => console.error("[newsroom55] ingress:", error.message));
