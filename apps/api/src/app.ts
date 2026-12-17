import express from "express";
import { work, handleError } from "./work";
import { auth, protectWrites } from "./oauth";
import { team } from "./team";

export const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.set("Cache-Control", "no-store").json({ status: "ok" });
});
app.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(protectWrites);
app.use("/entries", express.json({ limit: "256kb" }));
app.use(express.json({ limit: "32kb" }));
app.use("/auth", auth);
app.use("/workspaces", team);
app.use(work, handleError);
app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});
