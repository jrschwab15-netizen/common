import {expect,it} from "vitest";
import {trust} from "./trust";
it("marks the pending disclosure and gives a correction target",()=>{
 expect(trust.about.paragraphs.join(" ")).toMatch(/Placeholder/);
 expect(trust["how-we-work"].paragraphs.join(" ")).toContain("48 hours");
});
it("explains live vote and board contact limits",()=>{
 expect(trust["how-we-work"].paragraphs.join(" ")).toContain("unofficial until minutes are approved");
 expect(trust.contact.paragraphs.join(" ")).toContain("board contact");
});