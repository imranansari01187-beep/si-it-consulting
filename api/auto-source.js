// Vercel Serverless Function: 1-Click AI Auto-Sourcing Engine (v2 — High-Yield 15-20+ Engine)
// Multi-Wave Parallel Search (Serper + Tavily + Exa.ai + Firecrawl)
// + Auto-Relaxation Loop (Targets 15-20+ Eligible Profiles per JD)
// + Zero-Latency Role/Skill Synonym Expander + Recruiter-Noise Pre-Filter
// + Strict Country Geo-Gate + 3-Tier AI Ranking (GEMINI_MODEL #1 -> Full Flash -> Pro -> Flash-Lite -> Groq Backup)

const MIN_TARGET_CANDIDATES = 15;
const MAX_RETURN_CANDIDATES = 20;
const TARGET_RAW_POOL = 32;

const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio',
  OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  DC: 'Washington DC'
};

const STATE_NAME_TO_CODE = Object.fromEntries(
  Object.entries(US_STATES).map(([code, name]) => [name.toLowerCase(), code])
);

// Domain-specific role synonym dictionary (0ms latency expansion for US IT, Dubai BIM/EPC, India Tech)
const ROLE_SYNONYMS = [
  { match: /\b(full\s*stack|mern|mean)\b/i, alts: ['Full Stack Developer', 'Software Engineer', 'Web Application Developer'] },
  { match: /\b(front\s*end|react|angular|vue|ui\s*developer)\b/i, alts: ['Frontend Engineer', 'UI Developer', 'React Developer'] },
  { match: /\b(back\s*end|java|spring|node\.?js|golang|\.net|dotnet)\b/i, alts: ['Backend Engineer', 'Software Developer', 'Application Developer'] },
  { match: /\b(devops|sre|site reliability|platform engineer)\b/i, alts: ['DevOps Engineer', 'Cloud Infrastructure Engineer', 'Site Reliability Engineer'] },
  { match: /\b(cloud\s*architect|aws|azure|gcp)\b/i, alts: ['Cloud Engineer', 'Solutions Architect', 'Cloud Architect'] },
  { match: /\b(data\s*engineer|etl|snowflake|databricks|bigquery|spark)\b/i, alts: ['Data Engineer', 'Big Data Engineer', 'Analytics Engineer'] },
  { match: /\b(data\s*scientist|machine\s*learning|ml\s*engineer|ai\s*engineer)\b/i, alts: ['Machine Learning Engineer', 'Data Scientist', 'AI Engineer'] },
  { match: /\b(qa|quality\s*assurance|sdet|automation\s*test)\b/i, alts: ['QA Automation Engineer', 'SDET', 'Test Engineer'] },
  { match: /\b(cyber|security|soc|iam|sailpoint|infosec)\b/i, alts: ['Cybersecurity Engineer', 'Information Security Analyst', 'Security Architect'] },
  { match: /\b(sap|s\/4hana|abap|fico|mm|sd|basis)\b/i, alts: ['SAP Consultant', 'SAP Functional Consultant', 'SAP Technical Consultant'] },
  { match: /\b(salesforce|sfdc|apex|lightning)\b/i, alts: ['Salesforce Developer', 'Salesforce Architect', 'Salesforce Consultant'] },
  { match: /\b(workday|servicenow|oracle|peoplesoft|dynamics)\b/i, alts: ['ERP Consultant', 'Systems Analyst', 'Technical Consultant'] },
  { match: /\b(bim|revit|navisworks|autocad|tekla)\b/i, alts: ['BIM Engineer', 'BIM Coordinator', 'Revit Modeler', 'BIM Specialist'] },
  { match: /\b(mep|hvac|electrical|plumbing|firefighting)\b/i, alts: ['MEP Engineer', 'HVAC Engineer', 'MEP Coordinator', 'Building Services Engineer'] },
  { match: /\b(structural|civil|staad|etabs|epc|qa\/qc|planning|primavera)\b/i, alts: ['Structural Engineer', 'Civil Engineer', 'Project Engineer', 'Planning Engineer'] },
  { match: /\b(business\s*analyst|product\s*owner|scrum|project\s*manager|pmo)\b/i, alts: ['Business Analyst', 'IT Project Manager', 'Scrum Master', 'Product Manager'] },
  { match: /\b(network|cisco|firewall|palo\s*alto|system\s*admin|linux)\b/i, alts: ['Network Engineer', 'Systems Engineer', 'Infrastructure Engineer'] },
  { match: /\b(embedded|firmware|vlsi|fpga|rtos)\b/i, alts: ['Embedded Software Engineer', 'Firmware Engineer', 'Hardware Engineer'] },
  { match: /\b(mobile|ios|android|flutter|react\s*native|swift|kotlin)\b/i, alts: ['Mobile App Developer', 'iOS Developer', 'Android Engineer'] }
];

// Warm-instance caches to avoid repeated discovery or hitting dead 404 models
let cachedModelList = null;
let cachedWorkingModel = null;
const deadModels = new Set();

