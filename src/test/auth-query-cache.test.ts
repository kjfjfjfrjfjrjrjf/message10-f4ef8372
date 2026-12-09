import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { createAuthQueryCacheGuard } from "@/lib/auth-query-cache";

describe("authentication cache boundaries", () => {
  const clients: QueryClient[] = [];
  afterEach(() => {
    for (const client of clients.splice(0)) client.clear();
  });

  function setup() {
    const client = new QueryClient();
    clients.push(client);
    const guard = createAuthQueryCacheGuard(client);
    return { client, guard };
  }

  it("clears old user data on sign-out and the next sign-in", () => {
    const { client, guard } = setup();
    client.setQueryData(["friends"], ["alice"]);
    guard("INITIAL_SESSION", "alice-id");
    guard("SIGNED_OUT", null);
    expect(client.getQueryData(["friends"])).toBeUndefined();

    client.setQueryData(["friends"], ["stale"]);
    guard("SIGNED_IN", "bob-id");
    expect(client.getQueryData(["friends"])).toBeUndefined();
  });

  it("preserves cache during token refresh and user profile updates", () => {
    const { client, guard } = setup();
    client.setQueryData(["friends"], ["alice"]);
    guard("INITIAL_SESSION", "alice-id");
    guard("TOKEN_REFRESHED", "alice-id");
    guard("USER_UPDATED", "alice-id");
    expect(client.getQueryData(["friends"])).toEqual(["alice"]);
  });

  it("clears cached data if the authenticated identity changes", () => {
    const { client, guard } = setup();
    client.setQueryData(["friends"], ["alice"]);
    guard("INITIAL_SESSION", "alice-id");
    guard("TOKEN_REFRESHED", "bob-id");
    expect(client.getQueryData(["friends"])).toBeUndefined();
  });
});
