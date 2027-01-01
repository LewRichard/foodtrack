import { describe, expect, it } from "vitest";
import { isBillingError } from "../server/aiErrors.ts";

describe("isBillingError", () => {
  it("spots out-of-credit and spend-limit refusals", () => {
    expect(isBillingError("Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.")).toBe(true);
    expect(isBillingError("You have reached your specified API usage limits.")).toBe(true);
  });

  it("leaves other bad requests alone", () => {
    expect(isBillingError("Could not process image")).toBe(false);
  });
});
