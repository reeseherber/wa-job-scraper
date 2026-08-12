// ABOUTME: Built-in portal registry for the default Pierce/S.King County search.
// ABOUTME: Override via --portals <file.json> to target a different region.

/** @type {import('./lib/types.js').Portal[]} */
export const PORTALS = [
  // NeoGov — governmentjobs.com
  { name: 'Pierce County',       platform: 'neogov', url: 'https://www.governmentjobs.com/careers/piercecountywa' },
  { name: 'City of Tacoma',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/tacoma' },
  { name: 'King County',         platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kingcounty' },
  { name: 'City of Auburn',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/auburn' },
  { name: 'City of Renton',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/rentonwa' },
  { name: 'City of Federal Way', platform: 'neogov', url: 'https://www.governmentjobs.com/careers/federalway' },
  { name: 'City of Kent',        platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kent' },
  { name: 'City of Lakewood',    platform: 'neogov', url: 'https://www.governmentjobs.com/careers/lakewoodwa' },
  { name: 'City of Puyallup',    platform: 'neogov', url: 'https://www.governmentjobs.com/careers/puyallup' },
  { name: 'Port of Tacoma',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/portoftacoma' },
  { name: 'Pierce Transit',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/piercetransit' },
  { name: 'WA Courts',           platform: 'neogov', url: 'https://www.governmentjobs.com/careers/courtswa' },
  { name: 'WA State',            platform: 'neogov', url: 'https://www.governmentjobs.com/careers/washington' },
  { name: 'KCLS',                platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kcls' },
  { name: 'KCHA',                platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kcha' },

  // NeoGov — schooljobs.com (same platform, different hostname)
  { name: 'Tacoma Community College',      platform: 'neogov', url: 'https://www.schooljobs.com/careers/tacomacc' },
  { name: 'Clover Park Technical College', platform: 'neogov', url: 'https://www.schooljobs.com/careers/cptc' },
  { name: 'Pierce College',                platform: 'neogov', url: 'https://www.schooljobs.com/careers/piercedist' },
  { name: 'Green River College',           platform: 'neogov', url: 'https://www.schooljobs.com/careers/greenriveredu' },

  // AppliTrack / Frontline Recruitment
  { name: 'Bethel SD',      platform: 'applitrack', url: 'https://phl.applitrack.com/bethelsd/onlineapp' },
  { name: 'Auburn SD',      platform: 'applitrack', url: 'https://www.applitrack.com/auburnsd/onlineapp' },
  { name: 'Highline SD',    platform: 'applitrack', url: 'https://www.applitrack.com/highlineschools/onlineapp' },
  { name: 'Federal Way PS', platform: 'applitrack', url: 'https://www.applitrack.com/federalway/onlineapp' },
  { name: 'Kent SD',        platform: 'applitrack', url: 'https://www.applitrack.com/kentsd/onlineapp' },
  { name: 'Puyallup SD',    platform: 'applitrack', url: 'https://www.applitrack.com/puyallupk12/onlineapp' },
  { name: 'Steilacoom SD',  platform: 'applitrack', url: 'https://www.applitrack.com/steilacoom/onlineapp' },
  { name: 'Renton SD',      platform: 'applitrack', url: 'https://www.applitrack.com/rentonschools/onlineapp' },
  { name: 'White River SD', platform: 'applitrack', url: 'https://www.applitrack.com/whiteriver/onlineapp' },
  { name: 'Orting SD',      platform: 'applitrack', url: 'https://www.applitrack.com/ortingschools/onlineapp' },

  // FastTrack / WRDC (school districts, frameset-based)
  { name: 'Peninsula SD', platform: 'fasttrack', url: 'https://www2.wrdc.wa-k12.net/scripts/cgiip.exe/WService=wpeninss71/rapplmnu03.w' },

  // HRMplus
  { name: 'Sumner-Bonney Lake SD', platform: 'hrmplus', url: 'https://sumnerjobs.hrmplus.net/JobOpenings.aspx' },
  { name: 'Franklin Pierce SD',    platform: 'hrmplus', url: 'https://franklinpiercejobs.hrmplus.net/JobOpenings.aspx' },

  // Workday (private sector — WA-location filter applied by adapter)
  { name: 'Boeing',     platform: 'workday', url: 'https://boeing.wd1.myworkdayjobs.com/EXTERNAL_CAREERS' },
  { name: 'T-Mobile',   platform: 'workday', url: 'https://tmobile.wd1.myworkdayjobs.com/External' },
  { name: 'Salesforce', platform: 'workday', url: 'https://salesforce.wd12.myworkdayjobs.com/External_Career_Site' },
  { name: 'Tableau',    platform: 'workday', url: 'https://salesforce.wd12.myworkdayjobs.com/Tableau' },
  { name: 'F5',         platform: 'workday', url: 'https://ffive.wd5.myworkdayjobs.com/f5jobs' },
  { name: 'Nordstrom',  platform: 'workday', url: 'https://nordstrom.wd501.myworkdayjobs.com/nordstrom_careers' },
  { name: 'Expedia',    platform: 'workday', url: 'https://expedia.wd108.myworkdayjobs.com/search' },
  { name: 'Zillow',     platform: 'workday', url: 'https://zillow.wd5.myworkdayjobs.com/Zillow_Group_External' },
  { name: 'Redfin',     platform: 'workday', url: 'https://redfin.wd1.myworkdayjobs.com/redfin_careers' },
  { name: 'Intel',      platform: 'workday', url: 'https://intel.wd1.myworkdayjobs.com/External' },
  { name: 'Blue Origin', platform: 'workday', url: 'https://blueorigin.wd5.myworkdayjobs.com/BlueOrigin' },
  { name: 'Premera',     platform: 'workday', url: 'https://premera.wd5.myworkdayjobs.com/Premera' },
  { name: 'Chewy',       platform: 'workday', url: 'https://chewy.wd5.myworkdayjobs.com/External' },
  { name: 'Dell',        platform: 'workday', url: 'https://dell.wd1.myworkdayjobs.com/External' },

  // Greenhouse (public boards — WA-location filter applied by adapter)
  { name: 'Anthropic',  platform: 'greenhouse', url: 'https://boards.greenhouse.io/anthropic' },
  { name: 'Databricks', platform: 'greenhouse', url: 'https://boards.greenhouse.io/databricks' },
  { name: 'Stripe',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/stripe' },
  { name: 'Okta',       platform: 'greenhouse', url: 'https://boards.greenhouse.io/okta' },
  { name: 'Cloudflare', platform: 'greenhouse', url: 'https://boards.greenhouse.io/cloudflare' },
  { name: 'MongoDB',    platform: 'greenhouse', url: 'https://boards.greenhouse.io/mongodb' },
  { name: 'Datadog',    platform: 'greenhouse', url: 'https://boards.greenhouse.io/datadog' },
  { name: 'Elastic',    platform: 'greenhouse', url: 'https://boards.greenhouse.io/elastic' },
  { name: 'GitLab',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/gitlab' },
  { name: 'Figma',      platform: 'greenhouse', url: 'https://boards.greenhouse.io/figma' },
  { name: 'Vercel',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/vercel' },
  { name: 'Flexport',   platform: 'greenhouse', url: 'https://boards.greenhouse.io/flexport' },
  { name: 'Asana',      platform: 'greenhouse', url: 'https://boards.greenhouse.io/asana' },
  { name: 'Instacart',  platform: 'greenhouse', url: 'https://boards.greenhouse.io/instacart' },
  { name: 'Brex',       platform: 'greenhouse', url: 'https://boards.greenhouse.io/brex' },
  { name: 'Compass',    platform: 'greenhouse', url: 'https://boards.greenhouse.io/urbancompass' },
  { name: 'Reddit',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/reddit' },
  { name: 'Pinterest',  platform: 'greenhouse', url: 'https://boards.greenhouse.io/pinterest' },
  { name: 'Airbnb',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/airbnb' },
  { name: 'Block',      platform: 'greenhouse', url: 'https://boards.greenhouse.io/block' },
  { name: 'Affirm',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/affirm' },
  { name: 'Twilio',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/twilio' },
  { name: 'Dropbox',    platform: 'greenhouse', url: 'https://boards.greenhouse.io/dropbox' },
  { name: 'Tanium',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/tanium' },
  { name: 'Lyft',       platform: 'greenhouse', url: 'https://boards.greenhouse.io/lyft' },
  { name: 'SpaceX',     platform: 'greenhouse', url: 'https://boards.greenhouse.io/spacex' },
];
