const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * "2022-02-25" → "25 February 2022".
 * The API sends plain dates; reading them as UTC midnight (and formatting in UTC) keeps the day from
 * shifting in timezones west of UTC.
 */
export function formatDate(isoDate: string): string {
  return longDate.format(new Date(`${isoDate}T00:00:00Z`));
}

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" });

/** "2026-12-13T18:38:06Z" → "13 December 2026 at 19:38", in the viewer's own timezone. */
export function formatDateTime(isoTimestamp: string): string {
  return dateTime.format(new Date(isoTimestamp));
}