const cleanEnv = v => String(v || '').trim().replace(/^["']|["']$/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(900, timeoutMs));
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function splitRoleTitle(roleTitle) {
  const raw = String(roleTitle || 'Specialist').replace(/["']/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = raw.split(/(?:\s+-\s*|\s*-\s+|\s*[–—|:]\s*|\s*\()/);
  const coreTitle = (parts[0] || raw).replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  const specialty = parts.slice(1).join(' ').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  return { coreTitle: coreTitle || raw, specialty };
}

function stripSeniority(title) {
  return String(title || '')
    .replace(/\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|chief|head|associate|assistant|mid-?level|entry-?level|level\s*[1-5]|[ivx]+)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanKeyword(term) {
  return String(term || '')
    .replace(/["'()]/g, '')
    .replace(/\b(processes|process|operations|activities|services|solutions|experience|skills|knowledge|strong|good|years?|yrs?|hands-?on|working|understanding|ability|must|have|preferred|plus|required|mandate|role)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSkillList(roleTitle, jdText, extraKeywords) {
  const { coreTitle, specialty } = splitRoleTitle(roleTitle);
  const coreLower = coreTitle.toLowerCase();

  let terms = String(extraKeywords || '').split(/[,;|/\n]+/).map(s => s.trim()).filter(Boolean);

  if (jdText) {
    const labelled = String(jdText).match(/(?:core skills|must-have skills|required skills|key skills|tech stack|technologies|skills|tools)\s*[:\-]\s*([^\n]+)/gi) || [];
    for (const line of labelled) {
      const val = line.replace(/^[^:\-]+[:\-]\s*/, '');
      terms.push(...val.split(/[,;|/]+/).map(s => s.trim()).filter(Boolean));
    }
    // Extract well-known tech/engineering acronyms & capitalized tools directly from JD text if still sparse
    const techRegex = /\b(AWS|Azure|GCP|Kubernetes|Docker|Terraform|Jenkins|Python|Java|Spring Boot|React|Angular|Node\.?js|TypeScript|JavaScript|Golang|Rust|C#|\.NET|SQL|PostgreSQL|MongoDB|Snowflake|Databricks|BigQuery|Spark|Kafka|Airflow|Power BI|Tableau|SAP|S\/4HANA|ABAP|FICO|Salesforce|ServiceNow|Workday|Revit|AutoCAD|Navisworks|BIM 360|Civil 3D|STAAD|ETABS|Tekla|Primavera|P6|HVAC|MEP|PLC|SCADA|Cisco|Palo Alto|CrowdStrike|SailPoint|Okta|Selenium|Playwright|Cypress|GraphQL|Next\.?js|Microservices|PyTorch|TensorFlow|LLM|GenAI|LangChain|Oracle|Linux|Ansible|CI\/CD|Swift|Kotlin|Flutter)\b/gi;
    const foundTech = String(jdText).match(techRegex) || [];
    terms.push(...foundTech);
  }

  if (specialty) {
    terms.unshift(...specialty.split(/[,/|]+/).map(s => s.trim()).filter(Boolean));
  }

  const uniqueSkills = [];
  const seen = new Set();
  for (const raw of terms) {
    const cleaned = cleanKeyword(raw);
    const low = cleaned.toLowerCase();
    if (cleaned.length < 2 || cleaned.length > 28) continue;
    if (seen.has(low)) continue;
    seen.add(low);
    uniqueSkills.push(cleaned);
    if (uniqueSkills.length >= 8) break;
  }

  // Separate skills not already inside coreTitle for tighter queries
  const distinctFromTitle = uniqueSkills.filter(s => !coreLower.includes(s.toLowerCase()));
  return { allSkills: uniqueSkills, querySkills: distinctFromTitle.length ? distinctFromTitle : uniqueSkills };
}

function getTitleSynonyms(roleTitle, allSkills) {
  const { coreTitle } = splitRoleTitle(roleTitle);
  const baseTitle = stripSeniority(coreTitle) || coreTitle;
  const hay = `${roleTitle || ''} ${(allSkills || []).join(' ')}`;
  const alts = new Set([coreTitle]);

  if (baseTitle && baseTitle.toLowerCase() !== coreTitle.toLowerCase()) {
    alts.add(baseTitle);
  }

  for (const group of ROLE_SYNONYMS) {
    if (group.match.test(hay)) {
      for (const a of group.alts) {
        alts.add(a);
        if (alts.size >= 4) break;
      }
    }
    if (alts.size >= 4) break;
  }

  // Fallback short title (first 2-3 words without seniority)
  const words = baseTitle.split(/\s+/).filter(Boolean);
  if (words.length > 2) alts.add(words.slice(0, 2).join(' '));

  return [...alts].slice(0, 4);
}

function getGeoConfig(market, location) {
  const m = String(market || '').toLowerCase();
  const loc = String(location || '').trim();
  const locLower = loc.toLowerCase();
  const isRemote = /\bremote\b/i.test(loc);

  const locClean = loc
    .replace(/["'()]/g, ' ')
    .replace(/\b(on-?site|remote|hybrid|contract|full-?time|relocation|only|local|locals|days?|week|w2|c2c|1099|c2h)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const rawParts = locClean.split(/[,/|-]+/).map(s => s.trim()).filter(s => s.length >= 2);
  const stateNames = [];
  const stateCodes = [];
  const cityTokens = [];

  for (const part of rawParts) {
    const up = part.toUpperCase();
    const low = part.toLowerCase();
    if (US_STATES[up]) {
      stateNames.push(US_STATES[up]);
      stateCodes.push(up);
    } else if (STATE_NAME_TO_CODE[low]) {
      stateNames.push(US_STATES[STATE_NAME_TO_CODE[low]]);
      stateCodes.push(STATE_NAME_TO_CODE[low]);
    } else if (!/^(usa|us|united states|india|uae|united arab emirates)$/i.test(part)) {
      cityTokens.push(part);
    }
  }

  let marketKey = 'USA';
  if (m.includes('india') || /\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|noida|gurugram|gurgaon|kolkata|kochi|ahmedabad|kerala|jharkhand|jaipur|indore|coimbatore)\b/i.test(locLower)) {
    marketKey = 'India';
  } else if (m.includes('dubai') || m.includes('uae') || /\b(dubai|abu dhabi|sharjah|ajman|uae|united arab emirates)\b/i.test(locLower)) {
    marketKey = 'Dubai';
  }

  if (marketKey === 'India') {
    return {
      marketKey,
      marketLabel: 'India',
      gl: 'in',
      isRemote,
      locClean,
      cityTokens,
      stateTokens: stateNames,
      stateCodes,
      xraySitePrimary: 'site:in.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in "India"',
      domains: ['in.linkedin.com', 'linkedin.com'],
      countryQueryHint: 'India',
      majorHubs: '("Bengaluru" OR "Hyderabad" OR "Pune" OR "Mumbai" OR "Delhi" OR "Chennai" OR "Noida")'
    };
  }

  if (marketKey === 'Dubai') {
    return {
      marketKey,
      marketLabel: 'Dubai / UAE',
      gl: 'ae',
      isRemote,
      locClean,
      cityTokens,
      stateTokens: stateNames,
      stateCodes,
      xraySitePrimary: 'site:ae.linkedin.com/in',
      xraySiteFallback: 'site:linkedin.com/in ("Dubai" OR "UAE" OR "Abu Dhabi")',
      domains: ['ae.linkedin.com', 'linkedin.com'],
      countryQueryHint: 'Dubai UAE',
      majorHubs: '("Dubai" OR "Abu Dhabi" OR "Sharjah" OR "United Arab Emirates")'
    };
  }

  return {
    marketKey: 'USA',
    marketLabel: 'United States (USA)',
    gl: 'us',
    isRemote,
    locClean,
    cityTokens,
    stateTokens: stateNames,
    stateCodes,
    xraySitePrimary: 'site:linkedin.com/in -site:in.linkedin.com -site:ae.linkedin.com -site:uk.linkedin.com -site:ca.linkedin.com -site:au.linkedin.com',
    xraySiteFallback: 'site:linkedin.com/in "United States" -site:in.linkedin.com -site:ae.linkedin.com',
    domains: ['www.linkedin.com', 'linkedin.com'],
    countryQueryHint: 'United States',
    majorHubs: '"United States"'
  };
}

function isRecruiterNoise(title, snippet, roleTitle) {
  // Never filter out recruiters if the JD itself is for HR / Recruiting / Talent Acquisition
  if (/\b(recruiter|recruiting|talent\s*acquisition|staffing|hr\b|human\s*resources|sourcer)\b/i.test(String(roleTitle || ''))) {
    return false;
  }
  const t = String(title || '').toLowerCase();
  const s = String(snippet || '').toLowerCase();
  const noiseInTitle = /\b(technical recruiter|it recruiter|talent acquisition|staffing specialist|recruitment consultant|headhunter|sourcing specialist|hiring manager|account executive at.*staffing|bench sales)\b/i;
  if (noiseInTitle.test(t)) return true;
  if (/\b(we are hiring|send your resume|dm me your resume|bench sales recruiter)\b/i.test(s)) return true;
  return false;
}

function passesHardGeoFilter(url, title, snippet, geo) {
  // Must be a clean individual LinkedIn profile URL (not directory/jobs/company/posts)
  if (!/linkedin\.com\/in\/[a-zA-Z0-9%._-]{2,}/i.test(url)) return false;
  if (/linkedin\.com\/in\/(dir|pub)\b/i.test(url)) return false;

  const sub = url.match(/^https?:\/\/([a-z]{2})\.linkedin\.com\//i);
  const subCode = sub ? sub[1].toLowerCase() : '';

  if (geo.marketKey === 'USA' && subCode && subCode !== 'us') return false;
  if (geo.marketKey === 'India' && subCode && subCode !== 'in') return false;
  if (geo.marketKey === 'Dubai' && subCode && subCode !== 'ae') return false;

  const hay = `${title || ''} ${snippet || ''}`.toLowerCase();
  const targetTokens = [...geo.cityTokens, ...geo.stateTokens].map(t => t.toLowerCase()).filter(Boolean);
  const hitsTargetToken = targetTokens.some(t => hay.includes(t));

  if (geo.marketKey === 'USA') {
    const foreignUS = /\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|noida|gurugram|gurgaon|kolkata|new delhi|ahmedabad|dubai|abu dhabi|sharjah|united arab emirates|uae|pakistan|lahore|karachi|islamabad|philippines|manila|united kingdom|london, england|manchester, england|nigeria|lagos|toronto, ontario|vancouver, british columbia|sydney, new south wales|melbourne, victoria|germany|berlin|france|paris|singapore)\b/i;
    if (foreignUS.test(hay) && !hitsTargetToken && !/\bunited states\b/i.test(hay)) {
      return false;
    }
  } else if (geo.marketKey === 'Dubai') {
    const hasUAE = subCode === 'ae' || /\b(dubai|abu dhabi|sharjah|ajman|uae|united arab emirates|emirates|ras al khaimah|fujairah|al ain)\b/i.test(hay);
    if (!hasUAE && !hitsTargetToken) return false;
  } else if (geo.marketKey === 'India') {
    const hasIndia = subCode === 'in' || /\b(india|bengaluru|bangalore|hyderabad|mumbai|pune|chennai|delhi|ncr|noida|gurugram|gurgaon|kolkata|ahmedabad|kochi|thiruvananthapuram|jaipur|chandigarh|indore|coimbatore|nagpur|surat|vadodara|mysore|lucknow|bhubaneswar)\b/i.test(hay);
    if (!hasIndia && !hitsTargetToken) return false;
  }

  return true;
}

// Multi-Wave Query Builder (Wave 1: Exact, Wave 2: Synonyms + State/Metro, Wave 3: Skill-First Country-Wide)
function buildMultiWaveQueries(roleTitle, jdText, extraKeywords, geo) {
  const { coreTitle } = splitRoleTitle(roleTitle);
  const { allSkills, querySkills } = extractSkillList(roleTitle, jdText, extraKeywords);
  const titleAlts = getTitleSynonyms(roleTitle, allSkills);
  const isHiringRecruiter = /\b(recruiter|talent\s*acquisition|hr\b|human\s*resources|staffing)\b/i.test(String(roleTitle || ''));
  const negXray = isHiringRecruiter ? '' : '-"recruiter" -"talent acquisition" -"bench sales"';

  const city = geo.cityTokens[0] || '';
  const stateName = geo.stateTokens[0] || '';
  const stateCode = geo.stateCodes[0] || '';

  // Location expressions from tightest -> broadest
  let xrayLocExact = geo.majorHubs;
  if (city && stateName) {
    xrayLocExact = stateCode ? `"${city}" ("${stateName}" OR "${stateCode}")` : `"${city}" "${stateName}"`;
  } else if (city) {
    xrayLocExact = `"${city}"`;
  } else if (stateName) {
    xrayLocExact = stateCode ? `("${stateName}" OR "${stateCode}")` : `"${stateName}"`;
  }

  const xrayLocState = stateName
    ? (stateCode ? `("${stateName}" OR "${stateCode}")` : `"${stateName}"`)
    : (city ? `("${city}" OR ${geo.majorHubs})` : geo.majorHubs);

  const xrayLocCountry = geo.majorHubs;

  const top2Skills = querySkills.slice(0, 2);
  const top4Skills = querySkills.slice(0, 4);
  const skillOr2 = top2Skills.length ? `(${top2Skills.map(s => `"${s}"`).join(' OR ')})` : '';
  const skillOr4 = top4Skills.length ? `(${top4Skills.map(s => `"${s}"`).join(' OR ')})` : '';
  const titleOrGroup = titleAlts.length > 1
    ? `(${titleAlts.slice(0, 3).map(t => `"${t}"`).join(' OR ')})`
    : `"${coreTitle}"`;
  const shortTitle = stripSeniority(coreTitle) || coreTitle;

  // X-Ray Waves (for Serper & Firecrawl)
  const xrayWaves = [
    // Wave 1: Laser Exact (City + Exact Title + Core Skills)
    {
      wave: 'W1-Exact',
      q: `${geo.xraySitePrimary} "${coreTitle}" ${skillOr2} ${xrayLocExact} ${negXray}`.replace(/\s+/g, ' ').trim(),
      page: 1
    },
    // Wave 2: AI Title Synonyms + State/Metro + Broader Skills
    {
      wave: 'W2-Synonyms',
      q: `${geo.xraySitePrimary} ${titleOrGroup} ${skillOr4} ${xrayLocState} ${negXray}`.replace(/\s+/g, ' ').trim(),
      page: 1
    },
    // Wave 3: Skill-First + Short Title + Country-Wide (Relocatable / Remote Pool)
    {
      wave: 'W3-Country',
      q: `${geo.xraySiteFallback} "${shortTitle}" ${skillOr4} ${xrayLocCountry} ${negXray}`.replace(/\s+/g, ' ').trim(),
      page: 1
    },
    // Wave 4 (Fallback / Auto-Relaxation): Page 2 of Synonym Wave
    {
      wave: 'W4-Page2',
      q: `${geo.xraySitePrimary} ${titleOrGroup} ${skillOr4} ${xrayLocState} ${negXray}`.replace(/\s+/g, ' ').trim(),
      page: 2
    },
    // Wave 5 (Deep Fallback): Pure Skill + Title Synonyms Country-Wide Page 2
    {
      wave: 'W5-Deep',
      q: `${geo.xraySiteFallback} ${titleOrGroup} ${skillOr2} ${negXray}`.replace(/\s+/g, ' ').trim(),
      page: 2
    }
  ];

  // Semantic Waves (for Tavily & Exa.ai)
  const primaryLoc = [city, stateName || geo.cityTokens[1]].filter(Boolean).join(' ') || geo.countryQueryHint;
  const broadLoc = stateName || city || geo.countryQueryHint;
  const skillStrTop = top4Skills.join(' ');
  const altTitlesText = titleAlts.slice(0, 3).join(' OR ');

  const semanticWaves = [
    {
      wave: 'S1-Exact',
      q: `${coreTitle} ${top2Skills.join(' ')} ${primaryLoc} ${geo.countryQueryHint} LinkedIn`.replace(/\s+/g, ' ').trim()
    },
    {
      wave: 'S2-Synonyms',
      q: `${altTitlesText} ${skillStrTop} ${broadLoc} ${geo.countryQueryHint} LinkedIn profile`.replace(/\s+/g, ' ').trim()
    },
    {
      wave: 'S3-Country',
      q: `${shortTitle} ${skillStrTop} ${geo.countryQueryHint} LinkedIn profile`.replace(/\s+/g, ' ').trim()
    }
  ];

  return { xrayWaves, semanticWaves, allSkills, titleAlts };
}

// --- 4 SEARCH API ADAPTERS (HIGH-YIELD LIMITS) ---

async function readShortError(resp) {
  try {
    const txt = await resp.text();
    const parsed = JSON.parse(txt);
    const msg = parsed.message || parsed.error?.message || parsed.detail || '';
    return msg ? `HTTP ${resp.status}: ${String(msg).slice(0, 55)}` : `HTTP ${resp.status}`;
  } catch {
    return `HTTP ${resp.status}`;
  }
}

async function searchSerper(queryObj, key, geo, timeoutMs = 3400) {
  const payload = { q: queryObj.q, num: 20, gl: geo.gl };
  if (queryObj.page && queryObj.page > 1) payload.page = queryObj.page;

  const resp = await fetchWithTimeout(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    },
    timeoutMs
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.organic || []).map(x => ({ title: x.title, url: x.link, snippet: x.snippet }));
}

async function searchTavily(queryObj, key, geo, timeoutMs = 3600) {
  const resp = await fetchWithTimeout(
    'https://api.tavily.com/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({
        api_key: key,
        query: queryObj.q,
        topic: 'general',
        search_depth: 'basic',
        max_results: 20,
        include_domains: geo.domains
      })
    },
    timeoutMs
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.results || []).map(x => ({ title: x.title, url: x.url, snippet: x.content }));
}

async function searchExa(queryObj, key, geo, timeoutMs = 3800) {
  const resp = await fetchWithTimeout(
    'https://api.exa.ai/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({
        query: `LinkedIn profile: ${queryObj.q}`,
        type: 'auto',
        numResults: 20,
        includeDomains: geo.domains,
        contents: { text: { maxCharacters: 260 } }
      })
    },
    timeoutMs
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.results || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.text || (Array.isArray(x.highlights) ? x.highlights.join(' ') : '')
  }));
}

async function searchFirecrawl(queryObj, key, geo, timeoutMs = 4200) {
  const resp = await fetchWithTimeout(
    'https://api.firecrawl.dev/v1/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` },
      body: JSON.stringify({ query: queryObj.q, limit: 20, country: geo.gl })
    },
    timeoutMs
  );
  if (!resp.ok) throw new Error(await readShortError(resp));
  const data = await resp.json();
  return (data.data || []).map(x => ({
    title: x.title,
    url: x.url,
    snippet: x.description || x.markdown || ''
  }));
}

// --- GEMINI AUTO-DISCOVERY + 503-PROOF RANKER ---

async function discoverGeminiModels(apiKey) {
  if (Array.isArray(cachedModelList) && cachedModelList.length) {
    return cachedModelList.filter(m => !deadModels.has(m));
  }
  try {
    const resp = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET' },
      2200
    );
    if (!resp.ok) return [];
    const data = await resp.json();
    const list = (data.models || [])
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(name =>
        /^gemini-/i.test(name) &&
        !deadModels.has(name) &&
        !/(image|audio|tts|live|vision|embedding|aqa|robotics|computer|learnlm|deep-research|nano|veo|imagen)/i.test(name)
      );

    // Prioritize: Latest Full Flash (tier 30) -> Latest Pro (tier 20) -> Flash-Lite backup (tier 10)
    const scoreModel = name => {
      const verMatch = name.match(/gemini-(\d+(?:\.\d+)?)/i);
      const ver = verMatch ? parseFloat(verMatch[1]) : 2.0;
      let tier = 0;
      if (/flash-lite/i.test(name)) tier = 10;
      else if (/flash/i.test(name)) tier = 30;
      else if (/pro/i.test(name)) tier = 20;
      const previewPenalty = /(preview|exp)/i.test(name) ? -0.25 : 0.2;
      const latestBonus = /latest/i.test(name) ? 0.4 : 0;
      return tier + ver + previewPenalty + latestBonus;
    };

    const sorted = [...new Set(list)].sort((a, b) => scoreModel(b) - scoreModel(a)).slice(0, 8);
    if (sorted.length) cachedModelList = sorted;
    return sorted;
  } catch {
    return [];
  }
}

async function callGemini(model, apiKey, prompt, timeoutMs = 7500) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json'
        }
      })
    },
    timeoutMs
  );
}

