// Large employers whose career site publishes a sitemap of its job pages, each page carrying schema.org JobPosting data (the data
// Google for Jobs requires), whatever job system runs behind it: Radancy, Avature, Eightfold, BrassRing, SuccessFactors or a custom
// site. One reader covers them all (employer-sitemap-feed.ts). From the measured hosts (scripts/jobsreport/sources/sitemap-hosts-measured.json),
// re-probed 2026-12-19: job links counted and one page checked for JobPosting data. Left out: Home Depot (no JobPosting data on its
// pages), Resideo (none found), Revolution (a venture firm's portfolio board), Clean Harbors and RB Global (no JobPosting data on their pages), and the Jibe sites (read through Jibe's API instead).
// `match` is the path every job link has; the employer named here is stored (pages often name a subsidiary or legal entity).

export interface EmployerSitemapBoard {
  employer: string
  host: string
  sitemaps: string[]
  match: string
  /** How a job page is read (default JobPosting JSON-LD): SuccessFactors microdata, Taleo's requisition array, Avature's fields. */
  format?: 'jsonld' | 'microdata' | 'taleo' | 'avature'
  /** A one-state employer's state, for Taleo sections whose pages name only the town or campus. */
  state?: string
  /** A US employer whose "Remote Work" jobs are US jobs (ManTech, a US government contractor): they are kept as "Remote, United States". */
  remoteUs?: boolean
  /** Every job is in the US (ADMA Biologics' plasma centers): the state a job link names is trusted even when its ZIP code is wrong. */
  usOnly?: boolean
  /** Avature sites publish no job sitemap: their search page (paged with jobOffset) lists the jobs instead. */
  search?: string
  /** New job pages fetched per run (default SITEMAP_MAX_NEW_PER_BOARD): a large board that is all in one region. */
  maxNew?: number
  /**
   * The Louisville region (regional-employer-boards.ts) by the town each job link names ("/job/louisville/...",
   * "...-us-ky-louisville-..."): 'first' fetches those links before the rest, 'only' fetches no other (a national board of
   * restaurant or store jobs whose regional office jobs are what we want).
   */
  region?: 'first' | 'only'
  /**
   * Url prefixes of the same employer's other job system (its Workday board, which the crawler reads): a job whose title is
   * already live there is not added again from this site.
   */
  alsoHeld?: string[]
}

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
  { employer: "J.Jill", host: "jobs.jjill.com", sitemaps: ["https://jobs.jjill.com/sitemap.xml"], match: "/job/" }, // 183 job links
  { employer: "Lamb Weston", host: "careers.lambweston.com", sitemaps: ["https://careers.lambweston.com/sitemap.xml"], match: "/job/" }, // 100 job links
  { employer: "Chevron", host: "careers.chevron.com", sitemaps: ["https://careers.chevron.com/sitemap.xml"], match: "/job/" }, // 131 job links
  { employer: "Carnival", host: "jobs.carnival.com", sitemaps: ["https://jobs.carnival.com/sitemap.xml"], match: "/job/" }, // 129 job links
  { employer: "Verra Mobility", host: "careers.verramobility.com", sitemaps: ["https://careers.verramobility.com/sitemap.xml"], match: "/job/" }, // 72 job links
  { employer: "SharkNinja", host: "careers.sharkninja.com", sitemaps: ["https://careers.sharkninja.com/sitemap.xml"], match: "/job/" }, // 181 job links
  { employer: "Jack Henry", host: "careers.jackhenry.com", sitemaps: ["https://careers.jackhenry.com/sitemap.xml"], match: "/job/" }, // 86 job links
  { employer: "Destination XL", host: "careers.dxl.com", sitemaps: ["https://careers.dxl.com/sitemap.xml"], match: "/job/" }, // 81 job links
  { employer: "Encore Capital Group", host: "careers.encorecapital.com", sitemaps: ["https://careers.encorecapital.com/sitemap.xml"], match: "/en/job/" }, // 51 job links
  // Added 2026-12-20 (owner: build the Taleo, Avature, SuccessFactors and Radancy readers): career sites we held jobs from, re-probed
  // that day for a job sitemap (or Avature search pages), robots rules that allow job pages, and readable job data.
  { employer: "Chipotle", host: "jobs.chipotle.com", sitemaps: ["https://jobs.chipotle.com/sitemap.xml"], match: "/job/" }, // Radancy, 8,367 job links
  { employer: "UnitedHealth Group", host: "careers.unitedhealthgroup.com", sitemaps: ["https://careers.unitedhealthgroup.com/sitemap.xml"], match: "/job/" }, // Radancy, 6,408 job links
  { employer: "CommonSpirit Health", host: "www.commonspirit.careers", sitemaps: ["https://www.commonspirit.careers/sitemap.xml"], match: "/job/" }, // Radancy, 6,022 job links
  { employer: "Vinci", host: "jobs.vinci.com", sitemaps: ["https://jobs.vinci.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 5,691 job links
  { employer: "7-Eleven", host: "careers.7-eleven.com", sitemaps: ["https://careers.7-eleven.com/sitemap.xml"], match: "/job/" }, // Radancy, 4,432 job links
  { employer: "Bayer", host: "jobs.bayer.com", sitemaps: ["https://jobs.bayer.com/sitemap.xml"], match: "/fr/job/" }, // Radancy, 4,032 job links
  { employer: "Kaiser Permanente", host: "www.kaiserpermanentejobs.org", sitemaps: ["https://www.kaiserpermanentejobs.org/sitemap.xml"], match: "/job/" }, // Radancy, 3,066 job links
  { employer: "Genuine Parts Company", host: "jobs.genpt.com", sitemaps: ["https://jobs.genpt.com/sitemap.xml"], match: "/job/" }, // Radancy, 2,240 job links
  { employer: "Enhabit Home Health & Hospice", host: "careers.enhabit.com", sitemaps: ["https://careers.enhabit.com/sitemap.xml"], match: "/job/" }, // Radancy, 2,052 job links
  { employer: "USPI", host: "careers.uspi.com", sitemaps: ["https://careers.uspi.com/sitemap.xml"], match: "/job/" }, // Radancy, 1,859 job links
  { employer: "L'Or\u00e9al", host: "careers.loreal.com", sitemaps: ["https://careers.loreal.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 1,454 job links
  { employer: "Cargill", host: "careers.cargill.com", sitemaps: ["https://careers.cargill.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 1,444 job links
  { employer: "Northwestern Medicine", host: "jobs.nm.org", sitemaps: ["https://jobs.nm.org/sitemap.xml"], match: "/job/" }, // Radancy, 1,406 job links
  { employer: "ScionHealth", host: "jobs.scionhealth.com", sitemaps: ["https://jobs.scionhealth.com/sitemap.xml"], match: "/job/", region: 'first' }, // Radancy, 1,298 job links (31 in the Louisville region, its headquarters)
  { employer: "IKEA", host: "jobs.ikea.com", sitemaps: ["https://jobs.ikea.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 1,207 job links
  { employer: "Aldi US", host: "careers.aldi.us", sitemaps: ["https://careers.aldi.us/sitemap.xml"], match: "/job/" }, // Radancy, 1,129 job links
  { employer: "Ford", host: "www.careers.ford.com", sitemaps: ["https://www.careers.ford.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 835 job links
  { employer: "University Health San Antonio", host: "careers.universityhealth.com", sitemaps: ["https://careers.universityhealth.com/sitemap.xml"], match: "/job/" }, // Radancy, 810 job links
  { employer: "Equinox", host: "careers.equinox.com", sitemaps: ["https://careers.equinox.com/sitemap.xml"], match: "/job/" }, // Radancy, 730 job links
  { employer: "Heartland Veterinary Partners", host: "jobs.heartlandvetpartners.com", sitemaps: ["https://jobs.heartlandvetpartners.com/sitemap.xml"], match: "/job/" }, // Radancy, 667 job links
  { employer: "Intuit", host: "jobs.intuit.com", sitemaps: ["https://jobs.intuit.com/sitemap.xml"], match: "/job/" }, // Radancy, 616 job links
  { employer: "PSAV", host: "jobs.encoreglobal.com", sitemaps: ["https://jobs.encoreglobal.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 569 job links
  { employer: "ING", host: "careers.ing.com", sitemaps: ["https://careers.ing.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 560 job links
  { employer: "Mettler-Toledo", host: "jobs.mt.com", sitemaps: ["https://jobs.mt.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 551 job links
  { employer: "Terracon", host: "careers.terracon.com", sitemaps: ["https://careers.terracon.com/sitemap.xml"], match: "/job/" }, // Radancy, 500 job links
  { employer: "Walgreens", host: "jobs.walgreens.com", sitemaps: ["https://jobs.walgreens.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 500 job links
  { employer: "Akron Childrens Hospital", host: "careers.akronchildrens.org", sitemaps: ["https://careers.akronchildrens.org/sitemap.xml"], match: "/job/" }, // Radancy, 485 job links
  { employer: "Dauch (American Axle & Manufacturing)", host: "careers.dauch.com", sitemaps: ["https://careers.dauch.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 382 job links
  { employer: "Arm", host: "careers.arm.com", sitemaps: ["https://careers.arm.com/sitemap.xml"], match: "/job/" }, // Radancy, 382 job links
  { employer: "Premise Health", host: "jobs.premisehealth.com", sitemaps: ["https://jobs.premisehealth.com/sitemap.xml"], match: "/job/" }, // Radancy, 361 job links
  { employer: "Saia", host: "jobs.saia.com", sitemaps: ["https://jobs.saia.com/sitemap.xml"], match: "/job/" }, // Radancy, 360 job links
  { employer: "TTEC", host: "www.ttecjobs.com", sitemaps: ["https://www.ttecjobs.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 352 job links
  { employer: "Sound Physicians", host: "careers.soundphysicians.com", sitemaps: ["https://careers.soundphysicians.com/sitemap.xml"], match: "/job/" }, // Radancy, 348 job links
  { employer: "Moody's", host: "careers.moodys.com", sitemaps: ["https://careers.moodys.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 308 job links
  { employer: "Charles Schwab", host: "www.schwabjobs.com", sitemaps: ["https://www.schwabjobs.com/sitemap-index.xml", "https://www.schwabjobs.com/sitemap.xml", "https://www.schwabjobs.com/sitemap-jobs.xml", "https://www.schwabjobs.com/sitemap-locations.xml", "https://www.schwabjobs.com/sitemap-content.xml", "https://www.schwabjobs.com/sitemap"], match: "/job/" }, // Radancy, 304 job links
  { employer: "OnTrac", host: "jobs.ontrac.com", sitemaps: ["https://jobs.ontrac.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 279 job links
  { employer: "Parexel", host: "jobs.parexel.com", sitemaps: ["https://jobs.parexel.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 272 job links
  { employer: "Six Flags Entertainment", host: "jobs.sixflags.com", sitemaps: ["https://jobs.sixflags.com/sitemap.xml"], match: "/job/" }, // Radancy, 255 job links
  { employer: "MemorialCare Health System", host: "careers.memorialcare.org", sitemaps: ["https://careers.memorialcare.org/sitemap.xml"], match: "/job/" }, // Radancy, 254 job links
  { employer: "A&O Shearman", host: "careers.aoshearman.com", sitemaps: ["https://careers.aoshearman.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 247 job links
  { employer: "Carnival", host: "jobs.carnivalcorp.com", sitemaps: ["https://jobs.carnivalcorp.com/sitemap.xml"], match: "/job/" }, // Radancy, 229 job links
  { employer: "Veeam", host: "careers.veeam.com", sitemaps: ["https://careers.veeam.com/sitemap.xml"], match: "/job/" }, // Radancy, 213 job links
  { employer: "Alter Domus", host: "careers.alterdomus.com", sitemaps: ["https://careers.alterdomus.com/en/sitemap.xml", "https://careers.alterdomus.com/en/jobs_sitemap.xml"], match: "/en/job/" }, // Radancy, 205 job links
  { employer: "PerkinElmer", host: "jobs.perkinelmer.com", sitemaps: ["https://jobs.perkinelmer.com/sitemap.xml"], match: "/job/" }, // Radancy, 186 job links
  { employer: "Santander US", host: "www.santandercareers.com", sitemaps: ["https://www.santandercareers.com/sitemap.xml"], match: "/job/" }, // Radancy, 183 job links
  { employer: "Consor", host: "careers.consoreng.com", sitemaps: ["https://careers.consoreng.com/sitemap.xml"], match: "/job/" }, // Radancy, 168 job links
  { employer: "Revvity", host: "jobs.revvity.com", sitemaps: ["https://jobs.revvity.com/sitemap.xml"], match: "/job/" }, // Radancy, 150 job links
  { employer: "Rady Childrens Health Services SAN Diego", host: "jobs.rchsd.org", sitemaps: ["https://jobs.rchsd.org/sitemap.xml"], match: "/job/" }, // Radancy, 146 job links
  { employer: "CareSource", host: "careers.caresource.com", sitemaps: ["https://careers.caresource.com/sitemap.xml"], match: "/job/" }, // Radancy, 123 job links
  { employer: "University of St. Augustine for Health Sciences", host: "careers.usa.edu", sitemaps: ["https://careers.usa.edu/sitemap.xml"], match: "/job/" }, // Radancy, 84 job links
  { employer: "City National Bank of Florida", host: "careers.citynational.com", sitemaps: ["https://careers.citynational.com/sitemap.xml"], match: "/job/" }, // Radancy, 75 job links
  { employer: "John Muir Health", host: "careers.johnmuirhealth.com", sitemaps: ["https://careers.johnmuirhealth.com/sitemap.xml"], match: "/job/" }, // Radancy, 65 job links
  { employer: "MassMutual", host: "careers.massmutual.com", sitemaps: ["https://careers.massmutual.com/sitemap.xml", "https://careers.massmutual.com/jobs_sitemap.xml"], match: "/job/" }, // Radancy, 64 job links
  { employer: "Primient", host: "careers.primient.com", sitemaps: ["https://careers.primient.com/sitemap.xml"], match: "/job/" }, // Radancy, 44 job links
  { employer: "Audible", host: "www.audiblecareers.com", sitemaps: ["https://www.audiblecareers.com/sitemap.xml"], match: "/job/" }, // Radancy, 43 job links
  { employer: "Performance Health", host: "jobs.performancehealth.com", sitemaps: ["https://jobs.performancehealth.com/sitemap.xml"], match: "/job/" }, // Radancy, 40 job links
  { employer: "Inland Empire Health Plan", host: "careers.iehp.org", sitemaps: ["https://careers.iehp.org/sitemap.xml"], match: "/job/" }, // Radancy, 35 job links
  { employer: "Radancy", host: "jobs.radancy.com", sitemaps: ["https://jobs.radancy.com/sitemap.xml"], match: "/en/job/" }, // Radancy, 32 job links
  { employer: "HCLTech", host: "careers.hcltech.com", sitemaps: ["https://careers.hcltech.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 13,777 job links
  { employer: "EY", host: "careers.ey.com", sitemaps: ["https://careers.ey.com/sitemap.xml"], match: "/ey/job/", format: 'microdata' }, // SuccessFactors, 10,282 job links
  { employer: "Tractor Supply", host: "www.tractorsupply.careers", sitemaps: ["https://www.tractorsupply.careers/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 6,928 job links
  { employer: "Capgemini Invent", host: "careers.capgemini.com", sitemaps: ["https://careers.capgemini.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 6,282 job links
  { employer: "Wipro", host: "careers.wipro.com", sitemaps: ["https://careers.wipro.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 6,002 job links
  { employer: "TE Connectivity", host: "careers.te.com", sitemaps: ["https://careers.te.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 2,600 job links
  { employer: "L3Harris", host: "jobs.l3harris.com", sitemaps: ["https://jobs.l3harris.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 2,329 job links
  { employer: "Ross Stores", host: "careers.rossstores.com", sitemaps: ["https://careers.rossstores.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 2,327 job links
  { employer: "DSV", host: "jobs.dsv.com", sitemaps: ["https://jobs.dsv.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 2,031 job links
  { employer: "Edwards Vacuum", host: "www.jobs.atlascopcogroup.com", sitemaps: ["https://www.jobs.atlascopcogroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,856 job links
  { employer: "CNH Industrial N.V.", host: "join.cnh.com", sitemaps: ["https://join.cnh.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,765 job links
  { employer: "Coca-Cola North America bottlers (CONA)", host: "conaservices.jobs2web.com", sitemaps: ["https://conaservices.jobs2web.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,314 job links
  { employer: "GXO", host: "jobs.gxo.com", sitemaps: ["https://jobs.gxo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,237 job links
  { employer: "State of Florida", host: "jobs.myflorida.com", sitemaps: ["https://jobs.myflorida.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,171 job links
  { employer: "Celestica", host: "careers.celestica.com", sitemaps: ["https://careers.celestica.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,121 job links
  { employer: "Kuehne+Nagel", host: "careers.kuehne-nagel.com", sitemaps: ["https://careers.kuehne-nagel.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,120 job links
  { employer: "Westinghouse Electric", host: "careers.westinghousenuclear.com", sitemaps: ["https://careers.westinghousenuclear.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,119 job links
  { employer: "Dufry", host: "careers.dufry.com", sitemaps: ["https://careers.dufry.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 1,021 job links
  { employer: "Duke University", host: "careers.duke.edu", sitemaps: ["https://careers.duke.edu/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 982 job links
  { employer: "Vestas", host: "careers.vestas.com", sitemaps: ["https://careers.vestas.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 960 job links
  { employer: "Boehringer Ingelheim", host: "jobs.boehringer-ingelheim.com", sitemaps: ["https://jobs.boehringer-ingelheim.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 893 job links
  { employer: "Kiewit", host: "kiewitcareers.kiewit.com", sitemaps: ["https://kiewitcareers.kiewit.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 880 job links
  { employer: "Black & Veatch", host: "careers.bv.com", sitemaps: ["https://careers.bv.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 810 job links
  { employer: "Ametek", host: "jobs.ametek.com", sitemaps: ["https://jobs.ametek.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 810 job links
  { employer: "ZF North America", host: "jobs.zf.com", sitemaps: ["https://jobs.zf.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 794 job links
  { employer: "BASF", host: "basf.jobs", sitemaps: ["https://basf.jobs/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 777 job links
  { employer: "Danfoss", host: "jobs.danfoss.com", sitemaps: ["https://jobs.danfoss.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 729 job links
  { employer: "Northeast Grocery", host: "careers.northeastgrocery.com", sitemaps: ["https://careers.northeastgrocery.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 695 job links
  { employer: "QuikTrip", host: "careers.quiktrip.com", sitemaps: ["https://careers.quiktrip.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 676 job links
  { employer: "Schaeffler", host: "jobs.schaeffler.com", sitemaps: ["https://jobs.schaeffler.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 663 job links
  { employer: "HII Mission Technologies", host: "jobs.hii-tsd.com", sitemaps: ["https://jobs.hii-tsd.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 662 job links
  { employer: "Aecon Group", host: "jobs.aecon.com", sitemaps: ["https://jobs.aecon.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 637 job links
  { employer: "Super Micro Computer", host: "jobs.supermicro.com", sitemaps: ["https://jobs.supermicro.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 634 job links
  { employer: "Hubbell", host: "careers.hubbell.com", sitemaps: ["https://careers.hubbell.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 630 job links
  { employer: "Philips", host: "jobs.bam.com", sitemaps: ["https://jobs.bam.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 625 job links
  { employer: "Nutrien", host: "jobs.nutrien.com", sitemaps: ["https://jobs.nutrien.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 610 job links
  { employer: "Cemex", host: "jobs.cemex.com", sitemaps: ["https://jobs.cemex.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 610 job links
  { employer: "Amrize", host: "careers.amrize.com", sitemaps: ["https://careers.amrize.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 600 job links
  { employer: "Volvo Group North America", host: "jobs.volvogroup.com", sitemaps: ["https://jobs.volvogroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 593 job links
  { employer: "Novo Nordisk", host: "careers.novonordisk.com", sitemaps: ["https://careers.novonordisk.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 587 job links
  { employer: "Andritz", host: "careers.andritz.com", sitemaps: ["https://careers.andritz.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 578 job links
  { employer: "Teradyne", host: "jobs.teradyne.com", sitemaps: ["https://jobs.teradyne.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 560 job links
  { employer: "Inspired Education", host: "jobs.inspirededu.com", sitemaps: ["https://jobs.inspirededu.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 545 job links
  { employer: "JE Dunn Construction", host: "jobs.jedunn.com", sitemaps: ["https://jobs.jedunn.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 518 job links
  { employer: "Nomura", host: "careers.nomura.com", sitemaps: ["https://careers.nomura.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 500 job links
  { employer: "Baylor College Of Medicine", host: "jobs.bcm.edu", sitemaps: ["https://jobs.bcm.edu/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 497 job links
  { employer: "Under Armour", host: "careers.underarmour.com", sitemaps: ["https://careers.underarmour.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 497 job links
  { employer: "Purdue University-Main Campus", host: "careers.purdue.edu", sitemaps: ["https://careers.purdue.edu/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 493 job links
  { employer: "Mohawk Industries", host: "careers.mohawkind.com", sitemaps: ["https://careers.mohawkind.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 491 job links
  { employer: "Churchill Downs", host: "jobs.churchilldowns.com", sitemaps: ["https://jobs.churchilldowns.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 490 job links
  { employer: "Arthrex", host: "careers.arthrex.com", sitemaps: ["https://careers.arthrex.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 480 job links
  { employer: "Reckitt", host: "careers.reckitt.com", sitemaps: ["https://careers.reckitt.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 453 job links
  { employer: "Leonardo DRS", host: "careers.leonardodrs.com", sitemaps: ["https://careers.leonardodrs.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 445 job links
  { employer: "State of Indiana", host: "workforindiana.in.gov", sitemaps: ["https://workforindiana.in.gov/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 443 job links
  { employer: "Mahle", host: "careers.mahle.com", sitemaps: ["https://careers.mahle.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 436 job links
  { employer: "Duval County Public Schools", host: "jobs.duvalschools.org", sitemaps: ["https://jobs.duvalschools.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 401 job links
  { employer: "Newell Brands", host: "jobs.newellbrands.com", sitemaps: ["https://jobs.newellbrands.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 399 job links
  { employer: "University of Cincinnati", host: "jobs.uc.edu", sitemaps: ["https://jobs.uc.edu/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 397 job links
  { employer: "Freeport-McMoRan", host: "jobs.fcx.com", sitemaps: ["https://jobs.fcx.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 373 job links
  { employer: "Southern Glazer's Wine & Spirits", host: "recruiting.southernglazers.com", sitemaps: ["https://recruiting.southernglazers.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 361 job links
  { employer: "Modine Manufacturing", host: "careers.modine.com", sitemaps: ["https://careers.modine.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 360 job links
  { employer: "GFT", host: "jobs.gft.com", sitemaps: ["https://jobs.gft.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 360 job links
  { employer: "Nord Anglia Education", host: "careers.nordanglia.com", sitemaps: ["https://careers.nordanglia.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 359 job links
  { employer: "NextEra Energy", host: "jobs.nexteraenergy.com", sitemaps: ["https://jobs.nexteraenergy.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 349 job links
  { employer: "Attentive", host: "careers.thehersheycompany.com", sitemaps: ["https://careers.thehersheycompany.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 348 job links
  { employer: "PCL Construction", host: "careers.pcl.com", sitemaps: ["https://careers.pcl.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 345 job links
  { employer: "Newport News Shipbuilding", host: "careers.huntingtoningalls.com", sitemaps: ["https://careers.huntingtoningalls.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 339 job links
  { employer: "State of Illinois", host: "illinois.jobs2web.com", sitemaps: ["https://illinois.jobs2web.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 338 job links
  { employer: "Gainwell Technologies", host: "jobs.gainwelltechnologies.com", sitemaps: ["https://jobs.gainwelltechnologies.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 331 job links
  { employer: "Grundfos US", host: "jobs.grundfos.com", sitemaps: ["https://jobs.grundfos.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 330 job links
  { employer: "Dana", host: "jobs.dana.com", sitemaps: ["https://jobs.dana.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 326 job links
  { employer: "TK Elevator", host: "careers.tkelevator.com", sitemaps: ["https://careers.tkelevator.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 325 job links
  { employer: "TechnipFMC", host: "careers.technipfmc.com", sitemaps: ["https://careers.technipfmc.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 325 job links
  { employer: "W.W. Grainger", host: "jobs.grainger.com", sitemaps: ["https://jobs.grainger.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 323 job links
  { employer: "Commercial Metals", host: "jobs.cmc.com", sitemaps: ["https://jobs.cmc.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 315 job links
  { employer: "State of Arkansas", host: "arcareers.arkansas.gov", sitemaps: ["https://arcareers.arkansas.gov/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 315 job links
  { employer: "CHS", host: "careers.chsinc.com", sitemaps: ["https://careers.chsinc.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 312 job links
  { employer: "Daiichi Sankyo", host: "careers.daiichisankyo.com", sitemaps: ["https://careers.daiichisankyo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 309 job links
  { employer: "Ingersoll Rand", host: "careers.irco.com", sitemaps: ["https://careers.irco.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 306 job links
  { employer: "dormakaba Holding", host: "jobs.dormakaba.com", sitemaps: ["https://jobs.dormakaba.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 302 job links
  { employer: "Nucor", host: "jobs.nucor.com", sitemaps: ["https://jobs.nucor.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 301 job links
  { employer: "Core Natural Resources", host: "careers.cn.ca", sitemaps: ["https://careers.cn.ca/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 283 job links
  { employer: "Trulieve Cannabis", host: "careers.trulieve.com", sitemaps: ["https://careers.trulieve.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 281 job links
  { employer: "Domtar", host: "jobs.domtar.com", sitemaps: ["https://jobs.domtar.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 279 job links
  { employer: "Lear", host: "jobs.lear.com", sitemaps: ["https://jobs.lear.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 274 job links
  { employer: "Hyundai Motor America", host: "careers-americas.hyundai.com", sitemaps: ["https://careers-americas.hyundai.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 270 job links
  { employer: "Lincoln Electric Holdings", host: "jobs.lincolnelectric.com", sitemaps: ["https://jobs.lincolnelectric.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 268 job links
  { employer: "Tenneco", host: "jobs.tenneco.com", sitemaps: ["https://jobs.tenneco.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 258 job links
  { employer: "Allegro About", host: "careers.allegro.eu", sitemaps: ["https://careers.allegro.eu/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 258 job links
  { employer: "Worldwide Flight Services", host: "jobs.wfs.aero", sitemaps: ["https://jobs.wfs.aero/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 253 job links
  { employer: "McCormick", host: "careers.mccormick.com", sitemaps: ["https://careers.mccormick.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 252 job links
  { employer: "West Pharmaceutical Services", host: "careers.westpharma.com", sitemaps: ["https://careers.westpharma.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 251 job links
  { employer: "Royal Caribbean Group", host: "jobs.royalcaribbeangroup.com", sitemaps: ["https://jobs.royalcaribbeangroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 247 job links
  { employer: "Glanbia", host: "careers.glanbia.com", sitemaps: ["https://careers.glanbia.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 245 job links
  { employer: "Dentsply Sirona", host: "careers.dentsplysirona.com", sitemaps: ["https://careers.dentsplysirona.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 244 job links
  { employer: "Gerdau", host: "jobs.gerdau.com", sitemaps: ["https://jobs.gerdau.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 243 job links
  { employer: "Univar Solutions", host: "careers.univarsolutions.com", sitemaps: ["https://careers.univarsolutions.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 239 job links
  { employer: "Mers Missouri Goodwill Industries", host: "careers.mersgoodwill.org", sitemaps: ["https://careers.mersgoodwill.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 237 job links
  { employer: "Innomotics", host: "jobs.innomotics.com", sitemaps: ["https://jobs.innomotics.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 236 job links
  { employer: "RWE Clean Energy", host: "jobs.rwe.com", sitemaps: ["https://jobs.rwe.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 235 job links
  { employer: "Arkema", host: "jobs.arkema.com", sitemaps: ["https://jobs.arkema.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 234 job links
  { employer: "BALL", host: "jobs.ball.com", sitemaps: ["https://jobs.ball.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 231 job links
  { employer: "SPX Technologies", host: "careers.spx.com", sitemaps: ["https://careers.spx.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 230 job links
  { employer: "Bausch + Lomb", host: "careers.bauschlomb.com", sitemaps: ["https://careers.bauschlomb.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 226 job links
  { employer: "SMBC Americas", host: "careers.smbcgroup.com", sitemaps: ["https://careers.smbcgroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 220 job links
  { employer: "Owens Corning", host: "careers.owenscorning.com", sitemaps: ["https://careers.owenscorning.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 219 job links
  { employer: "Verano Holdings", host: "careers.verano.com", sitemaps: ["https://careers.verano.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 219 job links
  { employer: "Hensel Phelps", host: "careers.henselphelps.com", sitemaps: ["https://careers.henselphelps.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 218 job links
  { employer: "Jeld-Wen", host: "jobs.jeld-wen.com", sitemaps: ["https://jobs.jeld-wen.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 213 job links
  { employer: "EnerSys", host: "jobs.enersys.com", sitemaps: ["https://jobs.enersys.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 211 job links
  { employer: "KUKA", host: "jobs.kuka.com", sitemaps: ["https://jobs.kuka.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 211 job links
  { employer: "Health & Hospital Corporation of Marion County", host: "careers.hhcorp.org", sitemaps: ["https://careers.hhcorp.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 211 job links
  { employer: "Simplot Company Foundation", host: "careers.simplot.com", sitemaps: ["https://careers.simplot.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 206 job links
  { employer: "McDonald's", host: "jobs.mcdonalds.com", sitemaps: ["https://jobs.mcdonalds.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 202 job links
  { employer: "Swiss Re Americas", host: "careers.swissre.com", sitemaps: ["https://careers.swissre.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 200 job links
  { employer: "Gates Foundation Trust", host: "careers.gates.com", sitemaps: ["https://careers.gates.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 190 job links
  { employer: "Ryerson Holding", host: "careers.ryerson.com", sitemaps: ["https://careers.ryerson.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 187 job links
  { employer: "Jet Aviation", host: "jobs.jetaviation.com", sitemaps: ["https://jobs.jetaviation.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 184 job links
  { employer: "Rich Products", host: "careers.rich.com", sitemaps: ["https://careers.rich.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 180 job links
  { employer: "Element Solutions", host: "careers.elementsolutionsinc.com", sitemaps: ["https://careers.elementsolutionsinc.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 179 job links
  { employer: "Terra Insights", host: "careers.orica.com", sitemaps: ["https://careers.orica.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 177 job links
  { employer: "United Launch Alliance", host: "jobs.ulalaunch.com", sitemaps: ["https://jobs.ulalaunch.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 171 job links
  { employer: "LyondellBasell Industries N.V.", host: "careers.lyondellbasell.com", sitemaps: ["https://careers.lyondellbasell.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 169 job links
  { employer: "IGT", host: "jobs.igt.com", sitemaps: ["https://jobs.igt.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 169 job links
  { employer: "Excelitas Technologies", host: "jobs.excelitas.com", sitemaps: ["https://jobs.excelitas.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 168 job links
  { employer: "Chobani", host: "careers.chobani.com", sitemaps: ["https://careers.chobani.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 164 job links
  { employer: "Shiseido", host: "careers.shiseido.com", sitemaps: ["https://careers.shiseido.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 163 job links
  { employer: "Flowers Foods", host: "careers.flowersfoods.com", sitemaps: ["https://careers.flowersfoods.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 163 job links
  { employer: "CLAAS of America", host: "recruiting.claas.com", sitemaps: ["https://recruiting.claas.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 163 job links
  { employer: "State of Vermont", host: "careers.vermont.gov", sitemaps: ["https://careers.vermont.gov/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 161 job links
  { employer: "Barton Malow", host: "careers.bartonmalow.com", sitemaps: ["https://careers.bartonmalow.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 160 job links
  { employer: "Governing Council Of The University Of Toronto", host: "jobs.utoronto.ca", sitemaps: ["https://jobs.utoronto.ca/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 160 job links
  { employer: "Teleflex", host: "careers.teleflex.com", sitemaps: ["https://careers.teleflex.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 157 job links
  { employer: "BioNTech", host: "jobs.biontech.com", sitemaps: ["https://jobs.biontech.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 157 job links
  { employer: "Syensqo", host: "careers.syensqo.com", sitemaps: ["https://careers.syensqo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 157 job links
  { employer: "Fulton County Schools", host: "jobs.fultonschools.org", sitemaps: ["https://jobs.fultonschools.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 157 job links
  { employer: "Paramount", host: "careers.paramount.com", sitemaps: ["https://careers.paramount.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 154 job links
  { employer: "Metlen Energy & Metals", host: "careers.metlen.com", sitemaps: ["https://careers.metlen.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 151 job links
  { employer: "Southwire", host: "careers.southwire.com", sitemaps: ["https://careers.southwire.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 148 job links
  { employer: "Optimum Communications (Altice USA)", host: "www.optimumcareers.com", sitemaps: ["https://www.optimumcareers.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 147 job links
  { employer: "Veeco Instruments", host: "careers.veeco.com", sitemaps: ["https://careers.veeco.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 146 job links
  { employer: "Festo USA", host: "jobs.festo.com", sitemaps: ["https://jobs.festo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 144 job links
  { employer: "Octave Specialty Group", host: "careers.octave.com", sitemaps: ["https://careers.octave.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 143 job links
  { employer: "STADA Global", host: "jobs.stada.com", sitemaps: ["https://jobs.stada.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 141 job links
  { employer: "Kennametal", host: "jobs.kennametal.com", sitemaps: ["https://jobs.kennametal.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 140 job links
  { employer: "Olympus America", host: "careers.olympusamerica.com", sitemaps: ["https://careers.olympusamerica.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 139 job links
  { employer: "Firstsource", host: "careers.firstsource.com", sitemaps: ["https://careers.firstsource.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 139 job links
  { employer: "Enerflex", host: "jobs.enerflex.com", sitemaps: ["https://jobs.enerflex.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 136 job links
  { employer: "Tradebe", host: "careers.tradebe.com", sitemaps: ["https://careers.tradebe.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 136 job links
  { employer: "AngloGold Ashanti", host: "careers.anglogoldashanti.com", sitemaps: ["https://careers.anglogoldashanti.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 134 job links
  { employer: "Farmers Insurance", host: "jobs.farmersinsurance.com", sitemaps: ["https://jobs.farmersinsurance.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 131 job links
  { employer: "Belden", host: "careers.belden.com", sitemaps: ["https://careers.belden.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 131 job links
  { employer: "Day & Zimmermann", host: "jobs.dayzim.com", sitemaps: ["https://jobs.dayzim.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 130 job links
  { employer: "Constellium", host: "jobs.constellium.com", sitemaps: ["https://jobs.constellium.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 130 job links
  { employer: "KWS Seeds", host: "jobs.kws.com", sitemaps: ["https://jobs.kws.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 130 job links
  { employer: "Coty", host: "careers.coty.com", sitemaps: ["https://careers.coty.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 128 job links
  { employer: "Columbus McKinnon", host: "careers.cmco.com", sitemaps: ["https://careers.cmco.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 127 job links
  { employer: "Border States", host: "careers.borderstates.com", sitemaps: ["https://careers.borderstates.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 124 job links
  { employer: "Provident Bank", host: "careers.provident.bank", sitemaps: ["https://careers.provident.bank/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 122 job links
  { employer: "Kedrion", host: "careers.kedrion.com", sitemaps: ["https://careers.kedrion.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 120 job links
  { employer: "Wacker", host: "jobs.wacker.com", sitemaps: ["https://jobs.wacker.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 115 job links
  { employer: "Johnsonville", host: "careers.johnsonville.com", sitemaps: ["https://careers.johnsonville.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 115 job links
  { employer: "ICL Group Americas", host: "careers.icl-group.com", sitemaps: ["https://careers.icl-group.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 111 job links
  { employer: "Leprino Foods Dairy Products Company", host: "careers.leprino.com", sitemaps: ["https://careers.leprino.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 110 job links
  { employer: "New York Power Authority", host: "careers.nypa.gov", sitemaps: ["https://careers.nypa.gov/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 109 job links
  { employer: "HF Sinclair", host: "careers.hfsinclair.com", sitemaps: ["https://careers.hfsinclair.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 109 job links
  { employer: "Wella", host: "careers.wella.com", sitemaps: ["https://careers.wella.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 108 job links
  { employer: "Beam Suntory", host: "careers.suntoryglobalspirits.com", sitemaps: ["https://careers.suntoryglobalspirits.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 107 job links
  { employer: "Lincoln National", host: "jobs.lincolnfinancial.com", sitemaps: ["https://jobs.lincolnfinancial.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 106 job links
  { employer: "Mativ Holdings", host: "careers.mativ.com", sitemaps: ["https://careers.mativ.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 105 job links
  { employer: "Eutelsat", host: "careers.eutelsat.com", sitemaps: ["https://careers.eutelsat.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 101 job links
  { employer: "Teck Resources", host: "jobs.teck.com", sitemaps: ["https://jobs.teck.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 100 job links
  { employer: "Brightstar Lottery", host: "careers.brightstarlottery.com", sitemaps: ["https://careers.brightstarlottery.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 99 job links
  { employer: "W. L. Gore & Associates", host: "wlgore.jobs.hr.cloud.sap", sitemaps: ["https://wlgore.jobs.hr.cloud.sap/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 99 job links
  { employer: "SES", host: "careers.ses.com", sitemaps: ["https://careers.ses.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 98 job links
  { employer: "Mersen USA GS", host: "jobs.mersen.com", sitemaps: ["https://jobs.mersen.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 97 job links
  { employer: "Hawaiian Electric Industries", host: "careers.hawaiianelectric.com", sitemaps: ["https://careers.hawaiianelectric.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 95 job links
  { employer: "Curiumpharma", host: "careers.curiumpharma.com", sitemaps: ["https://careers.curiumpharma.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 95 job links
  { employer: "Pacific Gas & Electric", host: "careers.pge.com", sitemaps: ["https://careers.pge.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 92 job links
  { employer: "Cox Media Group", host: "careers.cmg.com", sitemaps: ["https://careers.cmg.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 92 job links
  { employer: "Liberty Utilities", host: "jobs.libertyenergyandwater.com", sitemaps: ["https://jobs.libertyenergyandwater.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 91 job links
  { employer: "Kellanova", host: "jobs.kellanova.com", sitemaps: ["https://jobs.kellanova.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 91 job links
  { employer: "Digital Edge", host: "careers.digitaledgedc.com", sitemaps: ["https://careers.digitaledgedc.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 90 job links
  { employer: "Arizona Public Service", host: "careers.aps.com", sitemaps: ["https://careers.aps.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 90 job links
  { employer: "Great Lakes Cheese", host: "jobs.greatlakescheese.com", sitemaps: ["https://jobs.greatlakescheese.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 90 job links
  { employer: "Bachem Holding", host: "careers.bachem.com", sitemaps: ["https://careers.bachem.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 88 job links
  { employer: "Caldic", host: "careers.caldic.com", sitemaps: ["https://careers.caldic.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 86 job links
  { employer: "RailWorks", host: "jobs.railworks.com", sitemaps: ["https://jobs.railworks.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 86 job links
  { employer: "Syntax", host: "careers.syntax.com", sitemaps: ["https://careers.syntax.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 86 job links
  { employer: "Smith a O", host: "jobs.aosmith.com", sitemaps: ["https://jobs.aosmith.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 85 job links
  { employer: "Janus Henderson", host: "jobs.janushenderson.com", sitemaps: ["https://jobs.janushenderson.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 85 job links
  { employer: "DTE Energy", host: "careers.dteenergy.com", sitemaps: ["https://careers.dteenergy.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 84 job links
  { employer: "GLOBAL INDUSTRIAL", host: "careers.globalindustrial.com", sitemaps: ["https://careers.globalindustrial.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 84 job links
  { employer: "PERRIGO", host: "careers.perrigo.com", sitemaps: ["https://careers.perrigo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 84 job links
  { employer: "Rogers", host: "careers.rogerscorp.com", sitemaps: ["https://careers.rogerscorp.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 84 job links
  { employer: "Gestamp Chattanooga", host: "jobs.gestamp.com", sitemaps: ["https://jobs.gestamp.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 82 job links
  { employer: "Bausch Health", host: "careers.bauschhealth.com", sitemaps: ["https://careers.bauschhealth.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 80 job links
  { employer: "DiaSorin SpA", host: "jobs.diasorin.com", sitemaps: ["https://jobs.diasorin.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 79 job links
  { employer: "Sappi North America", host: "careers.sappi.com", sitemaps: ["https://careers.sappi.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 79 job links
  { employer: "Arkansas Electric Cooperative", host: "careers.aecc.com", sitemaps: ["https://careers.aecc.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 79 job links
  { employer: "Altria Group", host: "careers.altria.com", sitemaps: ["https://careers.altria.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 78 job links
  { employer: "Stratus Technologies", host: "careers.penguinsolutions.com", sitemaps: ["https://careers.penguinsolutions.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 78 job links
  { employer: "Itpaero", host: "careers.itpaero.com", sitemaps: ["https://careers.itpaero.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 76 job links
  { employer: "Ferrara Candy", host: "jobs.ferrarausa.com", sitemaps: ["https://jobs.ferrarausa.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 75 job links
  { employer: "Delek US", host: "jobs.delekus.com", sitemaps: ["https://jobs.delekus.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 74 job links
  { employer: "Vought", host: "careers.triumphgroup.com", sitemaps: ["https://careers.triumphgroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 72 job links
  { employer: "International Committee Of The RED Cross", host: "careers.icrc.org", sitemaps: ["https://careers.icrc.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 72 job links
  { employer: "LEO Pharma", host: "jobs.leo-pharma.com", sitemaps: ["https://jobs.leo-pharma.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 72 job links
  { employer: "Adma Biologics", host: "careers.admabiologics.com", usOnly: true, sitemaps: ["https://careers.admabiologics.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 68 job links
  { employer: "Stratasys", host: "careers.stratasys.com", sitemaps: ["https://careers.stratasys.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 67 job links
  { employer: "Pennsylvania Turnpike Commission", host: "careers.paturnpike.com", sitemaps: ["https://careers.paturnpike.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 67 job links
  { employer: "Solvay S a", host: "careers.solvay.com", sitemaps: ["https://careers.solvay.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 67 job links
  { employer: "Landis+Gyr", host: "careers.landisgyr.com", sitemaps: ["https://careers.landisgyr.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 66 job links
  { employer: "Ottobock SE & Co. KGaA", host: "jobs.ottobock.com", sitemaps: ["https://jobs.ottobock.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 64 job links
  { employer: "Seneca Foods", host: "careers.senecafoods.com", sitemaps: ["https://careers.senecafoods.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 64 job links
  { employer: "Murata Manufacturing", host: "jobs.murata.com", sitemaps: ["https://jobs.murata.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 63 job links
  { employer: "Ventura Foods", host: "jobs.venturafoods.com", sitemaps: ["https://jobs.venturafoods.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 63 job links
  { employer: "Dolby Laboratories", host: "careers.dolby.com", sitemaps: ["https://careers.dolby.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 63 job links
  { employer: "Norfolk Southern", host: "jobs.nscorp.com", sitemaps: ["https://jobs.nscorp.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 63 job links
  { employer: "Jetblue Airways", host: "careers.jetblue.com", sitemaps: ["https://careers.jetblue.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 61 job links
  { employer: "Apotex", host: "careers.apotex.com", sitemaps: ["https://careers.apotex.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 61 job links
  { employer: "Kodak", host: "careers.kodak.com", sitemaps: ["https://careers.kodak.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 60 job links
  { employer: "Mediq", host: "careersatmediq.com", sitemaps: ["https://careersatmediq.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 59 job links
  { employer: "Sasol", host: "jobs.sasol.com", sitemaps: ["https://jobs.sasol.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 59 job links
  { employer: "Durham County", host: "careers.dconc.gov", sitemaps: ["https://careers.dconc.gov/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 59 job links
  { employer: "Sedgwick County", host: "careers.sedgwickcounty.org", sitemaps: ["https://careers.sedgwickcounty.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 58 job links
  { employer: "L.A. Care Health Plan", host: "jobs.lacare.org", sitemaps: ["https://jobs.lacare.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 57 job links
  { employer: "General Dynamics NASSCO", host: "jobs.nassco.com", sitemaps: ["https://jobs.nassco.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 57 job links
  { employer: "Plan International", host: "jobs.plan-international.org", sitemaps: ["https://jobs.plan-international.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 57 job links
  { employer: "Peabody Energy", host: "jobs.peabodyenergy.com", sitemaps: ["https://jobs.peabodyenergy.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 57 job links
  { employer: "Bestsecret", host: "careersportal.bestsecret.com", sitemaps: ["https://careersportal.bestsecret.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 56 job links
  { employer: "allnex", host: "careers.allnex.com", sitemaps: ["https://careers.allnex.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 54 job links
  { employer: "Septa", host: "jobs.septa.org", sitemaps: ["https://jobs.septa.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 53 job links
  { employer: "Par Pacific", host: "careers.parpacific.com", sitemaps: ["https://careers.parpacific.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 53 job links
  { employer: "Kl\u00f6ckner Pentaplast", host: "careers.kpfilms.com", sitemaps: ["https://careers.kpfilms.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 52 job links
  { employer: "Phillips 66", host: "careers.phillips66.com", sitemaps: ["https://careers.phillips66.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 51 job links
  { employer: "Equinox Gold", host: "careers.equinoxgold.com", sitemaps: ["https://careers.equinoxgold.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 48 job links
  { employer: "Vista Innovative Solutions", host: "jobs.vista.com", sitemaps: ["https://jobs.vista.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 47 job links
  { employer: "TIC Solutions", host: "careers.tsi.com", sitemaps: ["https://careers.tsi.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 47 job links
  { employer: "SHL Medical", host: "careers.shl-medical.com", sitemaps: ["https://careers.shl-medical.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 47 job links
  { employer: "Hyperion Materials & Technologies", host: "careers.hyperionmt.com", sitemaps: ["https://careers.hyperionmt.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 47 job links
  { employer: "Hannover Re", host: "jobs.hannover-re.com", sitemaps: ["https://jobs.hannover-re.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 46 job links
  { employer: "Stepan Company", host: "jobs.stepan.com", sitemaps: ["https://jobs.stepan.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 46 job links
  { employer: "Fuelcell Energy", host: "careers.fuelcellenergy.com", sitemaps: ["https://careers.fuelcellenergy.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 45 job links
  { employer: "Hilmar Cheese", host: "jobs.hilmarcheese.com", sitemaps: ["https://jobs.hilmarcheese.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 42 job links
  { employer: "Subaru of Indiana Automotive", host: "careers.subaru-sia.com", sitemaps: ["https://careers.subaru-sia.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 41 job links
  { employer: "Partnerre", host: "careers.partnerre.com", sitemaps: ["https://careers.partnerre.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 40 job links
  { employer: "Knights of Columbus", host: "careers.kofc.org", sitemaps: ["https://careers.kofc.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 39 job links
  { employer: "Lausd", host: "careers.lausd.org", sitemaps: ["https://careers.lausd.org/sitemap.xml"], match: "/pc/job/", format: 'microdata' }, // SuccessFactors, 38 job links
  { employer: "Denodo", host: "jobs.denodo.com", sitemaps: ["https://jobs.denodo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 38 job links
  { employer: "Aflac", host: "careers.aflac.com", sitemaps: ["https://careers.aflac.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 37 job links
  { employer: "WEC Energy", host: "careers.wecenergygroup.com", sitemaps: ["https://careers.wecenergygroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 37 job links
  { employer: "Vicor", host: "careers.vicorpower.com", sitemaps: ["https://careers.vicorpower.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 37 job links
  { employer: "Apex Tool Group Homepage", host: "careers.apextoolgroup.com", sitemaps: ["https://careers.apextoolgroup.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 37 job links
  { employer: "Puget Sound Energy", host: "jobs.pse.com", sitemaps: ["https://jobs.pse.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 35 job links
  { employer: "Lightsource bp", host: "careers.lightsourcebp.com", sitemaps: ["https://careers.lightsourcebp.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 35 job links
  { employer: "Descartes Systems Group", host: "jobs.descartes.com", sitemaps: ["https://jobs.descartes.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 35 job links
  { employer: "Jefferson Science Associates (JLab)", host: "jobs.jlab.org", sitemaps: ["https://jobs.jlab.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 35 job links
  { employer: "Avaya", host: "careers.avaya.com", sitemaps: ["https://careers.avaya.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 33 job links
  { employer: "Lindsay", host: "careers.lindsay.com", sitemaps: ["https://careers.lindsay.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 33 job links
  { employer: "UPL", host: "careers.upl-ltd.com", sitemaps: ["https://careers.upl-ltd.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 33 job links
  { employer: "Hmhco", host: "careers.hmhco.com", sitemaps: ["https://careers.hmhco.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 32 job links
  { employer: "Hexion", host: "careers.hexion.com", sitemaps: ["https://careers.hexion.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 32 job links
  { employer: "Metallus", host: "careers.metallus.com", sitemaps: ["https://careers.metallus.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 29 job links
  { employer: "Erie Insurance", host: "jobs.erieinsurance.com", sitemaps: ["https://jobs.erieinsurance.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 27 job links
  { employer: "Thales Defense & Security", host: "careers.thalesdsi.com", sitemaps: ["https://careers.thalesdsi.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 27 job links
  { employer: "Kraton", host: "jobs.kraton.com", sitemaps: ["https://jobs.kraton.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 27 job links
  { employer: "Ormat Technologies", host: "careers.ormat.com", sitemaps: ["https://careers.ormat.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 26 job links
  { employer: "Centerpoint Energy", host: "careers.centerpointenergy.com", sitemaps: ["https://careers.centerpointenergy.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 25 job links
  { employer: "Ferrari N.V.", host: "jobs.ferrari.com", sitemaps: ["https://jobs.ferrari.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 25 job links
  { employer: "Southwestern Energy", host: "jobs.expandenergy.com", sitemaps: ["https://jobs.expandenergy.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 24 job links
  { employer: "Basin Electric", host: "careers.basinelectric.com", sitemaps: ["https://careers.basinelectric.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 24 job links
  { employer: "Sch\u00fclke", host: "careers.schuelke.com", sitemaps: ["https://careers.schuelke.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 23 job links
  { employer: "newcleo", host: "careers.newcleo.com", sitemaps: ["https://careers.newcleo.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 21 job links
  { employer: "QuantumScape", host: "careers.quantumscape.com", sitemaps: ["https://careers.quantumscape.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 19 job links
  { employer: "Patrick Industries", host: "careers.patrickind.com", sitemaps: ["https://careers.patrickind.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 19 job links
  { employer: "OXEA", host: "jobs.oxea.com", sitemaps: ["https://jobs.oxea.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 19 job links
  { employer: "Hyundai Translead", host: "careers.hyundaitranslead.com", sitemaps: ["https://careers.hyundaitranslead.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 19 job links
  { employer: "Oklahoma Gas and Electric OGE Energy", host: "jobs.oge.com", sitemaps: ["https://jobs.oge.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 19 job links
  { employer: "Emergent BioSolutions", host: "careers.emergentbiosolutions.com", sitemaps: ["https://careers.emergentbiosolutions.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 19 job links
  { employer: "Polyvantis", host: "jobs.polyvantis.com", sitemaps: ["https://jobs.polyvantis.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 18 job links
  { employer: "Pharming Group N.V.", host: "careers.pharming.com", sitemaps: ["https://careers.pharming.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 16 job links
  { employer: "B2Gold", host: "careers.b2gold.com", sitemaps: ["https://careers.b2gold.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 16 job links
  { employer: "CTS", host: "careers.ctscorp.com", sitemaps: ["https://careers.ctscorp.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 15 job links
  { employer: "OX2", host: "jobs.ox2.com", sitemaps: ["https://jobs.ox2.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 15 job links
  { employer: "Metropolitan Transit Authority of Harris County", host: "jobs.ridemetro.org", sitemaps: ["https://jobs.ridemetro.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 15 job links
  { employer: "ComfortDelGro", host: "careers.comfortdelgro.com", sitemaps: ["https://careers.comfortdelgro.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 15 job links
  { employer: "Tronox Holdings", host: "jobs.tronox.com", sitemaps: ["https://jobs.tronox.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 14 job links
  { employer: "NW Natural", host: "careers.nwnatural.com", sitemaps: ["https://careers.nwnatural.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 12 job links
  { employer: "SMUD", host: "careers.smud.org", sitemaps: ["https://careers.smud.org/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 11 job links
  { employer: "NPPD", host: "jobs.nppd.com", sitemaps: ["https://jobs.nppd.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 11 job links
  { employer: "Arisglobal", host: "careers.arisglobal.com", sitemaps: ["https://careers.arisglobal.com/sitemap.xml"], match: "/job/", format: 'microdata' }, // SuccessFactors, 3 job links
  { employer: "HDR", host: "hdr.taleo.net", sitemaps: ["https://hdr.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo' }, // Taleo, 2,124 job links
  { employer: "University Hospitals Cleveland", host: "uhhospitals.taleo.net", sitemaps: ["https://uhhospitals.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo', state: 'OH' }, // Taleo, 1,152 job links
  { employer: "Chicago Public Schools", host: "cpsk12il.taleo.net", sitemaps: ["https://cpsk12il.taleo.net/careersection/sitemap.jss?portalCode=3&lang=en"], match: "/careersection/3/", format: 'taleo', state: 'IL' }, // Taleo, 842 job links
  { employer: "Texas Health Urgent Care", host: "texashealth.taleo.net", sitemaps: ["https://texashealth.taleo.net/careersection/sitemap.jss?portalCode=ex3&lang=en"], match: "/careersection/ex3/", format: 'taleo', state: 'TX' }, // Taleo, 809 job links
  { employer: "Tampa General Hospital", host: "tgh.taleo.net", sitemaps: ["https://tgh.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo', state: 'FL' }, // Taleo, 775 job links
  { employer: "Commonwealth of Massachusetts", host: "massanf.taleo.net", sitemaps: ["https://massanf.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo', state: 'MA' }, // Taleo, 752 job links
  { employer: "University of Colorado", host: "cu.taleo.net", sitemaps: ["https://cu.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo', state: 'CO' }, // Taleo, 699 job links
  { employer: "UT Southwestern Medical Center", host: "utsw.taleo.net", sitemaps: ["https://utsw.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo', state: 'TX' }, // Taleo, 540 job links; section 2 is the public one (section 1 is for staff, 2026-12-30)
  { employer: "D.R. Horton", host: "drhorton.taleo.net", sitemaps: ["https://drhorton.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo' }, // Taleo, 529 job links
  { employer: "Dallas Independent School District", host: "aa142.taleo.net", sitemaps: ["https://aa142.taleo.net/careersection/sitemap.jss?portalCode=ext&lang=en"], match: "/careersection/ext/", format: 'taleo', state: 'TX' }, // Taleo, 509 job links
  { employer: "Montgomery County Public Schools", host: "mcps.taleo.net", sitemaps: ["https://mcps.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo', state: 'MD' }, // Taleo, 447 job links
  { employer: "University of Alabama at Birmingham", host: "uab.taleo.net", sitemaps: ["https://uab.taleo.net/careersection/sitemap.jss?portalCode=ext&lang=en"], match: "/careersection/ext/", format: 'taleo', state: 'AL' }, // Taleo, 354 job links
  { employer: "State of Montana", host: "mtstatejobs.taleo.net", sitemaps: ["https://mtstatejobs.taleo.net/careersection/sitemap.jss?portalCode=200&lang=en"], match: "/careersection/200/", format: 'taleo', state: 'MT' }, // Taleo, 249 job links
  { employer: "AAR", host: "aarcorp.taleo.net", sitemaps: ["https://aarcorp.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo' }, // Taleo, 209 job links
  { employer: "Fort Bend Independent School District", host: "aa210.taleo.net", sitemaps: ["https://aa210.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo', state: 'TX' }, // Taleo, 115 job links
  { employer: "Cincinnati Financial", host: "cinfin.taleo.net", sitemaps: ["https://cinfin.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo', state: 'OH' }, // Taleo, 92 job links
  { employer: "Textron", host: "textron.taleo.net", sitemaps: ["https://textron.taleo.net/careersection/sitemap.jss?portalCode=bell&lang=en"], match: "/careersection/bell/", format: 'taleo' }, // Taleo, 82 job links
  { employer: "Georgia State University", host: "gsu.taleo.net", sitemaps: ["https://gsu.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo', state: 'GA' }, // Taleo, 53 job links; section 2 is the public one (section 1 needs a sign-in, 2026-12-30)
  { employer: "Chicago Transit Authority", host: "chicagotransit.taleo.net", sitemaps: ["https://chicagotransit.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo', state: 'IL' }, // Taleo, 60 job links
  { employer: "Valero Energy", host: "valero.taleo.net", sitemaps: ["https://valero.taleo.net/careersection/sitemap.jss?portalCode=2&lang=en"], match: "/careersection/2/", format: 'taleo' }, // Taleo, 45 job links
  { employer: "Southern Methodist University", host: "smu.taleo.net", sitemaps: ["https://smu.taleo.net/careersection/sitemap.jss?portalCode=ex&lang=en"], match: "/careersection/ex/", format: 'taleo', state: 'TX' }, // Taleo, 44 job links
  { employer: "City of Chicago", host: "chicago.taleo.net", sitemaps: ["https://chicago.taleo.net/careersection/sitemap.jss?portalCode=103&lang=en"], match: "/careersection/103/", format: 'taleo', state: 'IL' }, // Taleo, 21 job links
  { employer: "Segal", host: "segalco.taleo.net", sitemaps: ["https://segalco.taleo.net/careersection/sitemap.jss?portalCode=segalextwqm1011&lang=en"], match: "/careersection/segalextwqm1011/", format: 'taleo' }, // Taleo, 18 job links
  { employer: "Clark County School District", host: "ccsd.taleo.net", sitemaps: ["https://ccsd.taleo.net/careersection/sitemap.jss?portalCode=4&lang=en"], match: "/careersection/4/", format: 'taleo', state: 'NV' }, // Taleo, 10 job links
  { employer: "Deloitte", host: "apply.deloitte.com", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://apply.deloitte.com/en_US/careers/SearchJobs/" }, // Avature
  { employer: "Molex", host: "koch.avature.net", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://koch.avature.net/en_US/careers/SearchJobs/" }, // Avature
  { employer: "ManTech", host: "careers.mantech.com", remoteUs: true, sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://careers.mantech.com/en_US/careers/SearchJobs/" }, // Avature
  { employer: "UCLA Health", host: "uclahealth.avature.net", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://uclahealth.avature.net/careers/SearchJobs/" }, // Avature
  { employer: "Electronic Arts", host: "jobs.ea.com", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://jobs.ea.com/en_US/careers/SearchJobs/" }, // Avature
  { employer: "Two Sigma", host: "careers.twosigma.com", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://careers.twosigma.com/careers/OpenRoles/" }, // Avature (search moved to OpenRoles, 2026-12-31)
  { employer: "Bloomberg", host: "bloomberg.avature.net", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://bloomberg.avature.net/careers/SearchJobs/" }, // Avature
  // Louisville-region employers (2026-12-21): Atria Senior Living's headquarters, and the Louisville offices of Forvis Mazars and Jacobs.
  { employer: "Atria Senior Living", host: "www.atriacareers.com", sitemaps: ["https://www.atriacareers.com/careers-sitemap.xml"], match: "/careers/" }, // 919 job links
  { employer: "Forvis Mazars", host: "forvis.avature.net", sitemaps: [], match: '/experiencedcareers/JobDetail/', format: 'avature', search: "https://forvis.avature.net/experiencedcareers/SearchJobs/" }, // Avature; its sitemap lists only menu pages since 2026-12 (checked 2026-12-31)
  { employer: "Jacobs", host: "careers.jacobs.com", sitemaps: [], match: '/careers/JobDetail/', format: 'avature', search: "https://careers.jacobs.com/en_US/careers/SearchJobs/" }, // Avature
  // Louisville coverage gaps (2026-12-21). UofL Health's Workday board (uoflhealth.wd1) answers automated readers with a Cloudflare
  // bot check, so its own career site (NAS Activate, robots allow all) is read instead: ~480 jobs, all in the region. Papa John's
  // restaurant and headquarters jobs (jobs.papajohns.com, ~4,500 links): only the region's are fetched; its corporate jobs are on
  // Workday (papajohns.wd1), read by the crawler.
  { employer: "UofL Health", host: "careers.uoflhealth.org", sitemaps: ["https://careers.uoflhealth.org/sitemap.xml"], match: "/jobs/", maxNew: 120, alsoHeld: ["https://uoflhealth.wd1.myworkdayjobs.com/"] }, // NAS Activate, 482 job links
  { employer: "Papa John's", host: "jobs.papajohns.com", sitemaps: ["https://jobs.papajohns.com/sitemap.xml"], match: "/job/", region: 'only', alsoHeld: ["https://papajohns.wd1.myworkdayjobs.com/"] }, // 4,548 job links, 94 in the region
]
