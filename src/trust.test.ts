import {expect,it} from "vitest";
import {trust} from "./trust";
it("marks the pending disclosure and gives a correction target",()=>{
 expect(trust.about.paragraphs.join(" ")).toMatch(/Placeholder/);
 expect(trust["how-we-work"].paragraphs.join(" ")).toContain("48 hours");
});