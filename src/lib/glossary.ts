export interface GlossaryTerm {
  term: string;
  def: string;
  lab?: string;
}

export const GLOSSARY: GlossaryTerm[] = [
  { term: "Authentication", def: "Proving who you are — a password, a passkey, a one-time code. Answers “who is this?”.", lab: "sql-injection" },
  { term: "Authorization", def: "Deciding what an authenticated identity may do. Answers “is this user allowed to do that?”." },
  { term: "Encryption", def: "Transforming data so only holders of a key can read it. Reversible by design, unlike hashing.", lab: "mitm" },
  { term: "Hashing", def: "A one-way function producing a fixed-size fingerprint. Passwords should be stored with slow, salted hashes such as Argon2id or bcrypt." },
  { term: "TLS", def: "Transport Layer Security: authenticates the server with a certificate and encrypts traffic in transit. The “S” in HTTPS.", lab: "mitm" },
  { term: "HSTS", def: "HTTP Strict Transport Security: a policy telling browsers to only ever use HTTPS for a domain, and to make certificate errors fatal.", lab: "mitm" },
  { term: "Parameterized query", def: "A query whose structure is fixed in advance, with user values sent separately. Prevents SQL injection by construction.", lab: "sql-injection" },
  { term: "Least privilege", def: "Granting each account only the permissions it needs. Limits the damage when something else goes wrong.", lab: "sql-injection" },
  { term: "Firewall", def: "Filters traffic by address, port and protocol to separate zones of trust. Default-deny is the safe baseline." },
  { term: "WAF", def: "Web Application Firewall: inspects HTTP requests for attack patterns. Useful defense in depth, but signatures can be bypassed.", lab: "sql-injection" },
  { term: "DDoS", def: "Distributed Denial of Service: overwhelming a service's bandwidth, connection state or compute from many sources at once.", lab: "ddos" },
  { term: "SYN cookies", def: "A TCP technique that encodes handshake state in the server's reply, so half-open connections consume no memory.", lab: "ddos" },
  { term: "Zero Trust", def: "An architecture that never assumes trust from network location: every request is authenticated, authorized and encrypted." },
  { term: "OWASP", def: "The Open Worldwide Application Security Project — a community publishing free guidance, including the OWASP Top 10." },
  { term: "CVE", def: "Common Vulnerabilities and Exposures: public identifiers for disclosed vulnerabilities, e.g. CVE-2021-44228." },
  { term: "SIEM", def: "Security Information and Event Management: centralises logs and alerts so defenders can detect and investigate incidents." },
  { term: "IDS / IPS", def: "Intrusion Detection / Prevention Systems: monitor traffic for malicious patterns; an IPS can also block it inline." },
  { term: "Defense in depth", def: "Layering independent controls so a single failure doesn't lead to compromise." },
  { term: "Cross-Site Scripting (XSS)", def: "Untrusted input that a page renders as executable script, running in other users' browsers with their session.", lab: "xss" },
  { term: "Output encoding", def: "Converting characters like < and \" into safe text for the exact context (HTML, attribute, URL) where data is inserted. The root fix for XSS.", lab: "xss" },
  { term: "Content Security Policy (CSP)", def: "A response header telling the browser which scripts may run. A strict CSP blocks inline script — a strong second layer behind encoding.", lab: "xss" },
  { term: "CSRF", def: "Cross-Site Request Forgery: another site makes your browser send an authenticated request you never intended.", lab: "csrf" },
  { term: "SameSite cookie", def: "A cookie attribute (Strict, Lax, None) controlling whether the browser sends the cookie on cross-site requests.", lab: "csrf" },
  { term: "Credential stuffing", def: "Replaying username/password pairs leaked from one site against another, betting on password reuse.", lab: "credentials" },
  { term: "MFA", def: "Multi-factor authentication: a second proof beyond the password. Passkeys/FIDO2 are phishing-resistant; codes can be relayed.", lab: "credentials" },
  { term: "Argon2id", def: "A deliberately slow, memory-hard password hashing function that makes offline cracking expensive.", lab: "credentials" },
  { term: "SPF, DKIM, DMARC", def: "Email authentication standards that let receivers reject mail falsely claiming to come from your exact domain — not lookalikes.", lab: "phishing" },
  { term: "Lookalike domain", def: "A domain registered to resemble a real one (n0rthwind.test vs northwind.test) — a staple of phishing.", lab: "phishing" },
  { term: "BOLA", def: "Broken Object Level Authorization: an API returns an object without checking the caller is allowed to see that specific object.", lab: "api" },
  { term: "JWT", def: "JSON Web Token: a signed set of claims used as an API credential. It is only trustworthy if the signature, algorithm and expiry are verified.", lab: "api" },
  { term: "DNSSEC", def: "Signatures on DNS records that let resolvers detect forged answers.", lab: "dns" },
  { term: "DNS over HTTPS (DoH)", def: "Sending DNS queries over an encrypted, authenticated HTTPS connection to a chosen resolver.", lab: "dns" },
  { term: "Ransomware", def: "Malware that encrypts an organisation's data and demands payment — often after stealing a copy for extortion.", lab: "ransomware" },
  { term: "EDR", def: "Endpoint Detection and Response: agents that spot malicious behaviour on machines and can isolate them automatically.", lab: "ransomware" },
  { term: "Immutable backup", def: "A backup copy that cannot be changed or deleted for a retention period, even by administrators — the reliable way back from ransomware.", lab: "ransomware" },
  { term: "Network segmentation", def: "Dividing a network into zones with controlled paths between them, so one compromised machine can't reach everything.", lab: "ransomware" },
];
