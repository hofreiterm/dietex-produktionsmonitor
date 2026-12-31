// The server's categorical filters refer to active pieces (not raw scan counts).
export function applyStationFilters(query, filters){
  for(const [column,value] of [
    ["zentral_filter",filters.central],["rueck_filter",filters.returned],["ausgabe_filter",filters.issued]
  ]){
    if(value==="mindestens")query=query.in(column,["teil","voll"]);
    else if(value==="offen")query=query.in(column,["kein","teil"]);
    else if(value)query=query.eq(column,value);
  }
  return query;
}
export function centralEvidence(part){
  if(part.filiale==="823")return "Nicht vorgesehen";
  if(part.zentral_am)return "Zentralscan vorhanden";
  if(part.filiale==="812"||part.filiale==="813")return "Eigenproduktion möglich – kein Zentralscan belegt";
  return "Kein Zentralscan belegt";
}
// Local scanner timestamps are stored without timezone. Only compare recorded
// stamps, never infer a complete stage from pickup or assume missing = zero.
export function scanIntervalHours(from,to){
  if(!from||!to)return null;
  const parse=v=>Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(v)?v:v+"Z");
  const a=parse(from),b=parse(to);
  return Number.isFinite(a)&&Number.isFinite(b)&&b>=a?(b-a)/3600000:null;
}
