import { createMiddleware } from "@tanstack/react-start";
/** Browser sessions travel only in encrypted HttpOnly cookies. */
export const attachAuthToken = createMiddleware({ type: "function" })
  .client(async ({ next }) => next());
