// Large employers' own Workday career sites, read by the national Workday feed (src/lib/jobs/workday-national-feed.ts).
// Generated 2026-12-19 from the Workday sites our rows already link to (the ~320 tenants holding 40+ open jobs), each checked live:
// the site answers the public job-list request. Government sites are left to the government Workday feed. The figure after each
// line is the site's job count that day (2,000 is Workday's search cap, so a larger site reads 2,000). 234 sites, 147,775 jobs.
import type { WorkdayBoard } from '@/lib/jobs/gov-workday-core'

export type NationalWorkdayBoard = Pick<WorkdayBoard, 'host' | 'site' | 'employer'>

export const NATIONAL_WORKDAY_BOARDS: readonly NationalWorkdayBoard[] = [
  { host: 'pae.wd1', site: 'Amentum_Careers', employer: 'Amentum' }, // 3128
  { host: 'micron.wd1', site: 'External', employer: 'Micron' }, // 3072
  { host: 'jci.wd5', site: 'JCI', employer: 'Johnson Controls' }, // 2950
  { host: 'gevernova.wd5', site: 'Vernova_ExternalSite', employer: 'GE Vernova' }, // 2210
  { host: 'capitalone.wd12', site: 'Capital_One', employer: 'Capital One' }, // 2033
  { host: 'leidos.wd5', site: 'External', employer: 'Leidos' }, // 2000
  { host: 'nvidia.wd5', site: 'NVIDIAExternalCareerSite', employer: 'Nvidia' }, // 2000
  { host: 'jll.wd1', site: 'jllcareers', employer: 'JLL' }, // 2000
  { host: 'abbott.wd5', site: 'abbottcareers', employer: 'Abbott' }, // 2000
  { host: 'citi.wd5', site: '2', employer: 'Citi' }, // 2000
  { host: 'interpublic.wd5', site: 'OMC', employer: 'Interpublic Group of Companies' }, // 2000
  { host: 'jabil.wd5', site: 'Jabil_Careers', employer: 'Jabil' }, // 2000
  { host: 'cw.wd1', site: 'External', employer: 'Cushman & Wakefield' }, // 2000
  { host: 'ag.wd3', site: 'Airbus', employer: 'Airbus' }, // 2000
  { host: 'hitachi.wd1', site: 'hitachi', employer: 'Hitachi' }, // 2000
  { host: 'musc.wd1', site: 'MUSC', employer: 'Medical University of South Carolina' }, // 2000
  { host: 'abb.wd3', site: 'external_career_page', employer: 'ABB' }, // 2000
  { host: 'massgeneralbrigham.wd1', site: 'MGBExternal', employer: 'Mass General Brigham' }, // 2000
  { host: 'adventhealth.wd12', site: 'AH_External_Career_Site', employer: 'AdventHealth' }, // 2000
  { host: 'genpact.wd108', site: 'External_Careers', employer: 'Genpact' }, // 2000
  { host: 'mercy.wd1', site: 'mercycareers', employer: 'Mercy' }, // 2000
  { host: 'sanford.wd5', site: 'SanfordHealth', employer: 'Sanford Health' }, // 2000
  { host: 'bridgestone.wd5', site: 'External', employer: 'Bridgestone Americas' }, // 2000
  { host: 'petco.wd504', site: 'External', employer: 'Petco' }, // 2000
  { host: 'kindercare.wd5', site: 'ExternalCareerSite', employer: 'KinderCare Learning Companies' }, // 2000
  { host: 'bah.wd1', site: 'BAH_Jobs', employer: 'Booz Allen Hamilton' }, // 1990
  { host: 'ghr.wd1', site: 'lateral-us', employer: 'Bank of America' }, // 1989
  { host: 'parsons.wd5', site: 'Search', employer: 'Parsons' }, // 1859
  { host: 'blueorigin.wd5', site: 'BlueOrigin', employer: 'Blue Origin' }, // 1839
  { host: 'caci.wd1', site: 'External', employer: 'CACI International' }, // 1667
  { host: 'hpe.wd5', site: 'Jobsathpe', employer: 'Hewlett Packard Enterprise' }, // 1666
  { host: 'aspendental.wd1', site: 'Careers_Aspen_Dental', employer: 'Aspen Dental' }, // 1631
  { host: 'papajohns.wd1', site: 'PapaJohnsCareers', employer: 'Papa John\'s' }, // 1617
  { host: 'jj.wd5', site: 'JJ', employer: 'Johnson & Johnson' }, // 1601
  { host: 'asmglobal.wd1', site: 'careers', employer: 'Legends Global' }, // 1584
  { host: 'danaher.wd1', site: 'DanaherJobs', employer: 'Danaher' }, // 1549
  { host: 'jeffersonhealth.wd5', site: 'ThomasJeffersonExternal', employer: 'Jefferson Health' }, // 1396
  { host: 'gdit.wd5', site: 'External_Career_Site', employer: 'General Dynamics Information Technology' }, // 1375
  { host: 'geisinger.wd5', site: 'GeisingerExternal', employer: 'Geisinger' }, // 1353
  { host: 'houstonmethodist.wd12', site: 'GTI', employer: 'Houston Methodist' }, // 1337
  { host: 'rrhs.wd5', site: 'RRH', employer: 'Rochester Regional Health' }, // 1326
  { host: 'paloaltonetworks.wd5', site: 'panwexternalcareers', employer: 'Palo Alto Networks' }, // 1322
  { host: 'greystar.wd1', site: 'External', employer: 'Greystar' }, // 1313
  { host: 'basspro.wd1', site: 'careers', employer: 'Bass Pro Shops' }, // 1272
  { host: 'hyvee.wd1', site: 'HyVeeCareers', employer: 'Hy-Vee' }, // 1250
  { host: 'carmax.wd1', site: 'External', employer: 'Carmax' }, // 1182
  { host: 'ohiohealth.wd5', site: 'OhioHealthJobs', employer: 'OhioHealth' }, // 1136
  { host: 'db.wd3', site: 'DBWebsite', employer: 'Deutsche Bank' }, // 1124
  { host: 'ivyrehab.wd5', site: 'Ivy_Rehab', employer: 'Ivy Rehab' }, // 1047
  { host: 'ms.wd5', site: 'External', employer: 'Morgan Stanley' }, // 1015
  { host: 'fifththird.wd5', site: '53careers', employer: 'Fifth Third Bank' }, // 1004
  { host: 'heinz.wd1', site: 'KraftHeinz_Careers', employer: 'Kraft Heinz' }, // 952
  { host: 'kbr.wd5', site: 'KBR_Careers', employer: 'KBR' }, // 904
  { host: 'homedepot.wd5', site: 'CareerDepot', employer: 'The Home Depot' }, // 892
  { host: 'carrier.wd5', site: 'jobs', employer: 'Carrier' }, // 884
  { host: 'guidehouse.wd1', site: 'External', employer: 'Guidehouse' }, // 868
  { host: 'fmr.wd1', site: 'FidelityCareers', employer: 'Fidelity Investments' }, // 867
  { host: 'cat.wd5', site: 'CaterpillarCareers', employer: 'Caterpillar' }, // 862
  { host: 'medline.wd5', site: 'Medline', employer: 'Medline Industries' }, // 862
  { host: 'motorolasolutions.wd5', site: 'Careers', employer: 'Motorola Solutions' }, // 855
  { host: 'flir.wd1', site: 'flircareers', employer: 'Teledyne FLIR' }, // 845
  { host: 'leonardocompany.wd3', site: 'LeonardoCareerSite', employer: 'Leonardo DRS' }, // 828
  { host: 'intel.wd1', site: 'External', employer: 'Intel' }, // 824
  { host: 'wynd.wd5', site: 'External', employer: 'Travel + Leisure Co.' }, // 814
  { host: 'gartner.wd5', site: 'EXT', employer: 'Gartner' }, // 804
  { host: 'elara.wd5', site: 'External', employer: 'Elara Caring' }, // 803
  { host: 'lilly.wd115', site: 'LLY', employer: 'Eli Lilly and Company' }, // 793
  { host: 'msd.wd5', site: 'SearchJobs', employer: 'Merck' }, // 784
  { host: 'amcor.wd5', site: 'Amcor_External_Career_Site', employer: 'Amcor' }, // 783
  { host: 'prim.wd108', site: 'Primoris', employer: 'Primoris Services' }, // 778
  { host: 'analogdevices.wd1', site: 'External', employer: 'Analog Devices' }, // 754
  { host: 'dentsuaegis.wd3', site: 'DAN_GLOBAL', employer: 'Dentsu' }, // 749
  { host: 'huntington.wd12', site: 'HNBcareers', employer: 'Huntington Bank' }, // 735
  { host: 'mufgub.wd3', site: 'MUFG-Careers', employer: 'MUFG Americas' }, // 728
  { host: '3m.wd1', site: 'Search', employer: '3M' }, // 722
  { host: 'cadence.wd1', site: 'External_Careers', employer: 'Cadence Design Systems' }, // 698
  { host: 'usc.wd5', site: 'ExternalUSCCareers', employer: 'University of Southern California' }, // 681
  { host: 'medtronic.wd1', site: 'MedtronicCareers', employer: 'Medtronic' }, // 680
  { host: 'kencogroup.wd12', site: 'Kenco', employer: 'Kenco Logistics' }, // 646
  { host: 'accenture.wd103', site: 'AvanadeCareers', employer: 'Avanade' }, // 593
  { host: 'hubinternational.wd1', site: 'HUBInternational', employer: 'HUB International' }, // 592
  { host: 'keybank.wd5', site: 'External_Career_Site', employer: 'KeyBank' }, // 592
  { host: 'moog.wd5', site: 'MOOG_External_Career_Site', employer: 'Moog' }, // 567
  { host: 'generalmotors.wd5', site: 'Careers_GM', employer: 'General Motors' }, // 565
  { host: 'honorhealth.wd12', site: 'HonorHealth_careers', employer: 'HonorHealth' }, // 553
  { host: 'pfizer.wd1', site: 'PfizerCareers', employer: 'Pfizer' }, // 533
  { host: 'generac.wd5', site: 'External', employer: 'Generac' }, // 532
  { host: 'broadcom.wd1', site: 'External_Career', employer: 'Broadcom' }, // 530
  { host: 'aritzia.wd3', site: 'External', employer: 'Aritzia' }, // 520
  { host: 'onehealthineers.wd3', site: 'SHSJB', employer: 'Siemens Healthineers' }, // 516
  { host: 'mgmresorts.wd5', site: 'MGMCareers', employer: 'MGM Resorts International' }, // 514
  { host: 'choa.wd12', site: 'externalcareers', employer: 'Children\'s Healthcare of Atlanta' }, // 505
  { host: 'usc.wd5', site: 'ExternalKeckUSCCareers', employer: 'University of Southern California' }, // 503
  { host: 'copeland.wd5', site: 'Copeland_External_Careers_Page', employer: 'Copeland' }, // 494
  { host: 'aero.wd5', site: 'External', employer: 'The Aerospace Corporation' }, // 490
  { host: 'fabletics.wd1', site: 'fabletics', employer: 'Fabletics' }, // 489
  { host: 'paypal.wd1', site: 'jobs', employer: 'PayPal' }, // 487
  { host: 'nordstrom.wd501', site: 'nordstrom_careers', employer: 'Nordstrom' }, // 482
  { host: 'mastercard.wd1', site: 'CorporateCareers', employer: 'Mastercard' }, // 481
  { host: 'fis.wd5', site: 'SearchJobs', employer: 'FIS' }, // 476
  { host: 'crowdstrike.wd5', site: 'crowdstrikecareers', employer: 'CrowdStrike' }, // 475
  { host: 'copart.wd12', site: 'Copart', employer: 'Copart' }, // 472
  { host: 'clark.wd503', site: 'ClarkExternal', employer: 'Clark Construction' }, // 450
  { host: 'barrywehmiller.wd1', site: 'BWCareers', employer: 'Barry-Wehmiller' }, // 436
  { host: 'dulyhealthandcare.wd1', site: 'Duly', employer: 'Duly Health and Care' }, // 425
  { host: 'crateandbarrel.wd1', site: 'CBH', employer: 'Crate & Barrel' }, // 423
  { host: 'marvell.wd1', site: 'MarvellCareers', employer: 'Marvell Technology' }, // 420
  { host: 'airproducts.wd5', site: 'AP0001', employer: 'Air Products' }, // 414
  { host: 'centene.wd5', site: 'Centene_External', employer: 'Centene' }, // 395
  { host: 'allstate.wd5', site: 'allstate_careers', employer: 'Allstate' }, // 388
  { host: 'airliquidehr.wd3', site: 'AirgasExternalCareer', employer: 'Airgas' }, // 387
  { host: 'mcw.wd503', site: 'ExternalCareers', employer: 'Medical College of Wisconsin' }, // 386
  { host: 'avav.wd1', site: 'AVAV', employer: 'AeroVironment' }, // 381
  { host: 'curtisswright.wd1', site: 'CW_External_Career_Site', employer: 'Curtiss-Wright' }, // 361
  { host: 'elanco.wd5', site: 'External_Career', employer: 'Elanco' }, // 361
  { host: 'borgwarner.wd5', site: 'BorgWarner_Careers', employer: 'BorgWarner' }, // 358
  { host: 'genmills.wd1', site: 'GMI_External_Careers', employer: 'General Mills' }, // 351
  { host: 'burlington.wd5', site: 'BurlingtonCareers', employer: 'Burlington Stores' }, // 347
  { host: 'agilent.wd5', site: 'Agilent_Careers', employer: 'Agilent Technologies' }, // 335
  { host: 'cliftonlarsonallen.wd115', site: 'CLA', employer: 'CLA (CliftonLarsonAllen)' }, // 330
  { host: 'brunswick.wd1', site: 'search', employer: 'Brunswick' }, // 330
  { host: 'faithtechnologies.wd1', site: 'FTI', employer: 'Faith Technologies' }, // 328
  { host: 'hdsupply.wd1', site: 'External', employer: 'HD Supply' }, // 309
  { host: 'nextracker.wd5', site: 'nextpower_careers', employer: 'Nextracker (Nextpower)' }, // 290
  { host: 'fnbcorp.wd501', site: 'FNBCORP', employer: 'FNB' }, // 286
  { host: 'jbtm.wd108', site: 'JBT_Marel_Career_Site', employer: 'JBT Marel' }, // 285
  { host: 'bbinsurance.wd1', site: 'Careers', employer: 'Brown & Brown' }, // 284
  { host: 'meijer.wd5', site: 'Meijer_Stores_Leadership', employer: 'Meijer' }, // 281
  { host: 'piramalpharma.wd102', site: 'PIRAMAL_EXTERNAL_CAREERS', employer: 'Piramal Pharma Solutions' }, // 277
  { host: 'fox.wd1', site: 'Domestic', employer: 'Fox' }, // 269
  { host: 'loewshotels.wd5', site: 'loewshotels', employer: 'Loews Hotels' }, // 266
  { host: 'aspentech.wd5', site: 'aspentech', employer: 'AspenTech' }, // 261
  { host: 'idexcorp.wd5', site: 'IDEX_Careers', employer: 'IDEX' }, // 260
  { host: 'ffive.wd5', site: 'f5jobs', employer: 'F5' }, // 258
  { host: 'huron.wd1', site: 'huroncareers', employer: 'Huron' }, // 250
  { host: 'gapinc.wd1', site: 'GAPINC', employer: 'Gap' }, // 246
  { host: 'beigene.wd5', site: 'BeiGene', employer: 'BeiGene' }, // 246
  { host: 'campbellsoup.wd5', site: 'ExternalCareers_GlobalSite', employer: 'Campbell\'s' }, // 242
  { host: 'draper.wd5', site: 'Draper_Careers', employer: 'The Charles Stark Draper Laboratory' }, // 235
  { host: 'biibhr.wd3', site: 'external', employer: 'Biogen' }, // 233
  { host: 'ipsen.wd103', site: 'Ipsen_Careers', employer: 'Ipsen' }, // 233
  { host: 'geico.wd1', site: 'External', employer: 'Geico' }, // 230
  { host: 'menasha.wd12', site: 'MenashaCorp', employer: 'Menasha' }, // 221
  { host: 'fireflyspace.wd115', site: 'Firefly', employer: 'Firefly Aerospace' }, // 220
  { host: 'daikinapplied.wd1', site: 'Daikin-Careers', employer: 'Daikin Applied' }, // 216
  { host: 'invesco.wd1', site: 'IVZ', employer: 'Invesco' }, // 211
  { host: 'cdw.wd5', site: 'Careers', employer: 'CDW' }, // 203
  { host: 'mksinst.wd1', site: 'MKSCareersAmericas', employer: 'MKS Instruments' }, // 203
  { host: 'columbiabank.wd108', site: 'Columbia', employer: 'Columbia Bank' }, // 201
  { host: 'littelfuse.wd1', site: 'Littelfuse-Careers', employer: 'Littelfuse' }, // 198
  { host: 'illumina.wd1', site: 'illumina-careers', employer: 'Illumina' }, // 197
  { host: 'genesys.wd1', site: 'Genesys', employer: 'Genesys' }, // 189
  { host: 'firstam.wd1', site: 'firstamericancareers', employer: 'First American Financial' }, // 180
  { host: 'equifax.wd5', site: 'External', employer: 'Equifax' }, // 180
  { host: 'pacelabs.wd108', site: 'Careers', employer: 'Pace Analytical Services' }, // 179
  { host: 'cumminggroup.wd1', site: 'CGC', employer: 'Cumming Group' }, // 174
  { host: 'aksteel.wd1', site: 'careers', employer: 'Cleveland-Cliffs' }, // 174
  { host: 'ncr.wd1', site: 'ext_us', employer: 'NCR Voyix' }, // 171
  { host: 'cornell.wd1', site: 'CornellCareerPage', employer: 'Cornell University' }, // 170
  { host: 'frostbank.wd5', site: 'external', employer: 'Frost Bank' }, // 166
  { host: 'calistacorp.wd1', site: 'Yulista', employer: 'Yulista' }, // 166
  { host: 'pru.wd5', site: 'Careers', employer: 'Prudential Financial' }, // 165
  { host: 'lennar.wd1', site: 'Lennar_Jobs', employer: 'Lennar' }, // 165
  { host: 'capgroup.wd1', site: 'capitalgroupcareers', employer: 'Capital Group' }, // 162
  { host: 'meijer.wd5', site: 'Meijer', employer: 'Meijer' }, // 160
  { host: 'eisneramper.wd1', site: 'EisnerAmper_External', employer: 'EisnerAmper' }, // 160
  { host: 'plantemoran.wd1', site: 'pmexternalcareers', employer: 'Plante Moran' }, // 156
  { host: 'graco.wd501', site: 'Graco_Careers', employer: 'Graco' }, // 154
  { host: 'citjpl.wd5', site: 'Jobs', employer: 'NASA Jet Propulsion Laboratory' }, // 150
  { host: 'condenast.wd115', site: 'CondeCareers', employer: 'Conde Nast' }, // 144
  { host: 'associatedbank.wd1', site: 'external_careers', employer: 'Associated Bank' }, // 143
  { host: 'cbh.wd12', site: 'CherryBekaert', employer: 'Cherry Bekaert' }, // 141
  { host: 'horizonmedia.wd1', site: 'CareerOpportunities', employer: 'Horizon Media' }, // 140
  { host: 'maersk.wd3', site: 'APMT_Careers', employer: 'Maersk' }, // 137
  { host: 'masterbrand.wd12', site: 'Careers', employer: 'MasterBrand' }, // 134
  { host: 'clearchanneloutdoor.wd5', site: 'CCO', employer: 'Clear Channel Outdoor Holdings' }, // 133
  { host: 'fragomen.wd115', site: 'FragomenCareers', employer: 'Fragomen' }, // 131
  { host: 'amerisbank.wd108', site: 'Ameris_Bank_Careers', employer: 'Ameris Bank' }, // 129
  { host: 'asu.wd1', site: 'ASUStaffCareers', employer: 'Arizona State University' }, // 126
  { host: 'clearesult.wd1', site: 'CLEAResult_External_Careers', employer: 'CLEAResult' }, // 125
  { host: 'baldwin.wd1', site: 'Baldwin', employer: 'Baldwin Group' }, // 123
  { host: 'pacificlife.wd1', site: 'PacificLifeCareers', employer: 'Pacific Life' }, // 119
  { host: 'lmu.wd1', site: 'Careers', employer: 'Loyola Marymount University' }, // 118
  { host: 'verdantas.wd108', site: 'Verdantas', employer: 'Verdantas' }, // 115
  { host: 'empower.wd12', site: 'empower', employer: 'Empower AI' }, // 115
  { host: 'pattersoncompanies.wd501', site: 'PDCO', employer: 'Patterson Companies' }, // 114
  { host: 'recar.wd108', site: 'SLATEcareers', employer: 'Slate Auto' }, // 113
  { host: 'chrobinson.wd5', site: 'CHRobinson', employer: 'C. H. Robinson Worldwide' }, // 112
  { host: 'caa.wd1', site: 'Careers', employer: 'CAA' }, // 104
  { host: 'aspendental.wd1', site: 'Careers_ClearChoice', employer: 'Aspen Dental' }, // 103
  { host: 'crosscountrymortgage.wd1', site: 'CCMCareers', employer: 'CrossCountry Mortgage' }, // 103
  { host: 'freese.wd1', site: 'Freese_Nichols_External', employer: 'Freese and Nichols' }, // 99
  { host: 'cyrusone.wd1', site: 'CyrusOneCareerPortal', employer: 'CyrusOne' }, // 96
  { host: 'abglobal.wd1', site: 'alliancebernsteincareers', employer: 'AllianceBernstein' }, // 95
  { host: 'modmed.wd501', site: 'ModMed12', employer: 'ModMed' }, // 90
  { host: 'guardianlife.wd5', site: 'Guardian-Life-Careers', employer: 'Guardian Life' }, // 88
  { host: 'earlywarning.wd5', site: 'earlywarningcareers', employer: 'Early Warning Services' }, // 84
  { host: 'nbtbancorp.wd12', site: 'NBT-B', employer: 'NBT Bancorp' }, // 82
  { host: 'northwesternmutual.wd5', site: 'CORPORATE-CAREERS', employer: 'Northwestern Mutual' }, // 82
  { host: 'ankura.wd5', site: 'Ankura', employer: 'Ankura' }, // 80
  { host: 'choicehotels.wd5', site: 'HotelExternal', employer: 'Choice Hotels International' }, // 76
  { host: 'exelixis.wd1', site: 'Exel', employer: 'Exelixis' }, // 74
  { host: 'ebi.wd5', site: 'ebadcareers', employer: 'Ensign-Bickford Aerospace & Defense Company' }, // 72
  { host: 'ceritypartners.wd12', site: 'ceritypartnerscareers', employer: 'Cerity Partners' }, // 71
  { host: 'inspirebrands.wd5', site: 'InspireCareers', employer: 'Inspire Brands' }, // 71
  { host: 'epiqsystems.wd503', site: 'Epiq_Careers', employer: 'Epiq' }, // 70
  { host: 'cubic.wd1', site: 'cubic_USA_careers', employer: 'Cubic' }, // 70
  { host: 'amlrightsource.wd1', site: 'amlrightsource', employer: 'AML RightSource' }, // 65
  { host: 'hklaw.wd1', site: 'Holland_Knight', employer: 'Holland & Knight' }, // 64
  { host: 'bloomberg.wd1', site: 'Bloombergindustrygroup_External_Career_Site', employer: 'Bloomberg Industry Group' }, // 64
  { host: 'canvasinc.wd108', site: 'Canvas', employer: 'Canvas' }, // 62
  { host: 'fanniemae.wd1', site: 'FannieMaeCareers', employer: 'Fannie Mae' }, // 55
  { host: 'choicehotels.wd5', site: 'External', employer: 'Choice Hotels International' }, // 55
  { host: 'etsy.wd5', site: 'Etsy_Careers', employer: 'Etsy' }, // 55
  { host: 'carlyle.wd1', site: 'Carlyle', employer: 'Carlyle' }, // 54
  { host: 'learfield.wd5', site: 'Learfield', employer: 'Learfield' }, // 51
  { host: 'circle.wd1', site: 'Circle', employer: 'Circle Internet Group' }, // 49
  { host: 'aspendental.wd1', site: 'Careers_The_Aspen_Group', employer: 'Aspen Dental' }, // 42
  { host: 'agilent.wd5', site: 'Agilent_Student_Careers', employer: 'Agilent Technologies' }, // 42
  { host: 'bbinsurance.wd1', site: 'ArrowheadCareers', employer: 'Brown & Brown' }, // 36
  { host: 'lennar.wd1', site: 'Early_Careers', employer: 'Lennar' }, // 20
  { host: 'clark.wd503', site: 'C3MExternal', employer: 'Clark Construction' }, // 19
  { host: 'plantemoran.wd1', site: 'Opportunity', employer: 'Plante Moran' }, // 18
  { host: 'greystar.wd1', site: 'Campus', employer: 'Greystar' }, // 12
  { host: 'hyvee.wd1', site: 'MidwestHeritageCareers', employer: 'Hy-Vee' }, // 12
  { host: 'baldwin.wd1', site: 'MSI', employer: 'Baldwin Group' }, // 12
  { host: 'abbott.wd5', site: 'Agency', employer: 'Abbott' }, // 10
  { host: 'fox.wd1', site: 'FOXTVST_Central', employer: 'Fox' }, // 9
  { host: 'disney.wd5', site: 'disneycareer', employer: 'The Walt Disney Company' }, // 4
  { host: 'baldwin.wd1', site: 'Westwood-Insurance-Agency', employer: 'Baldwin Group' }, // 4
  { host: 'clark.wd503', site: 'Altura', employer: 'Clark Construction' }, // 3
  { host: 'clark.wd503', site: 'Carta', employer: 'Clark Construction' }, // 3
  { host: 'cadence.wd1', site: 'University_Talent', employer: 'Cadence Design Systems' }, // 1
  { host: 'geisinger.wd5', site: 'CCHCExternal', employer: 'Geisinger' }, // 1
  // Weak-state large employers found by career-site discovery, 2026-12-19 (scripts/jobsreport/career_site.py).
  { host: 'ccf.wd1', site: 'ClevelandClinicCareers', employer: 'Cleveland Clinic' }, // 2326
  { host: 'ochsner.wd1', site: 'Ochsner', employer: 'Ochsner Health' }, // 1752
  { host: 'jbhunt.wd501', site: 'Careers', employer: 'J.B. Hunt' }, // 380
  { host: 'elevancehealth.wd1', site: 'ANT', employer: 'Elevance Health' }, // 238
  { host: 'stjude.wd1', site: 'stjude', employer: "St. Jude Children's Research Hospital" }, // 221
  { host: 'goodyear.wd1', site: 'GoodyearCareers', employer: 'Goodyear' }, // 106
  { host: 'unum.wd1', site: 'External', employer: 'Unum' }, // 69
  { host: 'corteva.wd5', site: 'Corteva', employer: 'Corteva' }, // 39
  // Defense, health systems and utilities found for the function gaps, 2026-12-19 (Phase 5).
  // RTX (globalhr.wd5/REC_RTX_Ext_Gateway) moved to the Phenom feed 2026-12-21: its Workday list answers a Cloudflare challenge on every run.
  { host: 'aah.wd115', site: 'External', employer: 'Advocate Health' }, // 2000+ (Atrium Health, Aurora, Advocate)
  { host: 'bannerhealth.wd108', site: 'Careers', employer: 'Banner Health' }, // 1435
  { host: 'imh.wd108', site: 'IntermountainCareers', employer: 'Intermountain Health' }, // 1518
  { host: 'ameren.wd1', site: 'External', employer: 'Ameren' }, // 92
]
