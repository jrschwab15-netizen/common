const en = {
  fiscal:"Town finances",noFiscal:"No reviewed fiscal figures yet.",median:"Peer median",
  "residential":"Residential tax per $1,000","commercial":"Commercial tax per $1,000","industrial":"Industrial tax per $1,000","personal":"Personal property tax per $1,000","single_family_bill":"Average single-family bill","levy":"Tax levy","levy_limit":"Levy limit","free_cash":"Free cash","stabilization":"Stabilization balance","debt":"Outstanding debt","bond_rating":"Bond rating","operating_budget":"Operating budget","general_government":"General government","education":"Education","public_works":"Public works","human_services":"Human services","culture":"Culture and recreation","fixed_costs":"Fixed costs","assessments":"Intergovernmental assessments","other_spending":"Other spending","debt_service":"Debt service","expenditures":"General fund expenditures",
  coverage:"Data coverage",meetings:"meetings in the past year",bodies:"Boards",delay:"Median days to minutes",year:"Fiscal year",lastRun:"Last successful run",noArchive:"We don’t have this town’s meeting records yet.",
  bot:"How CommonBot works", botRules:"CommonBot checks public town websites for agendas, minutes, budgets and other public records. It follows robots.txt and makes at most one request per second to each host.",
  botPrivacy:"CommonBot does not sign in, solve CAPTCHAs or bypass paywalls. Common keeps a private copy of each response with its retrieval date and SHA-256 checksum.",
  botContact:"Contact Common about a website or correction", sources:"Town sources", approve:"Approve", reject:"Reject",
  reason:"Reason for this decision", none:"No sources waiting for review.", notChecked:"Link not checked", checked:"Home page reached",
  review:"Check the official website, town, record type and access rules before approving each link. Approval queues this link for collection. We check the queue twice an hour. Only records that pass verification can activate meeting features.",
  official_site:"Official website", meeting_portal:"Meeting portal", agendas:"Agendas", minutes:"Minutes", video:"Video", budget:"Budget",
  warrant_or_docket:"Warrant or docket", annual_report:"Annual report", records_portal:"Records portal", bylaws_or_code:"Bylaws or code",
  select_board:"Select board",city_council:"City council",town_meeting:"Town meeting",planning_board:"Planning board",
  school_committee:"School committee",finance_committee:"Finance committee",zba:"Zoning board of appeals",other:"Other",

  noRecaps:"Meeting recaps are not available here yet.",
  town:"Town", threads:"Threads", report:"Report", numbers:"Numbers", you:"You",
  choose:"Choose a town", last:"Last meeting", emptyRecap:"No meeting recap has been published yet.",
  emptyThreads:"No public threads yet.", future:"Civic tracking has not started here yet.",
  index:"Common Index", streets:"Streets", follow:"Follow-through", unrated:"Not yet rated",
  method:"The Common Index combines Streets and Follow-through. Only Streets is available today.",
  near:"Near your street", alerts:"Email me civic updates", error:"Unable to save. Please try again.",
  settings:"Civic settings", all:"All towns", inherit:"Use default", on:"On", off:"Off",
  civic_enabled:"Civic tracking", recaps_enabled:"Recaps", polls_enabled:"Polls",
  year_enabled:"Year in review", plus_enabled:"Common Plus", pro_enabled:"Common Pro", saved:"Saved", loading:"Loading…",
  nav:"Main navigation", townLink:"Change town", more:"View numbers", unavailable:"Settings unavailable."
};
export const t = (key: keyof typeof en) => en[key];

const translations:Record<string,string>={};
export const msg=(english:string)=>translations[english]??english;
