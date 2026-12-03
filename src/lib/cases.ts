import type { Config } from "@/lib/sim/types";

/**
 * Real-world incidents, each replayed on the matching lab.
 * Facts are limited to what was publicly reported; every case links its sources.
 * The 3D replay is a simplified model of the technique, run on fictional systems.
 */

export interface CaseEvent {
  date: string;
  text: string;
}

export interface CaseSource {
  label: string;
  url: string;
}

export interface RealCase {
  id: string;
  title: string;
  org: string;
  year: number;
  /** One-line hook for the list page. */
  hook: string;
  /** Lab used for the replay. */
  scenarioId: string;
  /** Attack preset (from the lab) that models the technique. */
  preset: string;
  summary: string;
  impact: { value: string; label: string }[];
  timeline: CaseEvent[];
  /** Defense overrides on top of the lab's vulnerable baseline: the situation as it was. */
  asHappened?: Config;
  /** The fix that would have (or did) stop it, applied on top of asHappened. */
  fix: Config;
  fixLabel: string;
  /** How the lab replay maps onto the real incident. */
  modelNote: string;
  lessons: string[];
  sources: CaseSource[];
}

export const CASES: RealCase[] = [
  {
    id: "moveit-2023",
    title: "MOVEit Transfer mass data theft",
    org: "Progress MOVEit Transfer users",
    year: 2023,
    hook: "One SQL injection bug in a file-transfer product, exploited at hundreds of organizations.",
    scenarioId: "sql-injection",
    preset: "union",
    summary:
      "In late May 2023 the Cl0p extortion group began exploiting an unknown SQL injection flaw (CVE-2023-34362) in MOVEit Transfer, a widely used managed file-transfer web app. Through it they planted a web shell called LEMURLOOT and pulled files out of the underlying databases. Victims learned about it from extortion notes, not alarms.",
    impact: [
      { value: "CVE-2023-34362", label: "SQL injection in the web app" },
      { value: "Hundreds", label: "of organizations reported data theft" },
      { value: "Zero-day", label: "exploited before a patch existed" },
    ],
    timeline: [
      { date: "27 May 2023", text: "Exploitation begins against internet-facing MOVEit Transfer servers." },
      { date: "31 May 2023", text: "Progress publishes an advisory and a patch." },
      { date: "2 Jun 2023", text: "CISA adds the flaw to its Known Exploited Vulnerabilities catalog." },
      { date: "7 Jun 2023", text: "CISA and FBI publish joint advisory AA23-158A attributing the campaign to Cl0p." },
    ],
    fix: { queryMode: "param", privilege: "least" },
    fixLabel: "Parameterized queries + least-privilege DB account",
    modelNote:
      "The lab replays the core move: attacker-controlled text becomes part of a SQL query and reads rows it should never see. At MOVEit the injection was the first step toward installing a web shell; here we stop at the data theft.",
    lessons: [
      "Internet-facing file-transfer and admin apps are prime targets — one bug exposes everyone who runs them.",
      "Parameterized queries remove the bug class; least privilege limits what any surviving bug can reach.",
      "Patch fast, then hunt: a fix doesn't remove a web shell that is already installed.",
    ],
    sources: [
      { label: "CISA/FBI advisory AA23-158A", url: "https://www.cisa.gov/news-events/cybersecurity-advisories/aa23-158a" },
      { label: "CISA: Progress advisory alert", url: "https://www.cisa.gov/news-events/alerts/2023/06/01/progress-software-releases-security-advisory-moveit-transfer" },
    ],
  },
  {
    id: "british-airways-2018",
    title: "British Airways card skimming",
    org: "British Airways",
    year: 2018,
    hook: "A few lines of injected JavaScript copied card details from the payment page.",
    scenarioId: "xss",
    preset: "stored-script",
    summary:
      "In 2018 attackers linked to the Magecart groups altered a copy of the Modernizr JavaScript library served by British Airways' website. The extra code ran in customers' browsers on the payment page and sent what they typed — names, addresses and card details — to a server the attackers controlled. The UK regulator later fined BA £20 million.",
    impact: [
      { value: "~400,000", label: "customers affected (ICO figure)" },
      { value: "£20m", label: "ICO fine, October 2020" },
      { value: "2 weeks+", label: "the skimmer ran before discovery" },
    ],
    timeline: [
      { date: "Jun 2018", text: "Attackers get into BA's network (the ICO later cited a Citrix gateway and weak controls)." },
      { date: "21 Aug 2018", text: "The modified script starts sending payment-page data to an attacker domain." },
      { date: "5 Sep 2018", text: "A third party alerts BA; the script is removed and BA notifies customers." },
      { date: "11 Sep 2018", text: "RiskIQ publishes its analysis tying the attack to Magecart." },
      { date: "16 Oct 2020", text: "The ICO fines BA £20 million." },
    ],
    fix: { csp: "strict" },
    fixLabel: "Strict Content Security Policy (+ integrity checks on scripts)",
    modelNote:
      "In the lab, the malicious script arrives through a stored comment. At BA it arrived by tampering with a JavaScript file the site already loaded — different door, same result: attacker code running inside a trusted page. A strict CSP that limits where data can be sent, plus Subresource Integrity on script files, targets exactly this.",
    lessons: [
      "Any script on a payment page can read everything the customer types.",
      "Content Security Policy limits where scripts can load from and send data to.",
      "Subresource Integrity makes the browser refuse a script file that has been changed.",
    ],
    sources: [
      { label: "The Register: BA fined £20m", url: "https://www.theregister.com/2020/10/16/british_airways_ico_fine_20m/" },
      { label: "Hunton: ICO fines BA £20 million", url: "https://www.hunton.com/privacy-and-cybersecurity-law-blog/ico-fines-british-airways-20-million-for-security-breach" },
    ],
  },
  {
    id: "github-2018",
    title: "GitHub's 1.35 Tbps flood",
    org: "GitHub",
    year: 2018,
    hook: "Then the largest DDoS ever recorded — and GitHub was back within ten minutes.",
    scenarioId: "ddos",
    preset: "udp",
    summary:
      "On 28 February 2018 GitHub was hit by a 1.35 Tbps flood. Attackers sent small spoofed requests to memcached servers left open on the internet; each answered GitHub with a reply many thousands of times larger. GitHub switched its traffic to Akamai's scrubbing network, which filtered the junk, and the site was back within minutes.",
    impact: [
      { value: "1.35 Tbps", label: "peak traffic" },
      { value: "126.9M", label: "packets per second" },
      { value: "~5 min", label: "fully offline (17:21–17:26 UTC)" },
    ],
    timeline: [
      { date: "17:21 UTC", text: "Traffic spikes from tens of thousands of memcached servers; GitHub.com goes offline." },
      { date: "17:26 UTC", text: "GitHub routes traffic through Akamai Prolexic for scrubbing; service starts to return." },
      { date: "17:30 UTC", text: "Intermittent errors end — the site is stable again." },
      { date: "Mar 2018", text: "memcached ships a release that turns UDP off by default." },
    ],
    fix: { cdn: true, synCookies: true, autoscale: true },
    fixLabel: "Edge scrubbing network (as GitHub did with Akamai)",
    modelNote:
      "The lab's “UDP amplification” preset is the same shape: spoofed requests bounce off open servers and land on the victim as a much larger flood. The first replay shows an origin facing it alone; the fix replay puts a scrubbing network in front, which is what brought GitHub back.",
    lessons: [
      "Amplification turns small botnets into huge floods — no single server can absorb it.",
      "Have a scrubbing / CDN provider ready, and practise switching to it.",
      "Fixing the reflectors (memcached UDP off) protects everyone else on the internet.",
    ],
    sources: [
      { label: "GitHub: February 28th DDoS incident report", url: "https://github.blog/news-insights/company-news/ddos-incident-report/" },
      { label: "Infosecurity: GitHub hit by 1.35Tbps memcached DDoS", url: "https://www.infosecurity-magazine.com/news/github-35tbps-memcached-ddos/" },
    ],
  },
  {
    id: "firesheep-2010",
    title: "Firesheep: one-click session hijacking",
    org: "Facebook, Twitter and other sites",
    year: 2010,
    hook: "A browser add-on that let anyone in a café take over other people's accounts.",
    scenarioId: "mitm",
    preset: "sniff",
    summary:
      "In October 2010 researcher Eric Butler released Firesheep, a Firefox add-on that listened on open Wi-Fi for session cookies sent without encryption. Many big sites used HTTPS only for the login form, then sent the session cookie in clear text. Firesheep showed nearby users in a sidebar — one click and you were signed in as them. It was a demonstration meant to push sites to HTTPS, and it worked.",
    impact: [
      { value: "Facebook, Twitter, Flickr…", label: "sites it could hijack" },
      { value: "~50,000", label: "downloads in the first days" },
      { value: "HTTPS everywhere", label: "what it pushed the web toward" },
    ],
    timeline: [
      { date: "24 Oct 2010", text: "Butler and Ian Gallagher present Firesheep at ToorCon and publish it." },
      { date: "Late Oct 2010", text: "Tens of thousands of downloads; wide press coverage of the risk on public Wi-Fi." },
      { date: "2011", text: "Facebook and Twitter add options for full-session HTTPS; others follow over the next years." },
    ],
    fix: { https: true, hsts: "preload", secureCookie: true },
    fixLabel: "HTTPS for the whole session + Secure cookies + HSTS",
    modelNote:
      "The lab's passive sniffing preset is exactly Firesheep's trick: someone on the same network reads an unencrypted session cookie and replays it.",
    lessons: [
      "Encrypting only the login page is not enough — the session cookie is the key to the account.",
      "Mark session cookies Secure so they never travel over plain HTTP.",
      "HSTS stops browsers from ever falling back to HTTP for your site.",
    ],
    sources: [
      { label: "EFF: A message for websites (2010)", url: "https://www.eff.org/deeplinks/2010/10/message-firesheep-baaaad-websites-implement" },
      { label: "Krebs on Security: Firesheep", url: "https://krebsonsecurity.com/2010/10/firesheep-baaaaad-news-for-the-unwary/" },
    ],
  },
  {
    id: "snowflake-2024",
    title: "Snowflake customer account breaches",
    org: "Snowflake customers",
    year: 2024,
    hook: "No hacking of Snowflake itself — just old stolen passwords and no MFA.",
    scenarioId: "credentials",
    preset: "stuffing-stealth",
    summary:
      "In 2024 a group Mandiant tracks as UNC5537 signed in to the Snowflake accounts of more than 100 companies and stole large amounts of data for extortion. The passwords came from infostealer malware on employee and contractor computers — some stolen years earlier and never changed. Mandiant found the accounts had no multi-factor authentication, so a username and password were all it took.",
    impact: [
      { value: "~165", label: "organizations notified" },
      { value: "Since 2020", label: "age of some stolen credentials" },
      { value: "0", label: "MFA on the accounts used" },
    ],
    timeline: [
      { date: "Apr 2024", text: "UNC5537 starts using stolen credentials against Snowflake customer accounts." },
      { date: "May 2024", text: "Victims begin to surface; data appears for sale and in extortion demands." },
      { date: "10 Jun 2024", text: "Mandiant publishes its findings: infostealer credentials, no MFA, no network allow lists." },
      { date: "Jul 2024", text: "Snowflake adds options to require MFA across an account." },
    ],
    asHappened: { hashing: "argon2id" },
    fix: { mfa: "passkey" },
    fixLabel: "Require multi-factor authentication",
    modelNote:
      "The lab's “low and slow” stuffing preset uses valid, previously leaked passwords from many ordinary-looking IPs — the same situation. Nothing about the password check is broken; the missing piece is a second factor.",
    lessons: [
      "A correct password proves nothing if it was stolen. Require MFA, especially for data platforms.",
      "Rotate credentials and remove accounts that are no longer used.",
      "Limit where accounts can sign in from (network allow lists).",
    ],
    sources: [
      { label: "Mandiant: UNC5537 targets Snowflake customers", url: "https://cloud.google.com/blog/topics/threat-intelligence/unc5537-snowflake-data-theft-extortion" },
      { label: "TechTarget: Exposed credentials led to Snowflake attacks", url: "https://www.techtarget.com/searchsecurity/news/366588655/Mandiant-Exposed-credentials-led-to-Snowflake-attacks" },
    ],
  },
  {
    id: "twilio-cloudflare-2022",
    title: "Same phish, two outcomes: Twilio and Cloudflare",
    org: "Twilio · Cloudflare",
    year: 2022,
    hook: "Both companies' staff got the same texts. Hardware keys made the difference.",
    scenarioId: "phishing",
    preset: "reset-lookalike",
    summary:
      "In July and August 2022 attackers texted employees at many companies, sending them to convincing fake sign-in pages. The pages relayed passwords and one-time codes to the real login in real time. At Twilio this worked and the attackers reached internal systems. At Cloudflare some employees also typed their passwords in — but every employee used a FIDO2 hardware key, which won't work on a fake site, so the attack went nowhere.",
    impact: [
      { value: "130+", label: "organizations targeted in the campaign" },
      { value: "Twilio", label: "breached — codes were phished" },
      { value: "Cloudflare", label: "held — FIDO2 keys" },
    ],
    timeline: [
      { date: "20 Jul 2022", text: "Cloudflare employees receive texts linking to a lookalike login page; a few enter passwords." },
      { date: "4 Aug 2022", text: "Twilio detects unauthorized access after employees were phished the same way." },
      { date: "7 Aug 2022", text: "Twilio discloses the breach." },
      { date: "9 Aug 2022", text: "Cloudflare publishes how its security keys stopped the identical attack." },
    ],
    asHappened: { mfa: "totp" },
    fix: { mfa: "fido2" },
    fixLabel: "FIDO2 security keys (what Cloudflare had)",
    modelNote:
      "The lab sends a lookalike email instead of a text, but the fake page and the stolen code work the same way. The first replay uses authenticator codes (which can be typed into a fake page); the second uses FIDO2, bound to the real site's address.",
    lessons: [
      "Codes from an app or SMS can be phished in real time — they only slow attackers down.",
      "FIDO2 / passkeys are bound to the real domain, so a fake page gets nothing useful.",
      "People will click eventually. Design so a click is not a breach.",
    ],
    sources: [
      { label: "Cloudflare: How we stopped a sophisticated phishing scam", url: "https://blog.cloudflare.com/2022-07-sms-phishing-attacks/" },
      { label: "Krebs on Security: one-time passcodes as a liability", url: "https://krebsonsecurity.com/2022/08/how-1-time-passcodes-became-a-corporate-liability/" },
    ],
  },
  {
    id: "gmail-csrf-2007",
    title: "Gmail filter forgery and a stolen domain",
    org: "Gmail / davidairey.com",
    year: 2007,
    hook: "Visiting the wrong page could silently add a mail-forwarding filter to your Gmail.",
    scenarioId: "csrf",
    preset: "form",
    summary:
      "In 2007 researchers showed that Gmail accepted requests to create filters without checking where they came from: a page you visited while signed in could add a filter forwarding your mail to an attacker. Google fixed it within a day. That December, designer David Airey said his domain was stolen after a forwarding filter appeared in his Gmail, and blamed this bug. Google later said the fixed bug was not involved — but the case became the classic illustration of CSRF.",
    impact: [
      { value: "Any signed-in user", label: "could be targeted by a web page" },
      { value: "< 24 h", label: "for Google to fix it" },
      { value: "1 domain", label: "Airey's — later recovered" },
    ],
    timeline: [
      { date: "Sep 2007", text: "A Gmail CSRF flaw allowing filter creation is published; Google fixes it within 24 hours." },
      { date: "Dec 2007", text: "David Airey writes that a forwarding filter let an extortionist take his domain." },
      { date: "Late Dec 2007", text: "His registrar helps reverse the transfer." },
      { date: "Nov 2008", text: "Google states the bug it fixed was not the cause of the domain theft." },
    ],
    fix: { csrfToken: true, sameSite: "lax" },
    fixLabel: "Anti-CSRF tokens + SameSite cookies",
    modelNote:
      "In the lab, a hidden form on another site submits a change to the victim's account using their cookie — the same pattern as the Gmail filter request. Note that the cause of the Airey theft is disputed; the Gmail flaw itself is well documented.",
    lessons: [
      "If a request changes something, check it came from your own page (CSRF tokens).",
      "SameSite cookies stop browsers from attaching the session to most cross-site requests.",
      "Treat silent settings changes (forwarding rules, recovery emails) as high-risk and notify the user.",
    ],
    sources: [
      { label: "Simon Willison on the Airey case (2007)", url: "https://simonwillison.net/2007/Dec/26/csrf/" },
      { label: "The Register: Google disputes the link (2008)", url: "https://www.theregister.com/2008/11/26/gmail_debunks_vuln_claims/" },
    ],
  },
  {
    id: "optus-2022",
    title: "Optus: an API that never asked who you were",
    org: "Optus (Australia)",
    year: 2022,
    hook: "An internet-facing API with no authentication and guessable IDs.",
    scenarioId: "api",
    preset: "anon",
    summary:
      "In September 2022 Australian telecom Optus disclosed that customer records — names, dates of birth, phone numbers and for many people passport or licence numbers — had been taken. Reporting and the regulator's later case describe an internet-facing API endpoint that, because of an access-control coding error, returned customer data without requiring a login. Records could be fetched one ID after another.",
    impact: [
      { value: "~9.8M", label: "current and former customers" },
      { value: "0", label: "credentials needed to call the API" },
      { value: "17–20 Sep", label: "2022, when the data was taken" },
    ],
    timeline: [
      { date: "17–20 Sep 2022", text: "The exposed endpoint is used to pull customer records." },
      { date: "21 Sep 2022", text: "The endpoint is taken offline." },
      { date: "22 Sep 2022", text: "Optus announces the breach." },
      { date: "2024", text: "The ACMA alleges an access-control coding error left the API open for years." },
    ],
    fix: { gatewayAuth: true, objectAuthz: true, rateLimit: "per-identity" },
    fixLabel: "Authentication at the gateway + per-object checks + rate limits",
    modelNote:
      "The lab's anonymous id probe calls an orders API without logging in and walks through IDs — the same shape as the Optus exposure, on fictional data.",
    lessons: [
      "Every endpoint needs authentication — especially old or “internal” ones that face the internet.",
      "Check that the caller may see this particular record, not just any record.",
      "Rate limits and alerting turn a silent bulk download into a noisy one.",
    ],
    sources: [
      { label: "iTnews: Optus breach allegedly enabled by access control coding error", url: "https://www.itnews.com.au/news/optus-breach-allegedly-enabled-by-access-control-coding-error-608985" },
      { label: "Dark Reading: Optus breach", url: "https://www.darkreading.com/cyberattacks-data-breaches/fbi-helping-australian-authorities-investigate-massive-optus-data-breach-reports" },
    ],
  },
  {
    id: "brazil-bank-dns-2016",
    title: "A Brazilian bank's DNS, hijacked for five hours",
    org: "A major Brazilian bank (unnamed by Kaspersky)",
    year: 2016,
    hook: "Attackers changed the bank's DNS at the registrar — every customer went to their servers.",
    scenarioId: "dns",
    preset: "registrar",
    summary:
      "On 22 October 2016, according to Kaspersky researchers, attackers took over the registrar account of a large Brazilian bank and pointed its domains at their own servers for about five hours. Customers typing the right address landed on convincing copies of the bank's sites, served with valid HTTPS certificates the attackers had obtained, and some were served malware.",
    impact: [
      { value: "~5 hours", label: "of full control" },
      { value: "36", label: "domains redirected (Kaspersky; disputed by NIC.br)" },
      { value: "Valid HTTPS", label: "certificates on the fake sites" },
    ],
    timeline: [
      { date: "Earlier in 2016", text: "Certificates for the bank's domains are issued to the attackers." },
      { date: "22 Oct 2016", text: "DNS records are changed at the registrar; traffic flows to attacker servers." },
      { date: "~5 h later", text: "The bank regains control of its domains." },
      { date: "Apr 2017", text: "Kaspersky presents the case at its Security Analyst Summit." },
    ],
    fix: { registrarLock: true, dnssec: true, https: true },
    fixLabel: "Registry lock + MFA on the registrar account",
    modelNote:
      "The lab's registrar takeover preset is this attack: the attacker doesn't poison caches, they edit the real records. DNSSEC can't help when the attacker controls the zone — the account itself needs protection.",
    lessons: [
      "Your registrar account is as critical as your servers — protect it with MFA and registry lock.",
      "Watch Certificate Transparency logs for certificates you didn't request.",
      "Monitor your own DNS records for unexpected changes.",
    ],
    sources: [
      { label: "The Register: crooks hijack bank's DNS", url: "https://www.theregister.com/2017/04/05/hackers_take_over_banks_dns_system/" },
      { label: "Schneier on Security: Hacking a Brazilian bank", url: "https://www.schneier.com/blog/archives/2017/04/hacking_a_brazi.html" },
    ],
  },
  {
    id: "colonial-2021",
    title: "Colonial Pipeline ransomware",
    org: "Colonial Pipeline",
    year: 2021,
    hook: "One old VPN account, one reused password, no MFA — and fuel stopped flowing.",
    scenarioId: "ransomware",
    preset: "rdp",
    summary:
      "On 7 May 2021 Colonial Pipeline, which carries fuel across the US East Coast, found a ransom note on its IT systems and shut the pipeline down as a precaution. The attackers (the DarkSide group) had logged in through a legacy VPN account that was no longer meant to be used. Its password had turned up in an earlier leak, and the VPN had no multi-factor authentication.",
    impact: [
      { value: "~5,500 miles", label: "of pipeline shut down" },
      { value: "6 days", label: "of halted operations" },
      { value: "75 BTC", label: "ransom paid (about $4.4M then)" },
    ],
    timeline: [
      { date: "29 Apr 2021", text: "Attackers first sign in via the legacy VPN account (per Mandiant)." },
      { date: "6 May 2021", text: "About 100 GB of data is stolen." },
      { date: "7 May 2021", text: "Ransomware detonates on IT systems; Colonial halts the pipeline." },
      { date: "12 May 2021", text: "Pipeline restarts." },
      { date: "8 Jun 2021", text: "CEO confirms to the US Senate that the VPN had no MFA." },
    ],
    fix: { remoteAccess: "mfa" },
    fixLabel: "MFA on remote access (and remove unused accounts)",
    modelNote:
      "The lab's remote-access preset models a working password on a gateway that asks for nothing else. With MFA on remote access, the same password stops at the door.",
    lessons: [
      "Every remote-access account needs MFA — including old ones nobody remembers.",
      "Disable accounts that aren't used; they are invisible doors.",
      "Plan for the worst: segmentation and offline backups decide how long recovery takes.",
    ],
    sources: [
      { label: "TechTarget: compromised Colonial password was reused", url: "https://www.techtarget.com/searchsecurity/news/252502216/Mandiant-Compromised-Colonial-Pipeline-password-was-reused" },
      { label: "Dark Reading: attack started via legacy VPN account", url: "https://www.darkreading.com/cyberattacks-data-breaches/colonial-pipeline-ceo-ransomware-attack-started-via-pilfered-legacy-vpn-account" },
    ],
  },
];

export const getCase = (id: string) => CASES.find((c) => c.id === id);
