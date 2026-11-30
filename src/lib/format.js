/**
 * Format a Money object ({ amount, currencyCode }) into a localized currency string.
 */
export function formatMoney(money) {
  if (!money || money.amount === undefined || money.amount === null) {
    return "";
  }

  const numericAmount = Number(money.amount);
  if (Number.isNaN(numericAmount)) {
    return "";
  }

  const currencyCode = money.currencyCode || "INR";
  const locale = currencyCode === "INR" ? "en-IN" : "en-US";

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: Number.isInteger(numericAmount) ? 0 : 2,
    }).format(numericAmount);
  } catch {
    return `${currencyCode} ${numericAmount.toFixed(2)}`.trim();
  }
}

/**
 * Strip HTML tags safely for short excerpts/meta descriptions.
 */
export function stripHtml(html) {
  if (!html) return "";
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
