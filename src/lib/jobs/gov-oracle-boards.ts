// Government employers whose own Oracle Recruiting Cloud career site lists their jobs. Each was checked live (jobs listed).
// Add a board with the host and siteNumber from its URL: https://<host>/hcmUI/CandidateExperience/en/sites/<site>/jobs.
import type { OracleBoard } from '@/lib/jobs/gov-oracle-core'

export const GOV_ORACLE_BOARDS: OracleBoard[] = [
  { host: 'fa-etvc-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1001', employer: 'Dallas County', place: 'Dallas, TX' },
  { host: 'iayzqy.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Shelby County Government', place: 'Memphis, TN' },
  { host: 'fa-etyr-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_2', employer: 'City of Oklahoma City', place: 'Oklahoma City, OK' },
  { host: 'eolj.fa.us2.oraclecloud.com', site: 'CX_3001', employer: 'Berks County', place: 'Reading, PA' },
  { host: 'eieb.fa.us6.oraclecloud.com', site: 'CX_1001', employer: 'Lucas County', place: 'Toledo, OH' },
  // Second round: more counties, cities, public schools and universities, transit and port authorities.
  { host: 'fa-etsa-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Thurston County', place: 'Thurston County, WA' },
  { host: 'efff.fa.us6.oraclecloud.com', site: 'CX_1', employer: 'St. Croix County', place: 'St. Croix County, WI' },
  { host: 'ibphjb.fa.ocs.oraclecloud.com', site: 'gwinnett', employer: 'Gwinnett County', place: 'Gwinnett County, GA' },
  { host: 'fa-exkk-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Arlington County, Virginia', place: 'Arlington, VA' },
  { host: 'eolj.fa.us2.oraclecloud.com', site: 'CX_2001', employer: 'Berks County', place: 'Reading, PA' },
  { host: 'fa-eqto-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'City of Chattanooga', place: 'Chattanooga, TN' },
  { host: 'iazjqy.fa.ocs.oraclecloud.com', site: 'CityofFortMyersCareers', employer: 'City of Fort Myers', place: 'Fort Myers, FL' },
  { host: 'ehxr.fa.us2.oraclecloud.com', site: 'City-of-Atlanta-Careers', employer: 'City of Atlanta', place: 'Atlanta, GA' },
  { host: 'iascqy.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'City of Grand Junction', place: 'Grand Junction, CO' },
  { host: 'fa-eqpz-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Polk County Board of County Commissioners', place: 'Polk County, FL' },
  { host: 'fa-esjf-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Chicago Park District', place: 'Chicago, IL' },
  { host: 'fa-ewxu-saasfaprod1.fa.ocs.oraclecloud.com', site: 'APS-Career-Site', employer: 'Arlington Public Schools', place: 'Arlington, VA' },
  { host: 'fa-eqsg-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Hillsborough County Board of County Commissioners', place: 'Tampa, FL' },
  { host: 'fa-ewlq-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'University of Tennessee', place: 'Knoxville, TN' },
  { host: 'ibqajb.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'University of Memphis', place: 'Memphis, TN' },
  { host: 'eeik.fa.us2.oraclecloud.com', site: 'CX_1001', employer: 'University of Wyoming', place: 'Laramie, WY' },
  { host: 'fa-ewca-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'University of Maine System', place: 'Maine' },
  { host: 'ibpbjb.fa.ocs.oraclecloud.com', site: 'CX_2011', employer: 'Washington Metropolitan Area Transit Authority', place: 'Washington, DC' },
  { host: 'iapiqy.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Massachusetts Port Authority', place: 'Boston, MA' },
  // The site calls itself "DC Career Site": DeKalb County, not the District of Columbia.
  { host: 'ertd.fa.us2.oraclecloud.com', site: 'CX_1001', employer: 'DeKalb County Georgia', place: 'Decatur, GA' },
  // Third round: school districts, state agencies, more counties and universities.
  { host: 'eobs.fa.us2.oraclecloud.com', site: 'CX_1001', employer: 'Gaston County Schools', place: 'Gaston County, NC' },
  { host: 'fa-exna-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Henry County Schools', place: 'Henry County, GA' },
  { host: 'emqz.fa.us2.oraclecloud.com', site: 'CX_1', employer: 'Wayne County, Michigan', place: 'Detroit, MI' },
  { host: 'ekzl.fa.us2.oraclecloud.com', site: 'CX_2001', employer: 'Brazos County', place: 'Bryan, TX' },
  { host: 'bcps-ibohjb.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Baltimore County Public Schools', place: 'Baltimore County, MD' },
  { host: 'houstonisd-ibffqy.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'Houston Independent School District', place: 'Houston, TX' },
  { host: 'ibmljb.fa.ocs.oraclecloud.com', site: 'CX_1005', employer: 'Syracuse City School District', place: 'Syracuse, NY' },
  { host: 'esgj.fa.us2.oraclecloud.com', site: 'CX_1001', employer: 'Denver Public Schools', place: 'Denver, CO' },
  { host: 'eybw.fa.us8.oraclecloud.com', site: 'Virginia-DEQ-Careers', employer: 'Virginia Department of Environmental Quality', place: 'Richmond, VA' },
  { host: 'etgi.fa.us8.oraclecloud.com', site: 'CX_4005', employer: 'Virginia Department of Transportation', place: 'Richmond, VA' },
  { host: 'fa-evyu-saasfaprod1.fa.ocs.oraclecloud.com', site: 'CX_1', employer: 'East Tennessee State University', place: 'Johnson City, TN' },
  { host: 'fa-ewkd-saasfaprod1.fa.ocs.oraclecloud.com', site: 'USF', employer: 'University of South Florida', place: 'Tampa, FL' },
]
