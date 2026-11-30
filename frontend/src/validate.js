// Form checks for the sign-in and sign-up forms.
// The server repeats the email checks and also confirms the domain can receive mail (DNS MX lookup),
// which a browser can't do on its own.

// local@domain.tld: letters, digits and the usual symbols before the @; real-looking domain labels after it;
// a letters-only top-level domain of 2+ characters. No spaces, no double dots, no leading/trailing dots or hyphens.
const LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^[a-z]{2,24}$/;

// Placeholder and throwaway (disposable) inbox domains that can't be used to create an account.
export const BLOCKED_DOMAINS = new Set([
  "example.com", "example.org", "example.net", "example.in", "test.com", "test.in", "test.org", "domain.com", "sample.com",
  "mailinator.com", "guerrillamail.com", "guerrillamail.info", "sharklasers.com", "grr.la", "10minutemail.com", "10minutemail.net",
  "tempmail.com", "temp-mail.org", "tempmail.net", "tempmailo.com", "tempail.com", "yopmail.com", "yopmail.net", "trashmail.com",
  "getnada.com", "nada.email", "dispostable.com", "throwawaymail.com", "maildrop.cc", "fakeinbox.com", "mailnesia.com", "mintemail.com",
  "emailondeck.com", "burnermail.io", "mohmal.com", "mailcatch.com", "spamgourmet.com", "moakt.com", "emailfake.com", "fakemail.net",
]);
const RESERVED_TLDS = new Set(["test", "example", "invalid", "localhost", "local"]);

// Common misspellings of big providers -> suggestion
const TYPOS = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com", "gmal.com": "gmail.com", "gmaill.com": "gmail.com", "gnail.com": "gmail.com", "gmail.in": "gmail.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yahoo.con": "yahoo.com", "yahoo.co": "yahoo.com", "yhoo.com": "yahoo.com",
  "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmail.con": "hotmail.com", "homail.com": "hotmail.com",
  "outlok.com": "outlook.com", "outlook.con": "outlook.com", "outllook.com": "outlook.com",
  "redifmail.com": "rediffmail.com", "rediffmail.con": "rediffmail.com", "icloud.con": "icloud.com", "iclod.com": "icloud.com",
  "thapar.edu.com": "thapar.edu",
};

/**
 * Returns an error message, or "" when the address is fine.
 * strict = true for creating an account (blocks placeholder/throwaway domains and likely typos).
 */
export function emailError(raw, { strict = false } = {}) {
  const email = (raw || "").trim().toLowerCase();
  if (!email) return "Enter your email address.";
  if (/\s/.test(email)) return "Email addresses can't contain spaces.";
  const at = email.split("@");
  if (at.length !== 2 || !at[0] || !at[1]) return "Enter an email address like name@gmail.com.";
  const [local, domain] = at;
  if (local.length > 64 || email.length > 254 || !LOCAL.test(local)) return "The part before the @ isn't valid. Use letters, numbers, dots, - or _.";
  const labels = domain.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l)) || !TLD.test(labels.at(-1))) return "The part after the @ isn't a real domain, e.g. gmail.com or thapar.edu.";
  if (!strict) return "";
  if (RESERVED_TLDS.has(labels.at(-1))) return "That's a test domain, not a real email provider. Use your own email address.";
  if (BLOCKED_DOMAINS.has(domain)) return "Temporary or placeholder email addresses can't be used. Use an email address you check.";
  if (TYPOS[domain]) return `Did you mean ${local}@${TYPOS[domain]}? Check the spelling of your email.`;
  return "";
}

export function passwordError(pw, { strict = false } = {}) {
  if (!pw) return strict ? "Choose a password." : "Enter your password.";
  if (!strict) return "";
  if (pw.length < 8) return "Use at least 8 characters.";
  if (pw.length > 128) return "Use 128 characters or fewer.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use both letters and numbers.";
  return "";
}

// All sign-up checks at once: { field: message } for every field with a problem.
export function signUpErrors(form, { needsInvite, needsOrganisation }) {
  const e = {};
  const name = (form.name || "").trim();
  if (!name) e.name = "Enter your full name.";
  else if (name.length < 2) e.name = "Your name needs at least 2 letters.";
  else if (!/[A-Za-zऀ-෿]/.test(name)) e.name = "Your name needs letters.";
  if (needsOrganisation && !(form.organisation || "").trim()) e.organisation = "Enter your organisation.";
  if (!form.state) e.state = "Select your state.";
  const em = emailError(form.email, { strict: true });
  if (em) e.email = em;
  const pw = passwordError(form.password, { strict: true });
  if (pw) e.password = pw;
  if (needsInvite && !(form.invite_code || "").trim()) e.invite_code = "Enter the invite code from your administrator.";
  return e;
}
