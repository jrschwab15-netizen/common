const en = {
  noRecaps:"Meeting recaps are not available here yet.",
  town:"Town", threads:"Threads", report:"Report", numbers:"Numbers", you:"You",
  choose:"Choose a town", last:"Last meeting", emptyRecap:"No meeting recap has been published yet.",
  emptyThreads:"No public threads yet.", future:"Civic tracking has not started here yet.",
  index:"Common Index", streets:"Streets", follow:"Follow-through", unrated:"Not yet rated",
  method:"The Common Index combines Streets and Follow-through. Only Streets is available today.",
  near:"Near your street", alerts:"Email me civic updates", error:"Unable to save. Please try again.",
  settings:"Civic settings", all:"All towns", inherit:"Use default", on:"On", off:"Off",
  civic_enabled:"Civic tracking", recaps_enabled:"Recaps", polls_enabled:"Polls",
  plus_enabled:"Common Plus", pro_enabled:"Common Pro", saved:"Saved", loading:"Loading…",
  nav:"Main navigation", townLink:"Change town", more:"View numbers", unavailable:"Settings unavailable."
};
export const t = (key: keyof typeof en) => en[key];
