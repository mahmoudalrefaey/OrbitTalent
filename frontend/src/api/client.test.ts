import { beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.fn();
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { getSession: () => getSession() } } }));

const { api, ApiError, setUnauthorizedHandler } = await import("./client");

function respond(status: number, body: unknown, type = "application/json") {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(status === 204 ? null : text, { status, headers: { "content-type": type } });
}

describe("API client transport", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    getSession.mockResolvedValue({ data: { session: { access_token: "tok-123" } } });
  });

  it("sends the Supabase access token as a Bearer token to /api", async () => {
    fetchMock.mockResolvedValue(respond(200, { user_id: "u" }));
    await api.me();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/me");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer tok-123");
  });

  it("sends no Authorization header when signed out", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    fetchMock.mockResolvedValue(respond(200, {}));
    await api.me();
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).has("Authorization")).toBe(false);
  });

  it("uses FastAPI's string detail as the message", async () => {
    fetchMock.mockResolvedValue(respond(404, { detail: "Role not found" }));
    await expect(api.getJob(9)).rejects.toMatchObject({ status: 404, message: "Role not found" });
  });

  it("uses the first validation message, without pydantic's prefix", async () => {
    fetchMock.mockResolvedValue(respond(422, { detail: [{ msg: "Value error, Title is too short" }] }));
    await expect(api.getJob(9)).rejects.toThrow("Title is too short");
  });

  it("never parses an HTML error page from a proxy", async () => {
    fetchMock.mockResolvedValue(respond(502, "<html>Bad gateway</html>", "text/html"));
    const err = await api.getJob(9).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toMatch(/having trouble right now/);
  });

  it("tells the auth layer when the API rejects the session", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    fetchMock.mockResolvedValue(respond(401, { detail: "Token expired" }));
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("sends JSON bodies with a content type", async () => {
    fetchMock.mockResolvedValue(respond(200, {}));
    await api.updateStage(4, "shortlisted");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/hr/candidates/4/stage");
    expect(init?.method).toBe("PATCH");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ stage: "shortlisted" });
  });
});
