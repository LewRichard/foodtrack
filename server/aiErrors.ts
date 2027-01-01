/** True when Claude refused a request because the account is out of credit or over its spend limit. */
export function isBillingError(message: string): boolean {
  return /credit balance|billing|spend(ing)? limit|usage limit/i.test(message);
}
