const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const regionCodes = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
export const countries = regionCodes.map(code => regions.of(code)).sort((a,b) => a.localeCompare(b,'en'));
export const gulfCountries = ['United Arab Emirates','Saudi Arabia','Qatar','Oman','Bahrain','Kuwait'];
export const currencies = Intl.supportedValuesOf('currency');
const currencyByCountry = { 'United Arab Emirates':'AED', 'Saudi Arabia':'SAR', Qatar:'QAR', Oman:'OMR', Bahrain:'BHD', Kuwait:'KWD', India:'INR', 'United States':'USD', 'United Kingdom':'GBP', Canada:'CAD', Australia:'AUD' };
export const defaultCurrency = country => currencyByCountry[country] ?? '';
export const payPeriods = ['month','year','hour','day','week'];
export const employmentTypes = ['Full-time','Part-time','Contract','Internship'];

export const categoryTitles = {
  'IT & Software': ['Frontend Developer','Backend Developer','Full Stack Developer','Software Engineer','IT Support Technician','Network Administrator','Systems Administrator','Cybersecurity Analyst','Data Analyst','QA Engineer','UX Designer'],
  'Sales & Marketing': ['Sales Executive','Sales Associate','Account Manager','Business Development Executive','Digital Marketing Specialist','Social Media Manager','Marketing Coordinator'],
  Healthcare: ['Staff Nurse','Registered Nurse','General Practitioner','Pharmacist','Medical Laboratory Technician','Physiotherapist','Dental Assistant','Care Assistant'],
  Hospitality: ['Hotel Manager','Front Desk Agent','Guest Relations Associate','Receptionist','Housekeeping Attendant','Room Attendant','Hotel Supervisor','Concierge','Reservations Agent'],
  Education: ['Primary School Teacher','English Teacher','Teaching Assistant','School Counsellor','School Administrator','Tutor'],
  'Office & Admin': ['Office Administrator','Administrative Assistant','Receptionist','Executive Assistant','Data Entry Clerk','Document Controller'],
  'CCTV & Security': ['CCTV Technician','CCTV Operator','CCTV Installer','Security Systems Technician','ELV Technician','Access Control Technician','Security Guard','Security Supervisor'],
  'Food & Beverage': ['Chef','Sous Chef','Commis Chef','Cook','Barista','Waiter','Waitress','Restaurant Manager','Kitchen Assistant'],
  'Construction & Trades': ['Civil Engineer','Site Supervisor','Electrician','Plumber','Carpenter','Welder','Mason','Quantity Surveyor'],
  'Engineering & Maintenance': ['Mechanical Engineer','Electrical Engineer','HVAC Technician','Maintenance Technician','Facilities Manager','Auto Mechanic','Quality Engineer'],
  'Transport & Logistics': ['Delivery Driver','Heavy Vehicle Driver','Warehouse Associate','Forklift Operator','Logistics Coordinator','Inventory Controller','Supply Chain Analyst'],
  'Retail & Customer Service': ['Cashier','Store Manager','Retail Associate','Merchandiser','Customer Service Representative','Call Centre Agent'],
  'Finance & Accounting': ['Accountant','Bookkeeper','Financial Analyst','Accounts Assistant','Auditor','Payroll Specialist'],
  'Human Resources': ['HR Assistant','HR Executive','HR Manager','Recruiter','Talent Acquisition Specialist'],
  'Manufacturing & Production': ['Production Operator','Machine Operator','Production Supervisor','Quality Inspector','Assembly Technician'],
  'Cleaning & Facilities': ['Cleaner','Cleaning Supervisor','Facilities Coordinator','Janitor','Laundry Attendant'],
  'Design & Media': ['Graphic Designer','Video Editor','Photographer','Content Writer','Motion Designer'],
  'Oil, Gas & Energy': ['HSE Officer','Safety Officer','Field Technician','Process Operator','Instrument Technician','Petroleum Engineer'],
  'Travel & Aviation': ['Travel Consultant','Ticketing Agent','Cabin Crew','Ground Staff','Tour Guide'],
  Other: [],
};
export const categories = Object.keys(categoryTitles);

export function countryFromLocation(location) {
  const parts = location.trim().split(/\s*,\s*/);
  const last = parts.at(-1).toLowerCase();
  const country = countries.find(name => name.toLowerCase() === last);
  if (country) return country;
  if (/^(?:u\.?a\.?e\.?|dubai|abu dhabi|sharjah|ajman|ras al khaimah|fujairah|umm al quwain)$/.test(last)) return 'United Arab Emirates';
  if (/^(?:ksa|riyadh|jeddah|dammam)$/.test(last)) return 'Saudi Arabia';
  if (last === 'doha') return 'Qatar';
  if (last === 'muscat') return 'Oman';
  if (last === 'manama') return 'Bahrain';
  if (last === 'kuwait city') return 'Kuwait';
  if (/^(?:kerala|kannur|thalassery|taliparamba|mattannur|payyambalam|kochi|ernakulam|kozhikode|calicut|kasaragod|thrissur|kollam|alappuzha|wayanad|palakkad|malappuram|kottayam|pathanamthitta|idukki|thiruvananthapuram|trivandrum)$/.test(last)) return 'India';
  return '';
}

const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits:2 });
export function formatSalaryRange({currency,min,max,period}) {
  return `${currency} ${amountFormat.format(min)} – ${amountFormat.format(max)} / ${period}`;
}

export function parseSalaryRange(salary) {
  const match = /^(?<currency>[A-Z]{3}|₹)\s*(?<min>[\d,.]+)\s*[-–—]\s*(?:\k<currency>\s*)?(?<max>[\d,.]+)(?:\s*(?:\/|per)\s*(?<period>month|year|hour|day|week))?$/i.exec(salary?.trim());
  if (!match) return null;
  const { currency, min, max, period } = match.groups;
  const range = {
    currency: currency === '₹' ? 'INR' : currency.toUpperCase(),
    min: Number(min.replaceAll(',','')),
    max: Number(max.replaceAll(',','')),
    period: period?.toLowerCase() ?? 'month',
  };
  return currencies.includes(range.currency) && range.min > 0 && range.max > range.min && Number.isFinite(range.max) ? range : null;
}
