export function stagingTarget(url) {
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) || url.includes("mtllkwmmuqmipavnxqpd"))
   throw Error("Isolated staging required");
 return url;
}
