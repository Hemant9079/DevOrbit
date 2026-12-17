import express from "express";
import { work, handleError } from "./work";

export const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.set("Cache-Control", "no-store").json({ status: "ok" });
});
app.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "32kb" }), work, handleError);
app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});
