const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * "2022-02-25" → "25 February 2022".
 * The API sends plain dates; reading them as UTC midnight (and formatting in UTC) keeps the day from
 * shifting in timezones west of UTC.
 */
export function formatDate(isoDate: string): string {
  return longDate.format(new Date(`${isoDate}T00:00:00Z`));
}