async function callGroq(apiKey, prompt, timeoutMs = 6000) {
  return await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.1,
        max_tokens: 3800,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }]
      })
    },
    timeoutMs
  );
}

function extractGeminiText(aiData) {
  const parts = aiData?.candidates?.[0]?.content?.parts || [];
  const nonThought = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('\n').trim();
  return nonThought || parts.map(p => p.text || '').join('\n').trim();
}

function safeParseJson(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('Malformed JSON');
  }
}

function getTierFromScore(score) {
  const n = Number(score) || 70;
  if (n >= 85) return 'Tier A — Direct Hit';
  if (n >= 72) return 'Tier B — Strong Fit';
  return 'Tier C — Relocatable / Backup';
}

function buildOutreach(name, currentTitle, currentCompany, hook, roleTitle, location, recruiterName) {
  const first = String(name || 'there').trim().split(/\s+/)[0];
  const opener = hook
    ? hook.trim()
    : `I came across your profile as ${currentTitle || 'a specialist'}${currentCompany && currentCompany !== 'See LinkedIn Profile' ? ' at ' + currentCompany : ''}.`;
  return `Hi ${first},\n\n${opener} We have an urgent ${roleTitle || 'specialist'} opening (${location || 'target market'}) that matches your background.\n\nOpen to a quick 10-min call this week?\n\nBest,\n${recruiterName || 'SI IT Talent Desk'} | SI IT Consulting & Staffing`;
}

