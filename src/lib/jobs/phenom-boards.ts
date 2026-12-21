// Employers whose career site runs on Phenom (the site's own /widgets search answers), for the national Phenom feed
// (phenom-feed.ts). From scripts/jobsreport/sources/phenom-found.json (102 hosts), probed 2026-12-19 with our crawler's user agent:
// 100 answered, 125,299 jobs in all countries. Names checked by hand: the found list had wrong-company matches (careers.united.com
// is United Airlines, jobs.rbc.com is Royal Bank of Canada, careers.circle.com is Circle); hosts whose company could not be
// confirmed (jobs.applied.com, careers.trinzic.com), Phenom itself, Europe-only Verisure, and the two that did not answer are left out.
// The job page's own hiring organization name is used when it has one; this name is the fallback.

export interface PhenomFeedBoard { employer: string; host: string }

export const PHENOM_FEED_BOARDS: readonly PhenomFeedBoard[] = [
  { employer: 'U.S. Bank', host: 'careers.usbank.com' },
  { employer: 'GE Aerospace', host: 'careers.geaerospace.com' },
  { employer: 'Honda', host: 'careers.honda.com' },
  { employer: 'Merck', host: 'jobs.merck.com' },
  { employer: 'ICF', host: 'careers.icf.com' },
  { employer: 'Toyota', host: 'careers.toyota.com' },
  { employer: 'PNC', host: 'careers.pnc.com' },
  { employer: 'Adobe', host: 'careers.adobe.com' },
  { employer: 'Thermo Fisher Scientific', host: 'jobs.thermofisher.com' },
  { employer: 'BAE Systems', host: 'jobs.baesystems.com' },
  { employer: "Lowe's", host: 'talent.lowes.com' },
  { employer: 'PPG', host: 'careers.ppg.com' },
  { employer: 'CVS Health', host: 'jobs.cvshealth.com' },
  { employer: 'Cisco', host: 'careers.cisco.com' },
  { employer: 'Marsh McLennan', host: 'careers.marsh.com' },
  { employer: 'GE HealthCare', host: 'careers.gehealthcare.com' },
  { employer: 'Corning', host: 'careers.corning.com' },
  { employer: 'BMO', host: 'jobs.bmo.com' },
  { employer: 'Crowe', host: 'careers.crowe.com' },
  { employer: 'Agnico Eagle Mines', host: 'jobs.agnicoeagle.com' },
  { employer: 'Ecolab', host: 'jobs.ecolab.com' },
  { employer: 'Republic Services', host: 'jobs.republicservices.com' },
  { employer: 'Cencora', host: 'careers.cencora.com' },
  { employer: 'Truist', host: 'careers.truist.com' },
  { employer: 'Cboe Global Markets', host: 'careers.cboe.com' },
  { employer: 'Fortrea', host: 'careers.fortrea.com' },
  { employer: 'CONMED', host: 'careers.conmed.com' },
  { employer: 'EverCommerce', host: 'careers.evercommerce.com' },
  { employer: 'State Street', host: 'careers.statestreet.com' },
  { employer: 'TJX Companies', host: 'jobs.tjx.com' },
  { employer: 'United Airlines', host: 'careers.united.com' },
  { employer: 'Trane Technologies', host: 'careers.tranetechnologies.com' },
  { employer: 'Humana', host: 'careers.humana.com' },
  { employer: 'Vistra', host: 'jobs.vistra.com' },
  { employer: 'Dollar Tree', host: 'careers.dollartree.com' },
  { employer: 'STERIS', host: 'careers.steris.com' },
  { employer: 'Chewy', host: 'careers.chewy.com' },
  { employer: 'Danaher', host: 'jobs.danaher.com' },
  { employer: 'GSK', host: 'jobs.gsk.com' },
  { employer: 'Hewlett Packard Enterprise', host: 'careers.hpe.com' },
  { employer: 'IDEXX Laboratories', host: 'careers.idexx.com' },
  { employer: 'Fiserv', host: 'careers.fiserv.com' },
  { employer: 'Genmab', host: 'careers.genmab.com' },
  { employer: 'Regions Bank', host: 'careers.regions.com' },
  { employer: 'Clarivate', host: 'careers.clarivate.com' },
  { employer: 'Newmont', host: 'jobs.newmont.com' },
  { employer: 'The Cigna Group', host: 'jobs.thecignagroup.com' },
  { employer: 'Waste Connections', host: 'careers.wasteconnections.com' },
  { employer: 'Veralto', host: 'jobs.veralto.com' },
  { employer: 'Qnity Electronics', host: 'careers.qnityelectronics.com' },
  { employer: 'US Foods', host: 'careers.usfoods.com' },
  { employer: 'Driven Brands', host: 'careers.drivenbrands.com' },
  { employer: 'The RealReal', host: 'careers.therealreal.com' },
  { employer: 'Acrisure', host: 'careers.acrisure.com' },
  { employer: 'Arrow Electronics', host: 'careers.arrow.com' },
  { employer: 'Mastercard', host: 'careers.mastercard.com' },
  { employer: 'Snowflake', host: 'careers.snowflake.com' },
  { employer: 'Zimmer Biomet', host: 'careers.zimmerbiomet.com' },
  { employer: 'DuPont', host: 'careers.dupont.com' },
  { employer: 'Franklin Templeton', host: 'careers.franklintempleton.com' },
  { employer: 'TD SYNNEX', host: 'careers.tdsynnex.com' },
  { employer: 'Circle', host: 'careers.circle.com' },
  { employer: 'Masco', host: 'jobs.masco.com' },
  { employer: 'RBC', host: 'jobs.rbc.com' },
  { employer: 'Five Below', host: 'careers.fivebelow.com' },
  { employer: 'AkzoNobel', host: 'careers.akzonobel.com' },
  { employer: 'DaVita', host: 'careers.davita.com' },
  { employer: 'Pentair', host: 'careers.pentair.com' },
  { employer: 'SouthState Bank', host: 'careers.southstatebank.com' },
  { employer: 'Amneal Pharmaceuticals', host: 'careers.amneal.com' },
  { employer: 'Molson Coors', host: 'careers.molsoncoors.com' },
  { employer: 'Conagra Brands', host: 'careers.conagrabrands.com' },
  { employer: 'OpenText', host: 'careers.opentext.com' },
  { employer: 'AutoNation', host: 'careers.autonation.com' },
  { employer: 'Vontier', host: 'careers.vontier.com' },
  { employer: 'Howard Hughes', host: 'careers.howardhughes.com' },
  { employer: 'LivaNova', host: 'careers.livanova.com' },
  { employer: 'Dutch Bros', host: 'careers.dutchbros.com' },
  { employer: 'BRP', host: 'careers.brp.com' },
  { employer: 'Radian', host: 'careers.radian.com' },
  { employer: 'Robert Half', host: 'careers.roberthalf.com' },
  { employer: 'PVH', host: 'careers.pvh.com' },
  { employer: 'Marriott Vacations Worldwide', host: 'careers.marriottvacationsworldwide.com' },
  { employer: 'Bread Financial', host: 'careers.breadfinancial.com' },
  { employer: 'Organon', host: 'jobs.organon.com' },
  { employer: 'CarGurus', host: 'careers.cargurus.com' },
  { employer: "Kohl's", host: 'careers.kohls.com' },
  { employer: 'Advance Auto Parts', host: 'jobs.advanceautoparts.com' },
  { employer: 'CoreCivic', host: 'jobs.corecivic.com' },
  { employer: 'Bright Horizons', host: 'careers.brighthorizons.com' },
  { employer: 'Blackbaud', host: 'careers.blackbaud.com' },
  { employer: 'Alight', host: 'careers.alight.com' },
  { employer: 'Conduent', host: 'careers.conduent.com' },
  { employer: 'Shutterstock', host: 'careers.shutterstock.com' },
  { employer: 'Four Seasons Hotels and Resorts', host: 'careers.fourseasons.com' },
  { employer: 'Sleep Number', host: 'careers.sleepnumber.com' },
  // Weak-state large employers found by career-site discovery, 2026-12-19 (scripts/jobsreport/career_site.py).
  { employer: 'Corewell Health', host: 'careers.corewellhealth.org' },
  { employer: 'UAB Medicine', host: 'careers.uabmedicine.org' },
  { employer: 'Baptist Health South Florida', host: 'careers.baptisthealth.net' },
  { employer: 'Roche', host: 'careers.roche.com' },
  { employer: 'LCMC Health', host: 'careers.lcmchealth.org' },
  // Health systems, engineering and research employers found by career-site discovery for the function gaps, 2026-12-19 (Phase 5).
  { employer: 'Ascension', host: 'jobs.ascension.org' }, // 4449
  { employer: 'WellStar Health System', host: 'careers.wellstar.org' }, // 1364
  { employer: 'Sutter Health', host: 'jobs.sutterhealth.org' }, // 1397
  { employer: 'Bechtel', host: 'jobs.bechtel.com' }, // 1217
  { employer: 'Froedtert ThedaCare Health', host: 'jobs.froedtert.com' }, // 1192
  { employer: 'Bon Secours Mercy Health', host: 'careers.bonsecours.com' }, // 1004
  { employer: 'Memorial Hermann', host: 'jobs.memorialhermann.org' }, // 742
  { employer: "Cincinnati Children's", host: 'jobs.cincinnatichildrens.org' }, // 533
  { employer: 'Carilion Clinic', host: 'jobs.carilionclinic.org' }, // 411
  { employer: 'Yale University', host: 'careers.yale.edu' }, // 368
  { employer: "Seattle Children's", host: 'careers.seattlechildrens.org' }, // 263
  { employer: 'Thornton Tomasetti', host: 'careers.thorntontomasetti.com' }, // 223
  // RTX's Workday job list sits behind a Cloudflare challenge (0 of ~3,500 jobs read); its Phenom career site answers, 2026-12-21.
  { employer: 'RTX', host: 'careers.rtx.com' }, // 3469 (Raytheon, Pratt & Whitney, Collins Aerospace; all countries)
]
