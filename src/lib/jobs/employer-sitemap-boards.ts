// Large employers whose career site publishes a sitemap of its job pages, each page carrying schema.org JobPosting data (the data
// Google for Jobs requires), whatever job system runs behind it: Radancy, Avature, Eightfold, BrassRing, SuccessFactors or a custom
// site. One reader covers them all (employer-sitemap-feed.ts). From the measured hosts (scripts/jobsreport/sources/sitemap-hosts-measured.json),
// re-probed 2026-12-19: job links counted and one page checked for JobPosting data. Left out: Home Depot (no JobPosting data on its
// pages), Resideo (none found), Revolution (a venture firm's portfolio board), Clean Harbors and RB Global (no JobPosting data on their pages), and the Jibe sites (read through Jibe's API instead).
// `match` is the path every job link has; the employer named here is stored (pages often name a subsidiary or legal entity).

export interface EmployerSitemapBoard { employer: string; host: string; sitemaps: string[]; match: string }

export const EMPLOYER_SITEMAP_BOARDS: readonly EmployerSitemapBoard[] = [
  { employer: "Nike", host: "careers.nike.com", sitemaps: ["https://careers.nike.com/sitemap.xml"], match: "/job/" }, // 12,810 job links
  { employer: "Northrop Grumman", host: "jobs.northropgrumman.com", sitemaps: ["https://jobs.northropgrumman.com/careers/sitemap_index.xml?domain=ngc.com"], match: "/careers/job/" }, // 3,491 job links
  { employer: "Micron Technology", host: "careers.micron.com", sitemaps: ["https://careers.micron.com/careers/sitemap_index.xml?domain=micron.com"], match: "/careers/job/" }, // 3,041 job links
  { employer: "Encompass Health", host: "careers.encompasshealth.com", sitemaps: ["https://careers.encompasshealth.com/sitemap_index.xml"], match: "/job/" }, // 2,311 job links
  { employer: "BrightSpring Health Services", host: "careers.brightspringhealth.com", sitemaps: ["https://careers.brightspringhealth.com/sitemap.xml"], match: "/jobs/" }, // 2,587 job links
  { employer: "Quest Diagnostics", host: "careers.questdiagnostics.com", sitemaps: ["https://careers.questdiagnostics.com/sitemap.xml"], match: "/job/" }, // 2,143 job links
  { employer: "L3Harris", host: "careers.l3harris.com", sitemaps: ["https://careers.l3harris.com/sitemap.xml"], match: "/en/job/" }, // 2,247 job links
  { employer: "Takeda", host: "jobs.takeda.com", sitemaps: ["https://jobs.takeda.com/sitemap.xml"], match: "/job/" }, // 971 job links
  { employer: "Lam Research", host: "careers.lamresearch.com", sitemaps: ["https://careers.lamresearch.com/careers/sitemap_index.xml?domain=lamresearch.com"], match: "/careers/job/" }, // 1,407 job links
  { employer: "Spectrum Brands", host: "jobs.spectrum.com", sitemaps: ["https://jobs.spectrum.com/sitemap.xml"], match: "/job/" }, // 1,175 job links
  { employer: "Sysco", host: "careers.sysco.com", sitemaps: ["https://careers.sysco.com/sitemap.xml"], match: "/en/job/" }, // 1,502 job links
  { employer: "Amgen", host: "careers.amgen.com", sitemaps: ["https://careers.amgen.com/sitemap.xml"], match: "/en/job/" }, // 1,410 job links
  { employer: "Boeing", host: "jobs.boeing.com", sitemaps: ["https://jobs.boeing.com/sitemap.xml"], match: "/job/" }, // 972 job links
  { employer: "McKesson", host: "careers.mckesson.com", sitemaps: ["https://careers.mckesson.com/sitemap.xml"], match: "/en/job/" }, // 714 job links
  { employer: "Comcast", host: "jobs.comcast.com", sitemaps: ["https://jobs.comcast.com/sitemap.xml"], match: "/job/" }, // 636 job links
  { employer: "Synopsys", host: "careers.synopsys.com", sitemaps: ["https://careers.synopsys.com/sitemap.xml"], match: "/job/" }, // 776 job links
  { employer: "Sanofi", host: "jobs.sanofi.com", sitemaps: ["https://jobs.sanofi.com/sitemap.xml"], match: "/en/job/" }, // 1,088 job links
  { employer: "Palo Alto Networks", host: "jobs.paloaltonetworks.com", sitemaps: ["https://jobs.paloaltonetworks.com/sitemap.xml"], match: "/en/job/" }, // 1,212 job links
  { employer: "UniFirst", host: "jobs.unifirst.com", sitemaps: ["https://jobs.unifirst.com/sitemap.xml"], match: "/job/" }, // 732 job links
  { employer: "Uber", host: "jobs.uber.com", sitemaps: ["https://jobs.uber.com/sitemap.xml"], match: "/en/jobs/" }, // 921 job links
  { employer: "Fluor", host: "careers.fluor.com", sitemaps: ["https://careers.fluor.com/careers/sitemap_index.xml?domain=fluor.com"], match: "/careers/job/" }, // 818 job links
  { employer: "Keurig Dr Pepper", host: "careers.keurigdrpepper.com", sitemaps: ["https://careers.keurigdrpepper.com/sitemap.xml"], match: "/en/job/" }, // 724 job links
  { employer: "AstraZeneca", host: "careers.astrazeneca.com", sitemaps: ["https://careers.astrazeneca.com/sitemap.xml"], match: "/job/" }, // 500 job links
  { employer: "Molina Healthcare", host: "careers.molinahealthcare.com", sitemaps: ["https://careers.molinahealthcare.com/sitemap.xml"], match: "/job/" }, // 404 job links
  { employer: "Carrier", host: "jobs.carrier.com", sitemaps: ["https://jobs.carrier.com/sitemap.xml"], match: "/en/job/" }, // 841 job links
  { employer: "Baxter", host: "jobs.baxter.com", sitemaps: ["https://jobs.baxter.com/sitemap.xml"], match: "/en/job/" }, // 572 job links
  { employer: "BlackRock", host: "careers.blackrock.com", sitemaps: ["https://careers.blackrock.com/sitemap.xml"], match: "/job/" }, // 264 job links
  { employer: "Whirlpool", host: "jobs.whirlpool.com", sitemaps: ["https://jobs.whirlpool.com/careers/sitemap_index.xml?domain=whirlpool.com"], match: "/careers/job/" }, // 240 job links
  { employer: "Eversource", host: "jobs.eversource.com", sitemaps: ["https://jobs.eversource.com/sitemap.xml"], match: "/job/" }, // 200 job links
  { employer: "TriNet", host: "jobs.trinet.com", sitemaps: ["https://jobs.trinet.com/careers/sitemap_index.xml?domain=trinet.com"], match: "/careers/job/" }, // 138 job links
  { employer: "Insight Enterprises", host: "careers.insight.com", sitemaps: ["https://careers.insight.com/careers/sitemap_index.xml?domain=insight.com&microsite=jobs"], match: "/careers/job/" }, // 107 job links
  { employer: "Sunrun", host: "careers.sunrun.com", sitemaps: ["https://careers.sunrun.com/sitemap.xml"], match: "/job/" }, // 217 job links
  { employer: "Wolverine Worldwide", host: "careers.wolverineworldwide.com", sitemaps: ["https://careers.wolverineworldwide.com/sitemap.xml"], match: "/job/" }, // 204 job links
  { employer: "Haleon", host: "careers.haleon.com", sitemaps: ["https://careers.haleon.com/careers/sitemap_index.xml?domain=haleon.com"], match: "/careers/job/" }, // 233 job links
  { employer: "J.Jill", host: "jobs.jjill.com", sitemaps: ["https://jobs.jjill.com/sitemap.xml"], match: "/job/" }, // 183 job links
  { employer: "Lamb Weston", host: "careers.lambweston.com", sitemaps: ["https://careers.lambweston.com/sitemap.xml"], match: "/job/" }, // 100 job links
  { employer: "Chevron", host: "careers.chevron.com", sitemaps: ["https://careers.chevron.com/sitemap.xml"], match: "/job/" }, // 131 job links
  { employer: "Carnival", host: "jobs.carnival.com", sitemaps: ["https://jobs.carnival.com/sitemap.xml"], match: "/job/" }, // 129 job links
  { employer: "Verra Mobility", host: "careers.verramobility.com", sitemaps: ["https://careers.verramobility.com/sitemap.xml"], match: "/job/" }, // 72 job links
  { employer: "SharkNinja", host: "careers.sharkninja.com", sitemaps: ["https://careers.sharkninja.com/sitemap.xml"], match: "/job/" }, // 181 job links
  { employer: "Jack Henry", host: "careers.jackhenry.com", sitemaps: ["https://careers.jackhenry.com/sitemap.xml"], match: "/job/" }, // 86 job links
  { employer: "Destination XL", host: "careers.dxl.com", sitemaps: ["https://careers.dxl.com/sitemap.xml"], match: "/job/" }, // 81 job links
  { employer: "Encore Capital Group", host: "careers.encorecapital.com", sitemaps: ["https://careers.encorecapital.com/sitemap.xml"], match: "/en/job/" }, // 51 job links
]