function normalizeUrlKey(url) {
  const m = String(url || '').match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : String(url || '').toLowerCase().replace(/\/+$/, '');
}

function normalizeAiCandidates(list, roleTitle, location, recruiterName) {
  const seen = new Set();
  const out = [];
  const sorted = [...list]
    .filter(c => c && c.linkedinUrl && /linkedin\.com\/in\//i.test(c.linkedinUrl))
    .sort((a, b) => (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0));

  for (const c of sorted) {
    const key = normalizeUrlKey(c.linkedinUrl);
    if (seen.has(key)) continue;
    seen.add(key);

    const score = Math.max(55, Math.min(99, Number(c.matchScore) || 75));
    const tier = c.tier || getTierFromScore(score);
    const reasons = Array.isArray(c.matchReasons) ? c.matchReasons.filter(Boolean) : [];
    if (!reasons.some(r => /tier\s*[abc]/i.test(r))) {
      reasons.unshift(`[${tier}]`);
    }

    out.push({
      rank: out.length + 1,
      name: c.name || `Candidate ${out.length + 1}`,
      currentTitle: c.currentTitle || roleTitle || 'Specialist',
      currentCompany: c.currentCompany || 'See LinkedIn Profile',
      location: c.location || location || 'Verify Location',
      linkedinUrl: c.linkedinUrl,
      matchScore: score,
      tier,
      skillsMatched: Array.isArray(c.skillsMatched) ? c.skillsMatched.slice(0, 6) : [],
      matchReasons: reasons.slice(0, 3),
      personalizedOutreach: buildOutreach(
        c.name, c.currentTitle, c.currentCompany, c.outreachHook, roleTitle, location, recruiterName
      )
    });
    if (out.length >= MAX_RETURN_CANDIDATES) break;
  }
  return out;
}

// Smart JD-Aware Local Scorer (used for fallback & guaranteeing 15+ profiles when AI over-prunes)
function scoreAndParseLocally(item, roleTitle, location, recruiterName, geo, allSkills, titleAlts) {
  const rawTitle = String(item.title || '').replace(/\s*\|\s*LinkedIn.*$/i, '').replace(/\s*-\s*LinkedIn.*$/i, '').trim();
  const parts = rawTitle.split(/\s+[-–—|]\s+/);
  const name = (parts[0] || 'LinkedIn Candidate').trim();
  const currentTitle = (parts[1] || roleTitle || 'Relevant Professional').trim();
  const currentCompany = (parts[2] || 'See LinkedIn Profile').trim();
  const snippet = String(item.snippet || '').trim();
  const hay = `${rawTitle} ${snippet}`.toLowerCase();

  // Compute genuine JD skill overlap
  const matchedSkills = [];
  for (const sk of allSkills || []) {
    if (sk.length >= 2 && hay.includes(sk.toLowerCase())) {
      matchedSkills.push(sk);
    }
  }

  // Title relevance boost
  let titleScore = 0;
  for (const alt of titleAlts || []) {
    if (alt && hay.includes(alt.toLowerCase())) {
      titleScore = 16;
      break;
    }
  }
  if (!titleScore) {
    const coreWords = stripSeniority(splitRoleTitle(roleTitle).coreTitle).toLowerCase().split(/\s+/).filter(w => w.length >= 3);
    const hitWords = coreWords.filter(w => hay.includes(w));
    titleScore = coreWords.length ? Math.round((hitWords.length / coreWords.length) * 14) : 6;
  }

  // Location precision boost
  let geoScore = 6;
  let geoNote = `Verified in ${geo.marketLabel} (Relocatable / Remote)`;
  let detectedLoc = location || geo.marketLabel;
  const hitCity = geo.cityTokens.find(c => hay.includes(c.toLowerCase()));
  const hitState = geo.stateTokens.find(s => hay.includes(s.toLowerCase()));
  if (hitCity) {
    geoScore = 16;
    geoNote = `Local match: ${hitCity}`;
    detectedLoc = hitState ? `${hitCity}, ${hitState}` : hitCity;
  } else if (hitState) {
    geoScore = 12;
    geoNote = `Same state/region: ${hitState}`;
    detectedLoc = hitState;
  } else if (geo.isRemote) {
    geoScore = 13;
    geoNote = `Remote eligible in ${geo.marketLabel}`;
    detectedLoc = geo.marketLabel;
  } else {
    // Try extracting location snippet from LinkedIn "Location: ..." or "City, State"
    const locMatch = snippet.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?,\s*(?:[A-Z]{2}|United States|India|United Arab Emirates|Dubai|Abu Dhabi))\b/);
    if (locMatch) detectedLoc = locMatch[1];
    else detectedLoc = `${geo.marketLabel} (Verify City)`;
  }

  const skillScore = Math.min(24, matchedSkills.length * 7);
  const waveBonus = item.wave === 'W1-Exact' || item.wave === 'S1-Exact' ? 6 : (item.wave === 'W2-Synonyms' || item.wave === 'S2-Synonyms' ? 3 : 0);
  const totalScore = Math.max(60, Math.min(95, 44 + titleScore + geoScore + skillScore + waveBonus));
  const tier = getTierFromScore(totalScore);

  const reasons = [
    `[${tier}] ${geoNote}`,
    matchedSkills.length
      ? `Matched JD skills: ${matchedSkills.slice(0, 4).join(', ')}`
      : (snippet ? snippet.slice(0, 145) : `Matched live LinkedIn profile via ${item.provider}.`)
  ];

  return {
    rank: 0,
    name,
    currentTitle,
    currentCompany,
    location: detectedLoc,
    linkedinUrl: item.link,
    matchScore: totalScore,
    tier,
    skillsMatched: matchedSkills.slice(0, 6),
    matchReasons: reasons,
    personalizedOutreach: buildOutreach(name, currentTitle, currentCompany, '', roleTitle, location, recruiterName)
  };
}

