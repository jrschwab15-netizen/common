import {it,expect} from "vitest";
import { enabled, type Setting } from "./civic";
it("uses local overrides and keeps unapproved recaps and paid tiers off",()=>{
  const rows: Setting[] = [
    {municipality_id:null,flag:"civic_enabled",enabled:true},
    {municipality_id:"a",flag:"civic_enabled",enabled:false},
    {municipality_id:null,flag:"recaps_enabled",enabled:true}
  ];
  expect(enabled(rows,"a","civic_enabled")).toBe(false);
  expect(enabled(rows,"b","civic_enabled")).toBe(true);
  expect(enabled(rows,"b","recaps_enabled")).toBe(false);
  expect(enabled(rows,"a","pro_enabled")).toBe(false);
});
