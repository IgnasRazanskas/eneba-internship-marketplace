// App-wide constants. The logo is plain text with a neutral name on purpose:
// this is a homework project, not affiliated with Eneba, so it doesn't use Eneba's name or logo.
export const BRAND_NAME = "keyhub";

/**
 * A shared account anyone can sign in with, shown on the sign-in page so reviewers can try checkout
 * without registering. Public on purpose; created by backend/migrations/0007_test_account.sql
 * (keep the two in step). Payments are Stripe test mode only.
 */
export const TEST_ACCOUNT = { email: "test@example.com", password: "keyhub-test" } as const;

export const DISCLAIMER ="Homework assignment for the Eneba Software Engineer Internship. Not affiliated with Eneba.";
