import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Campaign, statusOf } from "@/lib/campaign";
import { ActionError } from "@/lib/errors";
import { campaign } from "@/test/campaign";
import { Settle } from "./settle";

const actions = vi.hoisted(() => ({ refundEveryone: vi.fn(), returnBonus: vi.fn(), payOut: vi.fn() }));
vi.mock("@/lib/actions", () => actions);

const refresh = vi.fn(async () => null);
const open = (c: Campaign, me: string | null = "ADA") => render(<Settle campaign={c} status={statusOf(c, 2_000)} me={me} refresh={refresh} />);
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const text = () => document.body.textContent!.replace(/\s+/g, " ");

const owed = campaign({ backers: [{ from: "ADA", amount: 200 }, { from: "JOE", amount: 400 }] });
const refunded = campaign({ backers: [{ from: "ADA", amount: 200, refunded: true }, { from: "JOE", amount: 100, refunded: true }] });

beforeEach(() => {
  localStorage.clear();
  refresh.mockClear();
  Object.values(actions).forEach((a) => a.mockReset());
});
afterEach(cleanup);

describe("a missed campaign with money to return", () => {
  it("says how much is owed, and how much of it is yours", () => {
    open(owed);
    expect(text()).toContain("650 USDC is owed to 2 places in line, including 220 to you.");
    expect(screen.getByRole("button", { name: "Refund everyone 650" })).toBeTruthy();
  });

  it("lets a stranger send it, without claiming any is theirs", () => {
    open(owed, null);
    expect(text()).not.toContain("to you");
    expect(text()).toContain("Anyone can send this.");
  });

  it("links the transaction and rereads the contract once the refund is confirmed", async () => {
    actions.refundEveryone.mockResolvedValue({ paid: 2, sends: [{ hash: "abc", ledger: 88 }] });
    open(owed);
    press(/Refund everyone/);
    expect(((await screen.findByRole("link", { name: "View the refund" })) as HTMLAnchorElement).href).toContain("/tx/abc");
    expect(refresh).toHaveBeenCalledWith(88);
  });

  it("claims nothing while it waits, and can't be pressed twice", async () => {
    actions.refundEveryone.mockReturnValue(new Promise(() => {}));
    open(owed);
    press(/Refund everyone/);
    expect((await screen.findByRole("button", { name: "Confirming…" })).hasAttribute("disabled")).toBe(true);
    expect(text()).not.toContain("You got back");
  });

  it("shows why it failed, and lets you try again", async () => {
    actions.refundEveryone.mockRejectedValue(new ActionError("You declined in Varial. Nothing was sent.", "refused"));
    open(owed);
    press(/Refund everyone/);
    await screen.findByText("You declined in Varial. Nothing was sent.");
    expect((await screen.findByRole("button", { name: /Refund everyone/ })).hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("link", { name: /View/ })).toBeNull();
  });

  it("says the money is safe when a backer can't receive it yet", async () => {
    actions.refundEveryone.mockResolvedValue({ paid: 0, sends: [] });
    open(owed);
    press(/Refund everyone/);
    await screen.findByText(/Their money stays in the contract until they can/);
  });

  it("names a large fee first, and spends it only after a second press", async () => {
    const fee = BigInt(420_000_000);
    actions.refundEveryone.mockResolvedValueOnce({ paid: 0, sends: [], ask: fee }).mockResolvedValueOnce({ paid: 2, sends: [{ hash: "abc", ledger: 88 }] });
    open(owed);
    press(/Refund everyone/);
    await screen.findByText(/costs up to 42 test XLM/);
    expect(actions.refundEveryone).toHaveBeenLastCalledWith(owed, BigInt(0));
    await screen.findByRole("button", { name: /Refund everyone/ });
    press(/Refund everyone/);
    await screen.findByRole("link", { name: "View the refund" });
    expect(actions.refundEveryone).toHaveBeenLastCalledWith(owed, fee);
  });
});

describe("once it's over", () => {
  it("shows what you put in and what came back", () => {
    open(refunded);
    expect(text()).toContain("You put in200You got back220");
    expect(screen.queryByRole("button", { name: /Refund everyone/ })).toBeNull();
  });
  it("offers the unused bonus to the organiser, until it's gone", () => {
    open(refunded);
    expect(screen.getByRole("button", { name: "Send the unused 20 bonus back to the organiser" })).toBeTruthy();
    cleanup();
    open({ ...refunded, settled: true });
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("has nothing to refund when nobody pledged", () => {
    open(campaign());
    expect(text()).toContain("Nobody pledged, so there’s nothing to refund.");
  });
  it("pays out a met target, and never offers a refund", () => {
    open(campaign({ backers: [{ from: "ADA", amount: 1200 }] }));
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Pay out 1,200"]);
  });
});
