import { Router, type Response } from "express";
import { catalogue, SearchError, type Resource } from "@twiggy/commerce";
import type { Identity } from "@twiggy/shared";
import { authenticate, type Services } from "./auth/routes.js";
import { store } from "./auth/store.js";

export function commerceRoutes(services?: Services, search = catalogue()) {
  const router = Router();
  const protect = authenticate(services, true);
  const repo = services?.repo ?? store;
  function register(path: string, resource: Resource) {
    router.get(path, protect, async (req, res: Response<unknown, { user: Identity }>) => {
      const profile = await repo.profile(res.locals.user);
      if (!profile || typeof profile === "string")
        return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Sign in again." } });
      try {
        const id = req.params.id;
        res.json(
          await search(profile, resource, req.query, typeof id === "string" ? id : undefined),
        );
      } catch (error) {
        if (!(error instanceof SearchError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    });
  }
  register("/restaurants", "restaurants");
  register("/restaurants/:id", "restaurant");
  register("/restaurants/:id/menu", "menu");
  register("/dishes", "dishes");
  register("/dishes/:id", "dish");
  register("/cuisines", "cuisines");
  return router;
}
