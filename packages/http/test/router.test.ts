import { Router } from "@fncts/http/Router";
import { ServerResponse } from "@fncts/http/ServerResponse";
import { IO } from "@fncts/io/IO";
import { describe, expect, it } from "vitest";

describe("Router", () => {
  it("preserves curried static route combinators", () => {
    const handler = IO.succeedNow(ServerResponse.text("ok"));
    const router  = Router.get(
      "/get",
      handler,
    )(
      Router.post(
        "/post",
        handler,
      )(
        Router.put(
          "/put",
          handler,
        )(
          Router.patch(
            "/patch",
            handler,
          )(
            Router.del(
              "/del",
              handler,
            )(Router.head("/head", handler)(Router.options("/options", handler)(Router.empty))),
          ),
        ),
      ),
    );
    expect(router.routes.length).toBe(7);

    const wrapped = Router.use((h) => h)(router);
    expect(wrapped.routes.length).toBe(7);
  });
});