// --- MAIN HANDLER ---

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const startedAt = Date.now();
  // Safe 23s budget within maxDuration: 30 (parallel execution keeps normal runs at ~5-8s)
  const TOTAL_BUDGET_MS = 23000;
  const msLeft = () => Math.max(0, TOTAL_BUDGET_MS - (Date.now() - startedAt));

  const providers = [
    { id: 'serper', label: 'Serper', key: cleanEnv(process.env.SERPER_API_KEY), type: 'xray', fn: searchSerper },
    { id: 'tavily', label: 'Tavily', key: cleanEnv(process.env.TAVILY_API_KEY), type: 'semantic', fn: searchTavily },
    { id: 'exa', label: 'Exa.ai', key: cleanEnv(process.env.EXA_API_KEY), type: 'semantic', fn: searchExa },
    { id: 'firecrawl', label: 'Firecrawl', key: cleanEnv(process.env.FIRECRAWL_API_KEY), type: 'xray', fn: searchFirecrawl }
  ].filter(p => p.key);

  if (!providers.length) {
    return res.status(200).json({
      ok: false,
      reason: 'NO_SEARCH_KEYS',
      message: 'No search API keys configured. Add SERPER_API_KEY, TAVILY_API_KEY, EXA_API_KEY, or FIRECRAWL_API_KEY in Vercel Environment Variables.'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { roleTitle, location, market, jdText, extraKeywords, recruiterName } = body;

    if (!roleTitle && !jdText) {
      return res.status(400).json({ ok: false, message: 'Role title or Job Description is required.' });
    }

    const geo = getGeoConfig(market, location);
    const { xrayWaves, semanticWaves, allSkills, titleAlts } = buildMultiWaveQueries(roleTitle, jdText, extraKeywords, geo);

    const usedQueries = [];
    const rawProfiles = [];
    const seenSlugs = new Set();
    const providerErrors = [];
    const providersHitSet = new Set();

    function ingestResults(results, providerLabel, waveName) {
      let added = 0;
      for (const item of results || []) {
        const url = String(item.url || '').split('?')[0].replace(/\/+$/, '');
        const title = String(item.title || '').slice(0, 150);
        const snippet = String(item.snippet || '').slice(0, 260);

        if (!passesHardGeoFilter(url, title, snippet, geo)) continue;
        if (isRecruiterNoise(title, snippet, roleTitle)) continue;

        const slugKey = normalizeUrlKey(url);
        if (seenSlugs.has(slugKey)) continue;
        seenSlugs.add(slugKey);

        rawProfiles.push({ title, link: url, snippet, provider: providerLabel, wave: waveName });
        added++;
      }
      if (added > 0) providersHitSet.add(providerLabel);
      return added;
    }

    async function runParallelTasks(tasks, timeoutMs) {
      const settled = await Promise.allSettled(
        tasks.map(async t => {
          const qLabel = `[${t.provider.label} • ${t.queryObj.wave}${t.queryObj.page > 1 ? ' p' + t.queryObj.page : ''}] ${t.queryObj.q}`;
          usedQueries.push(qLabel);
          const rows = await t.provider.fn(t.queryObj, t.provider.key, geo, timeoutMs);
          return { task: t, rows };
        })
      );

      for (let i = 0; i < settled.length; i++) {
        const s = settled[i];
        const t = tasks[i];
        if (s.status === 'fulfilled') {
          const added = ingestResults(s.value.rows, t.provider.label, t.queryObj.wave);
          if (added === 0) providerErrors.push(`${t.provider.label}(${t.queryObj.wave}): 0 new`);
        } else {
          const err = s.reason || {};
          const msg = err.name === 'AbortError' ? 'timeout' : (err.message || 'failed');
          providerErrors.push(`${t.provider.label}(${t.queryObj.wave}): ${msg}`);
        }
      }
    }

    // =========================================================================
    // PHASE 1: PARALLEL MULTI-WAVE BURST (Wave 1 Exact + Wave 2 Synonyms + Wave 3 Country)
    // Fires 3 queries in parallel on primary provider (and if a 2nd provider exists, mixes it in!)
    // =========================================================================
    const primary = providers[0];
    const primaryWaves = primary.type === 'xray' ? xrayWaves.slice(0, 3) : semanticWaves.slice(0, 3);
    const phase1Tasks = primaryWaves.map(qObj => ({ provider: primary, queryObj: qObj }));

    // If a 2nd provider is configured (e.g., Tavily or Exa alongside Serper), add its top wave in parallel for instant diversity!
    if (providers.length >= 2) {
      const secondary = providers[1];
      const secWave = secondary.type === 'xray' ? xrayWaves[1] : semanticWaves[0];
      if (secWave) phase1Tasks.push({ provider: secondary, queryObj: secWave });
    }

    await runParallelTasks(phase1Tasks, 3800);

    // =========================================================================
    // PHASE 2: AUTO-RELAXATION GUARANTEE LOOP (Runs if raw pool < 24)
    // Automatically pulls Page 2 + remaining configured search APIs in parallel
    // =========================================================================
    if (rawProfiles.length < 24 && Date.now() - startedAt < 7500) {
      const phase2Tasks = [];

      // Add Page 2 waves for Serper/X-ray primary
      if (primary.id === 'serper') {
        phase2Tasks.push({ provider: primary, queryObj: xrayWaves[3] }); // W4-Page2
        if (rawProfiles.length < 16) {
          phase2Tasks.push({ provider: primary, queryObj: xrayWaves[4] }); // W5-Deep
        }
      }

      // Add remaining configured providers (Tavily, Exa, Firecrawl) in parallel
      for (let i = 1; i < providers.length; i++) {
        const p = providers[i];
        const qList = p.type === 'xray' ? [xrayWaves[1], xrayWaves[2]] : [semanticWaves[1], semanticWaves[2]];
        for (const qObj of qList) {
          if (qObj && phase2Tasks.length < 5) {
            phase2Tasks.push({ provider: p, queryObj: qObj });
          }
        }
      }

      if (phase2Tasks.length) {
        await runParallelTasks(phase2Tasks, 4000);
      }
    }

    // =========================================================================
    // PHASE 3: LAST-RESORT BROAD COUNTRY SWEEP (Only if still < 16 profiles)
    // =========================================================================
    if (rawProfiles.length < 16 && Date.now() - startedAt < 11000) {
      const { coreTitle } = splitRoleTitle(roleTitle);
      const broadKeyword = allSkills[0] || stripSeniority(coreTitle) || coreTitle;
      const emergencyTasks = [];
      for (const p of providers.slice(0, 2)) {
        const q = p.type === 'xray'
          ? `${p.id === 'serper' ? geo.xraySiteFallback : geo.xraySitePrimary} "${broadKeyword}" ${geo.majorHubs}`
          : `${broadKeyword} ${stripSeniority(coreTitle)} ${geo.countryQueryHint} LinkedIn`;
        emergencyTasks.push({ provider: p, queryObj: { wave: 'W6-Broad', q, page: 1 } });
      }
      if (emergencyTasks.length) {
        await runParallelTasks(emergencyTasks, 3500);
      }
    }

    const activeProvider = [...providersHitSet].join(' + ') || providers[0].label;

    if (!rawProfiles.length) {
      return res.status(200).json({
        ok: true,
        mode: 'empty',
        model: `Geo-Filtered (${providers.map(p => p.label).join(' -> ')})`,
        queriesUsed: usedQueries,
        totalScanned: 0,
        candidates: [],
        message: `No live LinkedIn profiles passed the ${geo.marketLabel} location filter (${location || geo.marketLabel}). Check spelling or broaden the role title.`
      });
    }

    // Pre-rank locally so the strongest 28 profiles go into the AI evaluator
    const preScored = rawProfiles
      .map(item => ({
        raw: item,
        local: scoreAndParseLocally(item, roleTitle, location, recruiterName, geo, allSkills, titleAlts)
      }))
      .sort((a, b) => b.local.matchScore - a.local.matchScore);

    const batchObjs = preScored.slice(0, TARGET_RAW_POOL);
    const batch = batchObjs.map(x => x.raw);

    const geminiKey = cleanEnv(process.env.GEMINI_API_KEY);
    const groqKey = cleanEnv(process.env.GROQ_API_KEY);
    let rankedCandidates = null;
    let aiApplied = false;
    let rankingMode = 'local';
    let activeModel = `Local Multi-Wave Rank (${activeProvider})`;
    const aiErrors = [];

    const rankPrompt = `You are a Principal Technical Recruiter. Rank these ${batch.length} live LinkedIn profiles for the JD below.

GOAL: Return AT LEAST ${MIN_TARGET_CANDIDATES} and up to ${MAX_RETURN_CANDIDATES} eligible candidates (as many valid profiles as exist in the list, sorted by matchScore desc).

RULES:
1. STRICT COUNTRY GATE: Market="${geo.marketLabel}". DROP ONLY candidates clearly located in a DIFFERENT country than ${geo.marketLabel}.
2. TIERED SCORING (DO NOT drop strong same-country candidates just because they are in a nearby city/state—bucket them by tier instead):
   - "Tier A — Direct Hit" (score 85-98): Exact/very close role + core skills + local city/metro (or remote in ${geo.marketLabel}).
   - "Tier B — Strong Fit" (score 72-84): Strong role/skills match in same state, nearby metro, or relocatable within ${geo.marketLabel}.
   - "Tier C — Relocatable / Backup" (score 60-71): Adjacent title or partial skill match inside ${geo.marketLabel}.
3. DROP staffing agency recruiters (unless the role itself is recruiting/HR) and completely unrelated industries.
4. Keep every field crisp so the JSON stays fast and compact.

ROLE: ${roleTitle || 'N/A'} | LOC: ${location || geo.marketLabel} | MARKET: ${geo.marketLabel}
SKILLS: ${allSkills.join(', ') || 'See JD'}
REQ: ${String(jdText || extraKeywords || '').slice(0, 750)}

PROFILES:
${batch.map((p, i) => `[${i + 1}] ${p.link} | ${p.title} | ${p.snippet}`).join('\n')}

Return STRICT JSON only:
{
  "candidates": [
    {
      "name": "Full Name",
      "currentTitle": "Role",
      "currentCompany": "Company",
      "location": "City, State/Country",
      "linkedinUrl": "exact URL from list",
      "matchScore": 88,
      "tier": "Tier A — Direct Hit",
      "skillsMatched": ["Skill1", "Skill2"],
      "matchReasons": ["concise skill fit", "location/relocation note"],
      "outreachHook": "1 short personalized sentence referencing their exact title/company"
    }
  ]
}`;

    // --- 1. GEMINI MODEL PRIORITY (GEMINI_MODEL -> Latest Full Flash -> Pro -> Flash-Lite Backup) ---
    if (geminiKey && msLeft() > 2500) {
      const envModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//, '');
      const discovered = await discoverGeminiModels(geminiKey);
      const candidatesModels = [
        envModel,
        cachedWorkingModel,
        ...discovered
      ].filter((m, i, a) => m && !deadModels.has(m) && a.indexOf(m) === i);

      const busyModels = [];

      for (const model of candidatesModels.slice(0, 6)) {
        if (msLeft() < 2000) break;
        try {
          const aiResp = await callGemini(model, geminiKey, rankPrompt, Math.min(8000, msLeft()));
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const parsed = safeParseJson(extractGeminiText(aiData));
            if (parsed && Array.isArray(parsed.candidates)) {
              cachedWorkingModel = model;
              aiApplied = true;
              rankingMode = 'gemini';
              activeModel = `${model} (${activeProvider})`;
              rankedCandidates = normalizeAiCandidates(parsed.candidates, roleTitle, location, recruiterName);
              break;
            }
          } else {
            const errTxt = await readShortError(aiResp);
            aiErrors.push(`${model}:${errTxt}`);
            if (aiResp.status === 404) {
              deadModels.add(model);
              if (cachedWorkingModel === model) cachedWorkingModel = null;
            } else if (aiResp.status === 503 || aiResp.status === 429) {
              busyModels.push(model);
            }
          }
        } catch (err) {
          aiErrors.push(`${model}:${err.name === 'AbortError' ? 'timeout' : 'parse'}`);
        }
      }

      // Single fast retry on temporary 503 spike if budget allows
      if (!aiApplied && busyModels.length && msLeft() > 3500) {
        await sleep(500);
        const retryModel = busyModels[0];
        try {
          const aiResp = await callGemini(retryModel, geminiKey, rankPrompt, Math.min(7000, msLeft()));
          if (aiResp.ok) {
            const aiData = await aiResp.json();
            const parsed = safeParseJson(extractGeminiText(aiData));
            if (parsed && Array.isArray(parsed.candidates)) {
              cachedWorkingModel = retryModel;
              aiApplied = true;
              rankingMode = 'gemini';
              activeModel = `${retryModel} (${activeProvider})`;
              rankedCandidates = normalizeAiCandidates(parsed.candidates, roleTitle, location, recruiterName);
            }
          }
        } catch {
          // Proceed to Groq or local fallback
        }
      }
    }

    // --- 2. OPTIONAL GROQ FREE LLM BACKUP ---
    if (!aiApplied && groqKey && msLeft() > 2500) {
      try {
        const gResp = await callGroq(groqKey, rankPrompt, Math.min(6500, msLeft()));
        if (gResp.ok) {
          const gData = await gResp.json();
          const rawText = gData?.choices?.[0]?.message?.content || '';
          const parsed = safeParseJson(rawText);
          if (parsed && Array.isArray(parsed.candidates)) {
            aiApplied = true;
            rankingMode = 'gemini';
            activeModel = `Groq Llama-3.3 (${activeProvider})`;
            rankedCandidates = normalizeAiCandidates(parsed.candidates, roleTitle, location, recruiterName);
          }
        } else {
          aiErrors.push(`Groq:${await readShortError(gResp)}`);
        }
      } catch (err) {
        aiErrors.push(`Groq:${err.name === 'AbortError' ? 'timeout' : 'parse'}`);
      }
    }

    // --- 3. SAFE LOCAL RANKING OR SMART TOP-UP GUARANTEE (MIN 15 PROFILES) ---
    if (!aiApplied) {
      const diag = aiErrors.length ? ` [${aiErrors.slice(0, 2).join(' | ')}]` : '';
      activeModel = `Local Multi-Wave Rank (${activeProvider})${diag}`;
      rankedCandidates = batchObjs.slice(0, MAX_RETURN_CANDIDATES).map((x, idx) => ({
        ...x.local,
        rank: idx + 1
      }));
    } else if (rankedCandidates.length < MIN_TARGET_CANDIDATES && batchObjs.length > rankedCandidates.length) {
      // If AI was overly strict and returned < 15 profiles while valid geo-verified profiles remain, top up to 15-18 cleanly
      const existingKeys = new Set(rankedCandidates.map(c => normalizeUrlKey(c.linkedinUrl)));
      for (const obj of batchObjs) {
        if (rankedCandidates.length >= MIN_TARGET_CANDIDATES) break;
        const key = normalizeUrlKey(obj.raw.link);
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        const fallbackCand = {
          ...obj.local,
          matchScore: Math.min(obj.local.matchScore, 74),
          tier: 'Tier C — Relocatable / Backup',
          rank: rankedCandidates.length + 1
        };
        rankedCandidates.push(fallbackCand);
      }
      // Re-index ranks cleanly
      rankedCandidates = rankedCandidates
        .sort((a, b) => (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0))
        .slice(0, MAX_RETURN_CANDIDATES)
        .map((c, idx) => ({ ...c, rank: idx + 1 }));
    }

    return res.status(200).json({
      ok: true,
      mode: rankingMode,
      model: activeModel,
      searchProvider: activeProvider,
      fallbackLog: [...providerErrors, ...aiErrors],
      queriesUsed: usedQueries,
      totalScanned: rawProfiles.length,
      targetMin: MIN_TARGET_CANDIDATES,
      elapsedMs: Date.now() - startedAt,
      candidates: rankedCandidates || [],
      ...(rankedCandidates && !rankedCandidates.length ? {
        message: `Scanned ${rawProfiles.length} profiles via ${activeProvider}, but none matched the ${geo.marketLabel} gate. Try broadening the role title or location.`
      } : {})
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      reason: 'SERVER_ERROR',
      message: err.name === 'AbortError'
        ? 'Search API took too long. Please click Auto-Source again.'
        : (err.message || 'Auto-sourcing request failed.')
    });
  }
}

module.exports = handler;
module.exports.config = { maxDuration: 30 };
