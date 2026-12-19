// Universities and research institutes that post on Interfolio Faculty Search (2026-12-19), with the campus town used when a
// posting's location names no state. Found by sampling Interfolio position ids 176000-200000 (every 12th) and reading each tenant's
// public board; job counts that day in the comment. Foreign campuses (Abu Dhabi, Vietnam, Canada, Japan ...) are left out; their
// postings would not pass the US screen anyway.
import type { InterfolioBoard } from '@/lib/jobs/interfolio-rules'

export const INTERFOLIO_BOARDS: readonly InterfolioBoard[] = [
  { tenant: 10774, employer: "Columbia University", home: "New York, NY" }, // 650
  { tenant: 31697, employer: "University of Pennsylvania", home: "Philadelphia, PA" }, // 591
  { tenant: 13789, employer: "New York University", home: "New York, NY" }, // 518
  { tenant: 54566, employer: "UT Southwestern Medical Center", home: "Dallas, TX" }, // 439
  { tenant: 16224, employer: "University of Rochester", home: "Rochester, NY" }, // 420
  { tenant: 28343, employer: "University of Washington", home: "Seattle, WA" }, // 414
  { tenant: 15989, employer: "University of Chicago", home: "Chicago, IL" }, // 401
  { tenant: 16712, employer: "Yale University", home: "New Haven, CT" }, // 310
  { tenant: 9635, employer: "Arizona State University", home: "Tempe, AZ" }, // 303
  { tenant: 12577, employer: "Johns Hopkins University", home: "Baltimore, MD" }, // 286
  { tenant: 15714, employer: "University of Texas at Austin", home: "Austin, TX" }, // 266
  { tenant: 23073, employer: "NYU Langone Health", home: "New York, NY" }, // 236
  { tenant: 50272, employer: "University of Virginia", home: "Charlottesville, VA" }, // 224
  { tenant: 15527, employer: "Texas A&M University", home: "College Station, TX" }, // 210
  { tenant: 31694, employer: "Case Western Reserve University", home: "Cleveland, OH" }, // 179
  { tenant: 46008, employer: "Vanderbilt University Medical Center", home: "Nashville, TN" }, // 160
  { tenant: 14427, employer: "Princeton University", home: "Princeton, NJ" }, // 149
  { tenant: 16068, employer: "University of Michigan", home: "Ann Arbor, MI" }, // 145
  { tenant: 16123, employer: "University of Oklahoma", home: "Norman, OK" }, // 144
  { tenant: 32267, employer: "DePaul University", home: "Chicago, IL" }, // 124
  { tenant: 10625, employer: "Clemson University", home: "Clemson, SC" }, // 113
  { tenant: 10338, employer: "Carnegie Mellon University", home: "Pittsburgh, PA" }, // 111
  { tenant: 13374, employer: "Middlebury College", home: "Middlebury, VT" }, // 106
  { tenant: 10128, employer: "Brown University", home: "Providence, RI" }, // 98
  { tenant: 14053, employer: "Oklahoma State University", home: "Stillwater, OK" }, // 89
  { tenant: 39392, employer: "University of Tennessee, Knoxville", home: "Knoxville, TN" }, // 79
  { tenant: 15355, employer: "Stony Brook University", home: "Stony Brook, NY" }, // 78
  { tenant: 15864, employer: "Tufts University", home: "Medford, MA" }, // 78
  { tenant: 16056, employer: "University of Maryland, Baltimore County", home: "Baltimore, MD" }, // 74
  { tenant: 56358, employer: "University of Tennessee at Chattanooga", home: "Chattanooga, TN" }, // 74
  { tenant: 9844, employer: "Bard College", home: "Annandale-on-Hudson, NY" }, // 72
  { tenant: 16340, employer: "Vanderbilt University", home: "Nashville, TN" }, // 72
  { tenant: 46259, employer: "University of Oklahoma Health Sciences Center", home: "Oklahoma City, OK" }, // 67
  { tenant: 11780, employer: "Georgetown University", home: "Washington, DC" }, // 64
  { tenant: 16121, employer: "University of Notre Dame", home: "Notre Dame, IN" }, // 59
  { tenant: 16487, employer: "Washington University in St. Louis", home: "St. Louis, MO" }, // 59
  { tenant: 68232, employer: "Ponce Health Sciences University", home: "Ponce, PR" }, // 57
  { tenant: 15294, employer: "St. Mary's College of Maryland", home: "St. Mary's City, MD" }, // 48
  { tenant: 13191, employer: "Massachusetts Institute of Technology", home: "Cambridge, MA" }, // 48
  { tenant: 22345, employer: "Saint Mary's College of California", home: "Moraga, CA" }, // 47
  { tenant: 11181, employer: "Duquesne University", home: "Pittsburgh, PA" }, // 40
  { tenant: 22041, employer: "Monell Chemical Senses Center", home: "Philadelphia, PA" }, // 38
  { tenant: 16278, employer: "University of West Alabama", home: "Livingston, AL" }, // 35
  { tenant: 69563, employer: "Southern Illinois University Edwardsville", home: "Edwardsville, IL" }, // 33
  { tenant: 11646, employer: "Fordham University", home: "New York, NY" }, // 31
  { tenant: 12094, employer: "Hobart and William Smith Colleges", home: "Geneva, NY" }, // 30
  { tenant: 11002, employer: "Dartmouth College", home: "Hanover, NH" }, // 29
  { tenant: 16070, employer: "University of Michigan-Flint", home: "Flint, MI" }, // 29
  { tenant: 11312, employer: "Emory University", home: "Atlanta, GA" }, // 28
  { tenant: 14966, employer: "Scripps College", home: "Claremont, CA" }, // 27
  { tenant: 41527, employer: "Rice University", home: "Houston, TX" }, // 27
  { tenant: 44328, employer: "Chapman University", home: "Orange, CA" }, // 25
  { tenant: 14275, employer: "Pepperdine University", home: "Malibu, CA" }, // 25
  { tenant: 55109, employer: "Baylor University", home: "Waco, TX" }, // 24
  { tenant: 52828, employer: "Simons Foundation", home: "New York, NY" }, // 24
  { tenant: 80873, employer: "Howard University", home: "Washington, DC" }, // 23
  { tenant: 18488, employer: "Hamilton College", home: "Clinton, NY" }, // 21
  { tenant: 10672, employer: "Colby College", home: "Waterville, ME" }, // 20
  { tenant: 10683, employer: "Colgate University", home: "Hamilton, NY" }, // 20
  { tenant: 11893, employer: "Grinnell College", home: "Grinnell, IA" }, // 19
  { tenant: 10021, employer: "Boston College", home: "Chestnut Hill, MA" }, // 18
  { tenant: 16069, employer: "University of Michigan-Dearborn", home: "Dearborn, MI" }, // 18
  { tenant: 10842, employer: "Connecticut College", home: "New London, CT" }, // 15
  { tenant: 44312, employer: "Simpson College", home: "Indianola, IA" }, // 14
  { tenant: 16106, employer: "University of North Carolina at Chapel Hill", home: "Chapel Hill, NC" }, // 14
  { tenant: 12887, employer: "Lehigh University", home: "Bethlehem, PA" }, // 14
  { tenant: 15441, employer: "Swarthmore College", home: "Swarthmore, PA" }, // 13
  { tenant: 12784, employer: "Lafayette College", home: "Easton, PA" }, // 13
  { tenant: 16338, employer: "Valparaiso University", home: "Valparaiso, IN" }, // 12
  { tenant: 11936, employer: "Hamilton College", home: "Clinton, NY" }, // 12
  { tenant: 36568, employer: "Carnegie Science", home: "Washington, DC" }, // 12
  { tenant: 9856, employer: "Bates College", home: "Lewiston, ME" }, // 11
  { tenant: 15304, employer: "Stanford University", home: "Stanford, CA" }, // 10
  { tenant: 11076, employer: "Denison University", home: "Granville, OH" }, // 10
  { tenant: 16449, employer: "Wake Forest University", home: "Winston Salem, NC" }, // 10
  { tenant: 11601, employer: "Flagler College", home: "St Augustine, FL" }, // 8
  { tenant: 16648, employer: "Williams College", home: "Williamstown, MA" }, // 6
  { tenant: 16075, employer: "University of Minnesota-Twin Cities", home: "Minneapolis, MN" }, // 5
  { tenant: 14800, employer: "Saint Mary's College", home: "Notre Dame, IN" }, // 5
  { tenant: 16271, employer: "University of Tulsa", home: "Tulsa, OK" }, // 5
  { tenant: 41349, employer: "University of Washington", home: "Seattle, WA" }, // 4
  { tenant: 15232, employer: "Southwestern University", home: "Georgetown, TX" }, // 4
  { tenant: 11992, employer: "Haverford College", home: "Haverford, PA" }, // 4
  { tenant: 14300, employer: "Phillips Theological Seminary", home: "Tulsa, OK" }, // 3
  { tenant: 9535, employer: "Amherst College", home: "Amherst, MA" }, // 3
  { tenant: 14515, employer: "Reed College", home: "Portland, OR" }, // 3
  { tenant: 16067, employer: "University of Miami", home: "Coral Gables, FL" }, // 3
  { tenant: 50202, employer: "Arc Institute", home: "Palo Alto, CA" }, // 3
  { tenant: 10157, employer: "Bryn Mawr College", home: "Bryn Mawr, PA" }, // 2
  { tenant: 10728, employer: "College of the Holy Cross", home: "Worcester, MA" }, // 2
  { tenant: 15053, employer: "Smith College", home: "Northampton, MA" }, // 2
  { tenant: 21793, employer: "New-York Historical Society", home: "New York, NY" }, // 2
  { tenant: 52755, employer: "Ohio State University", home: "Columbus, OH" }, // 2
  { tenant: 46791, employer: "Cold Spring Harbor Laboratory", home: "Cold Spring Harbor, NY" }, // 1
  { tenant: 13431, employer: "Millikin University", home: "Decatur, IL" }, // 1
  { tenant: 11702, employer: "Franklin and Marshall College", home: "Lancaster, PA" }, // 1
]
