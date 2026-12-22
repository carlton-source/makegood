import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type Campaign, encode } from "@/lib/campaign";
import { setAccount } from "@/lib/my-address";
import { campaign } from "@/test/campaign";
import { YoursList } from "./yours-list";

const soon = Math.floor(Date.now() / 1000) + 86_400;
const readAt = new Date().toISOString();
const answer = (campaigns: Campaign[], complete = true) => new Response(encode({ campaigns, complete }));
const titles = async () => (await screen.findAllByRole("heading", { level: 3 })).map((h) => h.textContent);

beforeEach(() => {
  localStorage.clear();
  setAccount("test", "ADA");
});
afterEach(cleanup);

it("puts a missed campaign that still owes money above everything else", async () => {
  const mine = [{ from: "ADA", amount: 50 }];
  vi.stubGlobal("fetch", async () =>
    answer([
      campaign({ id: 1, title: "Finished", readAt, settled: true, backers: [{ ...mine[0], refunded: true }] }),
      campaign({ id: 2, title: "Still open", readAt, deadline: soon, backers: mine }),
      campaign({ id: 3, title: "Owes refunds", readAt, backers: mine }),
    ]),
  );
  render(<YoursList />);
  expect(await titles()).toEqual(["Owes refunds", "Still open", "Finished"]);
  expect(screen.getByText("One of these needs someone to press send.")).toBeTruthy();
  expect(document.body.textContent).toContain("55 to come back");
});

it("doesn't call a failed read an empty list, and recovers", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 502 })).mockResolvedValueOnce(answer([campaign({ readAt, organiser: "ADA" })]));
  vi.stubGlobal("fetch", fetch);
  render(<YoursList />);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await titles()).toEqual(["New boiler"]);
});

it("says so when some records couldn't be read", async () => {
  vi.stubGlobal("fetch", async () => answer([], false));
  render(<YoursList />);
  await screen.findByText(/may be missing from this list/);
});
