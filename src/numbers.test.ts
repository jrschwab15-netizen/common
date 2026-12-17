import {it,expect} from "vitest";
import {dollars} from "./Numbers";
it("keeps zero distinct from missing fiscal data",()=>{expect(dollars(0)).toBe("$0");expect(dollars(null)).toBe("…")});
import {latestFigures} from "./Numbers";
it("chooses the most recent year separately for each metric",()=>{
 const row={metric:"residential" as const,amount:1,rating:null,peer_median:null,url:"https://example.invalid",fiscal_year:2023};
 expect(latestFigures([row,{...row,fiscal_year:2026},{...row,metric:"levy"}])).toEqual([{...row,fiscal_year:2026}]);
});